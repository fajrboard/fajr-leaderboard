// Runs the Google Apps Script files (google/*.gs) against small fakes of the Google services.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

const pad = (n) => String(n).padStart(2, '0');
const ymdLocal = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

class FakeSheet {
  constructor(name, rows = []) { this.name = name; this.rows = rows.map((r) => r.slice()); }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(0, ...this.rows.map((r) => r.length)); }
  appendRow(r) {
    // Like Sheets: an ISO date typed into a cell becomes a date.
    this.rows.push(r.map((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(v + 'T00:00:00') : v)));
  }
  getRange(row, col, nr = 1, nc = 1) {
    const sheet = this;
    return {
      getValues: () => Array.from({ length: nr }, (_, i) =>
        Array.from({ length: nc }, (_, j) => sheet.rows[row - 1 + i]?.[col - 1 + j] ?? '')),
      setValue: (v) => { while (sheet.rows.length < row) sheet.rows.push([]); sheet.rows[row - 1][col - 1] = v; },
      getSheet: () => sheet,
      getRow: () => row
    };
  }
}

function makeEnv({ kids = [], props = {} } = {}) {
  const sheets = {
    Kids: new FakeSheet('Kids', [['ID', 'First name', 'Last name', 'Date of birth', 'Gender', 'Parent name', 'Parent email', 'Registered', 'Last email sent'], ...kids]),
    Log: new FakeSheet('Log', [['Time', 'Child', 'Parent email', 'Result']])
  };
  const store = { ...props };
  const sent = [];
  const env = {
    sheets, store, sent, failMail: false,
    SpreadsheetApp: {
      getActive: () => ({ getSheetByName: (n) => sheets[n] || null, getSpreadsheetTimeZone: () => 'local' })
    },
    Session: { getScriptTimeZone: () => 'local' },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => (k in store ? store[k] : null), setProperty: (k, v) => { store[k] = String(v); }, deleteProperty: (k) => { delete store[k]; } })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    MailApp: { sendEmail: (o) => { if (env.failMail) throw new Error('quota exceeded'); sent.push(o); } },
    Utilities: {
      formatDate: (d) => ymdLocal(d),
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
      getUuid: () => crypto.randomUUID()
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ text: s, setMimeType() { return this; } })
    }
  };
  const ctx = vm.createContext(env);
  for (const f of ['google/Qr.gs', 'google/Code.gs']) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
  return ctx;
}

const answer = (o = {}) => ({
  "Child's first name": 'Adam', "Child's last name": 'Ali', "Child's date of birth": new Date(2016, 4, 10),
  "Child's gender": 'Boy', 'Parent / guardian name': 'Sara Ali', 'Parent / guardian email': 'Sara@Example.com', Consent: 'I agree', ...o
});
const NOW = new Date(2026, 11, 7, 10, 0);

test('new registration gets the next ID, a Kids row and a QR email', () => {
  const ctx = makeEnv();
  const res = ctx.handleRegistration_(answer(), NOW);
  assert.equal(res, 'Registered as FL-0001; card emailed');
  const row = ctx.sheets.Kids.rows[1];
  assert.equal(row[0], 'FL-0001');
  assert.equal(row[6], 'sara@example.com');
  assert.equal(ctx.sent.length, 1);
  const mail = ctx.sent[0];
  assert.equal(mail.to, 'sara@example.com');
  assert.equal(mail.name, 'Our Masjid'); // fallback until Settings are filled in
  assert.ok(mail.htmlBody.includes('cid:qr') && mail.htmlBody.includes('FL-0001') && mail.htmlBody.includes('Adam A.'));
  assert.equal(mail.inlineImages.qr.type, 'image/png');
  assert.ok(mail.inlineImages.qr.bytes.every((b) => b >= -128 && b <= 127));
  assert.ok(!('replyTo' in mail)); // empty by default
  assert.ok(row[8] instanceof Object); // "Last email sent" stamped
  assert.equal(ctx.sheets.Log.rows.length, 2);
});

