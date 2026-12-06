import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { upsertKid, recordScan, leaderboard, setPrayerEnabled, deactivateAdults } from '../src/service.js';

const at = (y, m, d, hh, mm) => new Date(y, m - 1, d, hh, mm);
// 2026-12-03 Thu, 2026-12-04 Fri, 2026-12-05 Sat. Fajr window 05:45-06:15, Asr 14:15-14:45.
const FAJR = (d) => at(2026, 12, d, 6, 0);
const ASR = (d) => at(2026, 12, d, 14, 30);

function setup(kids) {
  const db = openDb(':memory:');
  const now = at(2026, 11, 1, 12, 0);
  for (const k of kids) upsertKid(db, k, now);
  return db;
}
const kid = (id, first, last, dob) => ({ id, first_name: first, last_name: last, dob, gender: 'M' });

test('a scan in the window records points; a second scan in the same window is ignored', () => {
  const db = setup([kid('FL-0001', 'Ahmed', 'Khan', '2016-05-01')]);
  const r1 = recordScan(db, 'FL-0001', FAJR(3));
  assert.equal(r1.type, 'ok');
  assert.equal(r1.points, 20);
  assert.equal(r1.name, 'Ahmed K.');
  assert.equal(r1.rank, 1);
  const r2 = recordScan(db, 'fl-0001 ', at(2026, 12, 3, 6, 10));
  assert.equal(r2.type, 'duplicate');
  assert.equal(leaderboard(db, at(2026, 12, 3, 7, 0)).boards.jr[0].points, 20);
});

test('scans outside any window, and unknown cards, record nothing', () => {
  const db = setup([kid('FL-0001', 'Ahmed', 'Khan', '2016-05-01')]);
  assert.equal(recordScan(db, 'FL-0001', at(2026, 12, 3, 9, 0)).type, 'no_window');
  assert.equal(recordScan(db, 'FL-9999', FAJR(3)).type, 'unknown');
  assert.equal(recordScan(db, '', FAJR(3)).type, 'unknown');
  assert.equal(leaderboard(db, at(2026, 12, 3, 9, 0)).stats.prayers, 0);
});

test("Jumu'ah gives 10 points once, even across several Jumu'ah prayers", () => {
  const db = setup([kid('FL-0001', 'Ahmed', 'Khan', '2016-05-01')]);
  const r = recordScan(db, 'FL-0001', at(2026, 12, 4, 12, 0));
  assert.equal(r.prayer, 'jumuah');
  assert.equal(r.points, 10);
  assert.equal(recordScan(db, 'FL-0001', at(2026, 12, 4, 13, 45)).type, 'duplicate');
});

test('weekly points reset at Friday midnight', () => {
  const db = setup([kid('FL-0001', 'Ahmed', 'Khan', '2016-05-01')]);
  recordScan(db, 'FL-0001', FAJR(4)); // Friday
  assert.equal(leaderboard(db, at(2026, 12, 4, 23, 59)).boards.jr[0].points, 20);
  const sat = leaderboard(db, at(2026, 12, 5, 0, 0));
  assert.equal(sat.boards.jr.length, 0);
  assert.equal(sat.stats.prayers, 0);
  assert.equal(sat.week.start, '2026-12-05');
});

test('two boards by age; under 7 on the younger board; ties listed alphabetically', () => {
  const db = setup([
    kid('FL-0001', 'Zayd', 'Ali', '2016-01-01'),   // 10
    kid('FL-0002', 'Adam', 'Reza', '2021-01-01'),  // 5 -> jr
    kid('FL-0003', 'Omar', 'Hadi', '2011-01-01'),  // 15 -> sr
  ]);
  for (const id of ['FL-0001', 'FL-0002', 'FL-0003']) recordScan(db, id, FAJR(3));
  const b = leaderboard(db, at(2026, 12, 3, 9, 0)).boards;
  assert.deepEqual(b.jr.map((r) => r.name), ['Adam R.', 'Zayd A.']);
  assert.deepEqual(b.sr.map((r) => r.name), ['Omar H.']);
});

test('board shows the top 10 only, highest points first', () => {
  const kids = Array.from({ length: 12 }, (_, i) => kid(`FL-${100 + i}`, `Kid${String(i).padStart(2, '0')}`, 'X', '2016-01-01'));
  const db = setup(kids);
  kids.forEach((k, i) => { if (i % 2 === 0) recordScan(db, k.id, ASR(3)); recordScan(db, k.id, FAJR(3)); });
  const lb = leaderboard(db, at(2026, 12, 3, 20, 0));
  assert.equal(lb.boards.jr.length, 10);
  assert.equal(lb.boards.jr[0].points, 30);
  assert.equal(lb.boards.jr[5].points, 30); // 6 kids have 30
  assert.equal(lb.boards.jr[6].points, 20);
  assert.equal(lb.ranks['FL-111'], 12);
});

