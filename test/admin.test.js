import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, getPrayers, getToggles } from '../src/db.js';
import { upsertKid, recordScan } from '../src/service.js';
import { setPin, checkPin, hasPin, savePrayers, saveDisplay, getDisplay, weekSummary, weeksWithScans, kidsCsv, kidsList } from '../src/admin.js';

const at = (y, m, d, hh, mm) => new Date(y, m - 1, d, hh, mm);
const kid = (id, first, last, dob) => ({ id, first_name: first, last_name: last, dob });

test('PIN is stored hashed and checked', () => {
  const db = openDb(':memory:');
  assert.equal(hasPin(db), false);
  setPin(db, '4321');
  assert.equal(hasPin(db), true);
  assert.equal(checkPin(db, '4321'), true);
  assert.equal(checkPin(db, '1234'), false);
  assert.ok(!db.prepare("SELECT value FROM settings WHERE key = 'admin_pin'").get().value.includes('4321'));
  assert.throws(() => setPin(db, '12'));
  assert.throws(() => setPin(db, 'abcd'));
});

test('saving prayers validates and logs on/off changes', () => {
  const db = openDb(':memory:');
  const now = at(2026, 12, 3, 12, 0);
  const bad = savePrayers(db, [{ key: 'maghrib', time: '14:40' }], now);
  assert.ok(bad.errors.some((e) => e.includes('overlap')));
  assert.equal(getPrayers(db).find((p) => p.key === 'maghrib').time, '16:45'); // unchanged

  const ok = savePrayers(db, [{ key: 'fajr', time: '06:30', points: 25, enabled: false }, { key: 'jumuah', start_time: '12:00', end_time: '14:00' }], now);
  assert.deepEqual(ok, { ok: true });
  const p = getPrayers(db);
  assert.equal(p.find((x) => x.key === 'fajr').time, '06:30');
  assert.equal(p.find((x) => x.key === 'fajr').points, 25);
  assert.equal(p.find((x) => x.key === 'fajr').enabled, false);
  assert.equal(p.find((x) => x.key === 'jumuah').start_time, '12:00');
  assert.equal(getToggles(db, 'fajr').length, 1);
  // saving again without changing on/off adds no new toggle
  savePrayers(db, [{ key: 'fajr', points: 20 }], now);
  assert.equal(getToggles(db, 'fajr').length, 1);
});

test('display settings: rotation, dimming, popup time', () => {
  const db = openDb(':memory:');
  const base = { banner_title: 'Al-Falah Mosque', banner_subtitle: 'x', dim_enabled: true, dim_start: '22:00', dim_end: '05:00', popup_seconds: 5, rotation: 'cw' };
  assert.deepEqual(saveDisplay(db, base), { ok: true });
  assert.equal(getDisplay(db).rotation, 'cw');
  assert.equal(getDisplay(db).popup_seconds, 5);
  assert.ok(saveDisplay(db, { ...base, rotation: 'upside' }).errors);
  assert.ok(saveDisplay(db, { ...base, popup_seconds: 30 }).errors);
  assert.ok(saveDisplay(db, { ...base, dim_start: '25:00' }).errors);
});

test('history: weeks list and a week summary with top 10 per board', () => {
  const db = openDb(':memory:');
  const reg = at(2026, 11, 1, 12, 0);
  upsertKid(db, kid('FL-0001', 'Adam', 'Ali', '2016-01-01'), reg);
  upsertKid(db, kid('FL-0002', 'Omar', 'Hadi', '2011-01-01'), reg);
  recordScan(db, 'FL-0001', at(2026, 12, 3, 6, 0)); // week of Sat 28 Nov
  recordScan(db, 'FL-0002', at(2026, 12, 3, 6, 0));
  recordScan(db, 'FL-0001', at(2026, 12, 5, 6, 0)); // week of Sat 5 Dec
  assert.deepEqual(weeksWithScans(db).map((w) => w.start), ['2026-12-05', '2026-11-28']);
  const w = weekSummary(db, '2026-11-28');
  assert.deepEqual(w.top.jr, [{ rank: 1, name: 'Adam A.', points: 20 }]);
  assert.deepEqual(w.top.sr, [{ rank: 1, name: 'Omar H.', points: 20 }]);
  assert.deepEqual(w.totals, { kids: 2, prayers: 2, hours: 1 });
  assert.equal(w.kids.find((k) => k.id === 'FL-0001').counts.fajr, 1);
});

test('kids list shows status and points', () => {
  const db = openDb(':memory:');
  upsertKid(db, kid('FL-0001', 'Adam', 'Ali', '2016-01-01'), at(2026, 11, 1, 12, 0));
  recordScan(db, 'FL-0001', at(2026, 12, 3, 6, 0));
  const [k] = kidsList(db, at(2026, 12, 3, 9, 0));
  assert.equal(k.status, 'Active');
  assert.equal(k.weekPoints, 20);
  assert.equal(k.group, '11 & under');
});

test('CSV export is safe to open in Excel', () => {
  const db = openDb(':memory:');
  upsertKid(db, { ...kid('FL-0001', '=HYPERLINK("x")', 'Smith, Jr', '2016-01-01'), parent_email: 'p@example.com' }, at(2026, 11, 1, 12, 0));
  const csv = kidsCsv(db);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`)); // formula neutralised and quoted
  assert.ok(csv.includes('"Smith, Jr"'));
});