test('masjid name, program name and reply-to come from Settings', () => {
  const ctx = makeEnv({ props: { MOSQUE_NAME: 'Al-Noor Masjid', PROGRAM_NAME: 'Fajr Heroes', REPLY_TO: 'office@example.org' } });
  ctx.handleRegistration_(answer(), NOW);
  const mail = ctx.sent[0];
  assert.equal(mail.name, 'Al-Noor Masjid'); // sender name falls back to the masjid name
  assert.equal(mail.replyTo, 'office@example.org');
  assert.ok(mail.subject.startsWith('Fajr Heroes: '));
  assert.ok(mail.htmlBody.includes('Al-Noor Masjid'));
});

test('Settings menu: blank keeps a value, "-" clears it, cancel stops', () => {
  const ctx = makeEnv({ props: { MOSQUE_NAME: 'Old Name', REPLY_TO: 'old@example.org' } });
  const answers = ['Al-Noor Masjid', '', '', '-'];
  const alerts = [];
  ctx.SpreadsheetApp.getUi = () => ({
    ButtonSet: { OK: 'ok', OK_CANCEL: 'okc' }, Button: { OK: 'OK', CANCEL: 'CANCEL' },
    prompt: () => { const v = answers.shift(); return { getSelectedButton: () => (v === undefined ? 'CANCEL' : 'OK'), getResponseText: () => v }; },
    alert: (title, msg) => alerts.push(msg)
  });
  assert.equal(ctx.settings(), true);
  assert.equal(ctx.store.MOSQUE_NAME, 'Al-Noor Masjid');
  assert.ok(!('PROGRAM_NAME' in ctx.store));
  assert.ok(!('REPLY_TO' in ctx.store));
  assert.match(alerts[0], /Masjid: Al-Noor Masjid/);
  assert.match(alerts[0], /Program: Fajr Leaderboard/);
  assert.equal(ctx.settings(), false); // no answers left: the first prompt is cancelled
});

test('IDs are never reused, even after a row is deleted', () => {
  const ctx = makeEnv();
  ctx.handleRegistration_(answer(), NOW);
  ctx.handleRegistration_(answer({ "Child's first name": 'Omar' }), NOW);
  ctx.sheets.Kids.rows.pop(); // admin deletes FL-0002
  ctx.handleRegistration_(answer({ "Child's first name": 'Yusuf' }), NOW);
  assert.deepEqual(ctx.sheets.Kids.rows.slice(1).map((r) => r[0]), ['FL-0001', 'FL-0003']);
});

test('the counter catches up with IDs already in the sheet', () => {
  const ctx = makeEnv({ kids: [['FL-0041', 'Zaid', 'Noor', new Date(2015, 0, 1), 'Boy', 'P', 'p@x.com', NOW, '']] });
  ctx.handleRegistration_(answer(), NOW);
  assert.equal(ctx.sheets.Kids.rows[2][0], 'FL-0042');
});

