import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { recordScan } from '../src/service.js';
import {
  applyKidList, fetchSheet, cleanSyncUrl, syncNow, saveSyncSettings, syncStatus, kidsFromCsv, syncFromCsv, parseCsv,
} from '../src/sync.js';

const NOW = new Date(2026, 11, 8, 12, 0);
const kid = (id, first, last = 'Ali', dob = '2016-05-10', extra = {}) => ({ id, first_name: first, last_name: last, dob, gender: 'Boy', parent_name: 'P', parent_email: 'p@x.com', ...extra });
const row = (db, id) => db.prepare('SELECT * FROM kids WHERE id = ?').get(id);
const fakeFetch = (body, status = 200) => async () => ({ status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

test('sync adds, updates, removes and brings back kids by ID', () => {
  const db = openDb(':memory:');
  let r = applyKidList(db, [kid('FL-0001', 'Adam'), kid('FL-0002', 'Omar')], NOW);
  assert.deepEqual([r.added, r.updated, r.removed], [2, 0, 0]);

  r = applyKidList(db, [kid('FL-0001', 'Adam'), kid('FL-0002', 'Omer')], NOW);
  assert.deepEqual([r.added, r.updated, r.unchanged, r.removed], [0, 1, 1, 0]);
  assert.equal(row(db, 'FL-0002').first_name, 'Omer');

  r = applyKidList(db, [kid('FL-0001', 'Adam')], NOW); // row deleted in the sheet
  assert.equal(r.removed, 1);
  assert.equal(row(db, 'FL-0002').active, 0);
  assert.equal(row(db, 'FL-0002').inactive_reason, 'removed_from_sheet');

  r = applyKidList(db, [kid('FL-0001', 'Adam'), kid('FL-0002', 'Omer')], NOW); // row put back
  assert.equal(r.reactivated, 1);
  assert.equal(row(db, 'FL-0002').active, 1);
});

test('removing a kid keeps their history', () => {
  const db = openDb(':memory:');
  applyKidList(db, [kid('FL-0001', 'Adam'), kid('FL-0002', 'Omar')], NOW);
  recordScan(db, 'FL-0002', new Date(2026, 11, 8, 6, 0));
  applyKidList(db, [kid('FL-0001', 'Adam')], NOW);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM scans WHERE kid_id = 'FL-0002'").get().n, 1);
  assert.equal(recordScan(db, 'FL-0002', new Date(2026, 11, 8, 18, 30)).type, 'unknown'); // scans rejected
});

test('bad rows are skipped and reported; 18+ not added', () => {
  const db = openDb(':memory:');
  const r = applyKidList(db, [
    kid('FL-0001', 'Adam'),
    kid('', 'NoId'),
    kid('FL-0001', 'Twice'),
    kid('FL-0003', ''),
    kid('FL-0004', 'Bad', 'Date', '10/05/2016'),
    kid('FL-0005', 'Grown', 'Up', '2000-01-01'),
  ], NOW);
  assert.equal(r.added, 1);
  assert.equal(r.skippedAdults, 1);
  assert.deepEqual(r.problems.map((p) => p.issue), ['missing or invalid ID', 'same ID used twice', 'name missing', 'date of birth not readable']);
  assert.equal(row(db, 'FL-0005'), undefined);
});

test('an empty list never wipes the kids', () => {
  const db = openDb(':memory:');
  applyKidList(db, [kid('FL-0001', 'Adam')], NOW);
  assert.throws(() => applyKidList(db, [], NOW), /nothing was changed/);
  assert.throws(() => applyKidList(db, [kid('', 'x')], NOW), /nothing was changed/);
  assert.equal(row(db, 'FL-0001').active, 1);
});

test('fetchSheet explains failures in plain words', async () => {
  await assert.rejects(fetchSheet('https://x.test/exec', 'k', fakeFetch({ ok: false, error: 'bad_key' })), /sync key is wrong/);
  await assert.rejects(fetchSheet('https://x.test/exec', 'k', fakeFetch('<html>Sign in</html>')), /deployed with access "Anyone"/);
  await assert.rejects(fetchSheet('https://x.test/exec', 'k', async () => { throw new TypeError('fetch failed'); }), /internet/);
  const ok = await fetchSheet('https://x.test/exec', 'k', fakeFetch({ ok: true, kids: [kid('FL-0001', 'Adam')], problems: [] }));
  assert.equal(ok.kids.length, 1);
});

test('the key is sent as a URL parameter', async () => {
  let seen;
  await fetchSheet('https://x.test/exec?v=1', 'secret123', async (u) => { seen = String(u); return { status: 200, text: async () => '{"ok":true,"kids":[]}' }; });
  assert.equal(seen, 'https://x.test/exec?v=1&key=secret123');
});

test('sync settings: saved, key never shown, blank key keeps the old one', () => {
  const db = openDb(':memory:');
  assert.ok(saveSyncSettings(db, { url: 'http://x.test', key: 'k'.repeat(32) }).errors); // must be https
  assert.ok(saveSyncSettings(db, { url: 'https://x.test/exec', key: 'short' }).errors);
  assert.deepEqual(saveSyncSettings(db, { url: 'https://x.test/exec', key: 'abcd'.repeat(8) }), { ok: true, changedSheet: false });
  assert.equal(saveSyncSettings(db, { url: 'https://y.test/exec', key: '' }).changedSheet, true);
  const s = syncStatus(db);
  assert.equal(s.url, 'https://y.test/exec');
  assert.equal(s.keyEnd, 'abcd');
  assert.ok(!JSON.stringify(s).includes('abcdabcd'));
});

test('syncNow stores the outcome, success or failure', async () => {
  const db = openDb(':memory:');
  assert.equal((await syncNow(db, NOW)).skipped, true); // not set up
  saveSyncSettings(db, { url: 'https://x.test/exec', key: 'k'.repeat(32) });
  let last = await syncNow(db, NOW, fakeFetch({ ok: true, kids: [kid('FL-0001', 'Adam')], problems: [{ row: 3, id: '', issue: 'missing or invalid ID' }] }));
  assert.equal(last.ok, true);
  assert.equal(last.result.added, 1);
  assert.equal(syncStatus(db).last.result.sheetProblems.length, 1);
  last = await syncNow(db, NOW, fakeFetch({ ok: false, error: 'bad_key' }));
  assert.equal(last.ok, false);
  assert.match(syncStatus(db).last.error, /key is wrong/);
  assert.equal(row(db, 'FL-0001').active, 1); // a failed sync changes nothing
});

test('two syncs at once run only once', async () => {
  const db = openDb(':memory:');
  saveSyncSettings(db, { url: 'https://x.test/exec', key: 'k'.repeat(32) });
  let calls = 0;
  const slow = async () => { calls++; await new Promise((r) => setTimeout(r, 20)); return { status: 200, text: async () => JSON.stringify({ ok: true, kids: [kid('FL-0001', 'Adam')] }) }; };
  const [a, b] = await Promise.all([syncNow(db, NOW, slow), syncNow(db, NOW, slow)]);
  assert.equal(calls, 1);
  assert.equal(a, b);
});

test('CSV: Google Sheets download of the Kids tab', () => {
  const csv = '﻿ID,First name,Last name,Date of birth,Gender,Parent name,Parent email,Registered,Last email sent\r\n' +
    'FL-0001,Adam,Ali,2016-05-10,Boy,"Ali, Sara",sara@x.com,2026-12-01 10:00:00,2026-12-01 10:00:00\r\n' +
    'FL-0002,"Omar ""Junior""",Hadi,2011-01-01,Boy,,,,\r\n\r\n';
  const kids = kidsFromCsv(csv);
  assert.equal(kids.length, 2);
  assert.equal(kids[0].parent_name, 'Ali, Sara');
  assert.equal(kids[1].first_name, 'Omar "Junior"');
  assert.throws(() => kidsFromCsv('Name,Age\nA,3'), /Kids" tab/);
  assert.deepEqual(parseCsv('a,"b\nc"\n'), [['a', 'b\nc']]);

  const db = openDb(':memory:');
  const last = syncFromCsv(db, csv, NOW);
  assert.equal(last.ok, true);
  assert.equal(last.source, 'csv');
  assert.equal(last.result.added, 2);
  assert.equal(syncFromCsv(db, 'Name\nx', NOW).ok, false);
});

test('sync link: /u/1/ from multi-account browsers is removed', () => {
  assert.equal(cleanSyncUrl(' https://script.google.com/macros/u/1/s/AKfy123/exec '), 'https://script.google.com/macros/s/AKfy123/exec');
  assert.equal(cleanSyncUrl('https://script.google.com/macros/s/AKfy123/exec'), 'https://script.google.com/macros/s/AKfy123/exec');
  const db = openDb(':memory:');
  saveSyncSettings(db, { url: 'https://script.google.com/macros/u/0/s/X/exec', key: 'k'.repeat(32) });
  assert.equal(syncStatus(db).url, 'https://script.google.com/macros/s/X/exec');
});