test('arrows: NEW for first points this week, ▲ for places gained since the start of today', () => {
  const db = setup([
    kid('FL-0001', 'Adam', 'A', '2016-01-01'),
    kid('FL-0002', 'Bilal', 'B', '2016-01-01'),
  ]);
  // Wednesday: Adam 20, Bilal 10
  recordScan(db, 'FL-0001', FAJR(2));
  recordScan(db, 'FL-0002', ASR(2));
  // Thursday morning, before any scans: no arrows
  let jr = leaderboard(db, at(2026, 12, 3, 5, 0)).boards.jr;
  assert.deepEqual(jr.map((r) => [r.name, r.arrow]), [['Adam A.', null], ['Bilal B.', null]]);
  // Thursday: Bilal gets Fajr (20) -> 30, passes Adam
  recordScan(db, 'FL-0002', FAJR(3));
  jr = leaderboard(db, at(2026, 12, 3, 9, 0)).boards.jr;
  assert.equal(jr[0].name, 'Bilal B.');
  assert.deepEqual(jr[0].arrow, { type: 'up', n: 1 });
  assert.equal(jr[1].arrow, null); // no down arrows
  // A kid with first points of the week today shows NEW
  upsertKid(db, kid('FL-0003', 'Cara', 'C', '2016-01-01'), at(2026, 12, 3, 9, 0));
  recordScan(db, 'FL-0003', ASR(3));
  jr = leaderboard(db, at(2026, 12, 3, 15, 0)).boards.jr;
  assert.deepEqual(jr.find((r) => r.name === 'Cara C.').arrow, { type: 'new' });
});

test('Fajr streak shows on the board and pauses while Fajr is switched off', () => {
  const db = setup([kid('FL-0001', 'Adam', 'A', '2016-01-01')]);
  for (const d of [27, 28, 29, 30]) recordScan(db, 'FL-0001', at(2026, 11, d, 6, 0));
  assert.equal(leaderboard(db, at(2026, 11, 30, 9, 0)).boards.jr[0].streak, 4);
  // Fajr switched off on Dec 1 and 2, back on in the evening of Dec 2
  setPrayerEnabled(db, 'fajr', false, at(2026, 11, 30, 20, 0));
  setPrayerEnabled(db, 'fajr', true, at(2026, 12, 2, 20, 0));
  recordScan(db, 'FL-0001', FAJR(3));
  assert.equal(leaderboard(db, at(2026, 12, 3, 9, 0)).streaks['FL-0001'], 5);
  // Missing Fajr on Dec 4 breaks it
  assert.equal(leaderboard(db, at(2026, 12, 4, 9, 0)).streaks['FL-0001'], 0);
});

test('nobody 18+ is registered; a kid who turns 18 is deactivated', () => {
  const db = openDb(':memory:');
  const now = at(2026, 12, 3, 12, 0);
  assert.equal(upsertKid(db, kid('FL-0001', 'Old', 'O', '2000-01-01'), now).action, 'skipped_adult');
  upsertKid(db, kid('FL-0002', 'Teen', 'T', '2008-12-05'), now); // 17, turns 18 on 2026-12-05
  assert.equal(recordScan(db, 'FL-0002', FAJR(4)).type, 'ok');
  assert.equal(deactivateAdults(db, at(2026, 12, 5, 0, 1)), 1);
  assert.equal(recordScan(db, 'FL-0002', at(2026, 12, 5, 6, 0)).type, 'unknown');
  // history kept
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM scans WHERE kid_id = 'FL-0002'").get().n, 1);
});

test('stats: kids this week, prayers, hours at 15 minutes each', () => {
  const db = setup([kid('FL-0001', 'Adam', 'A', '2016-01-01'), kid('FL-0002', 'Bilal', 'B', '2012-01-01')]);
  recordScan(db, 'FL-0001', FAJR(3));
  recordScan(db, 'FL-0001', ASR(3));
  recordScan(db, 'FL-0002', ASR(3));
  recordScan(db, 'FL-0002', FAJR(4));
  assert.deepEqual(leaderboard(db, at(2026, 12, 4, 9, 0)).stats, { kids: 2, prayers: 4, hours: 1 });
});