test('same kid again: existing card is resent to the email on file, no new ID', () => {
  const ctx = makeEnv();
  ctx.handleRegistration_(answer(), NOW);
  const res = ctx.handleRegistration_(answer({ "Child's first name": '  adam ', 'Parent / guardian email': 'other@example.com' }), NOW);
  assert.equal(ctx.sheets.Kids.rows.length, 2);
  assert.match(res, /^Already registered as FL-0001; card resent to email on file \(form had a different email: other@example.com/);
  assert.equal(ctx.sent.length, 2);
  assert.equal(ctx.sent[1].to, 'sara@example.com');
});

test('18 or older: no ID, not-eligible email', () => {
  const ctx = makeEnv();
  const res = ctx.handleRegistration_(answer({ "Child's date of birth": new Date(2008, 11, 7) }), NOW); // 18 today
  assert.equal(res, 'Not eligible (18+): no ID; parent emailed');
  assert.equal(ctx.sheets.Kids.rows.length, 1);
  assert.match(ctx.sent[0].htmlBody, /under 18/);
  assert.ok(!ctx.sent[0].inlineImages);
  // one day before the 18th birthday is still fine
  assert.match(ctx.handleRegistration_(answer({ "Child's date of birth": new Date(2008, 11, 8) }), NOW), /^Registered as FL-0001/);
});

test('bad answers are logged for review, nothing sent', () => {
  const ctx = makeEnv();
  assert.match(ctx.handleRegistration_(answer({ "Child's date of birth": new Date(2027, 0, 1) }), NOW), /future/);
  assert.match(ctx.handleRegistration_(answer({ 'Parent / guardian email': 'nope' }), NOW), /email not valid/);
  assert.equal(ctx.sent.length, 0);
  assert.equal(ctx.sheets.Kids.rows.length, 1);
});

test('if email fails the kid is still registered and the log says so', () => {
  const ctx = makeEnv();
  ctx.failMail = true;
  const res = ctx.handleRegistration_(answer(), NOW);
  assert.match(res, /^Registered as FL-0001; email FAILED: quota exceeded/);
  assert.equal(ctx.sheets.Kids.rows[1][8], '');
});

test('names are HTML-escaped in emails', () => {
  const ctx = makeEnv();
  ctx.handleRegistration_(answer({ "Child's first name": '<b>x</b>' }), NOW);
  assert.ok(!ctx.sent[0].htmlBody.includes('<b>x</b>'));
});

test('sync link: wrong key refused, right key returns the kid list and flags bad rows', () => {
  const ctx = makeEnv({
    props: { SYNC_KEY: 'k'.repeat(64) },
    kids: [
      ['FL-0001', 'Adam', 'Ali', new Date(2016, 4, 10), 'Boy', 'Sara Ali', 'sara@example.com', NOW, NOW],
      ['', 'Typed', 'ByHand', new Date(2015, 1, 1), 'Girl', '', '', '', ''],
      ['FL-0001', 'Copy', 'Paste', new Date(2015, 1, 1), 'Girl', '', '', '', ''],
      ['fl-0003', 'Hana', 'Said', '2014-02-03', 'Girl', 'M', 'm@x.com', NOW, NOW],
      ['', '', '', '', '', '', '', '', '']
    ]
  });
  assert.deepEqual(JSON.parse(ctx.doGet({ parameter: { key: 'wrong' } }).text), { ok: false, error: 'bad_key' });
  assert.deepEqual(JSON.parse(ctx.doGet({ parameter: {} }).text), { ok: false, error: 'bad_key' });
  const out = JSON.parse(ctx.doGet({ parameter: { key: 'k'.repeat(64) } }).text);
  assert.equal(out.ok, true);
  assert.deepEqual(out.kids, [
    { id: 'FL-0001', first_name: 'Adam', last_name: 'Ali', dob: '2016-05-10', gender: 'Boy', parent_name: 'Sara Ali', parent_email: 'sara@example.com' },
    { id: 'FL-0003', first_name: 'Hana', last_name: 'Said', dob: '2014-02-03', gender: 'Girl', parent_name: 'M', parent_email: 'm@x.com' }
  ]);
  assert.deepEqual(out.problems.map((p) => [p.row, p.issue]), [[3, 'missing or invalid ID'], [4, 'same ID used twice (row 2)']]);
});

test('sync link refuses everything before a key exists', () => {
  const ctx = makeEnv();
  assert.equal(JSON.parse(ctx.doGet({ parameter: { key: '' } }).text).ok, false);
});

test('QR images decode back to the ID (needs Python + OpenCV, skipped otherwise)', (t) => {
  try { execFileSync('python3', ['-c', 'import cv2'], { stdio: 'ignore' }); } catch {
    // CI sets FL_REQUIRE_OPENCV on Linux, so a missing OpenCV fails there instead of quietly skipping.
    if (process.env.FL_REQUIRE_OPENCV) throw new Error('OpenCV is required here but python3 cannot import cv2');
    t.skip('OpenCV not installed'); return;
  }
  const ctx = makeEnv();
  const dir = mkdtempSync(join(tmpdir(), 'fl-qr-'));
  const ids = ['FL-0001', 'FL-0042', 'FL-9999', 'FL-12345'];
  ids.forEach((id, i) => writeFileSync(join(dir, `${i}.png`), Buffer.from(ctx.qrPngBytes_(id, 10))));
  const py = `import cv2,sys\nd=cv2.QRCodeDetector()\nfor i in range(${ids.length}):\n  print(d.detectAndDecode(cv2.imread(sys.argv[1]+f'/{i}.png',0))[0])`;
  const got = execFileSync('python3', ['-I', '-c', py, dir], { encoding: 'utf8' }).trim().split('\n');
  assert.deepEqual(got, ids);
});
