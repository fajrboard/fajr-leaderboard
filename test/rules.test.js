import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_PRAYERS } from '../src/db.js';
import { findWindow, validatePrayers, groupForAge, displayName, fajrStreak, prayerCountedOn } from '../src/rules.js';
import { weekStart, ageOn, addDays, inDailyRange } from '../src/time.js';

const prayers = DEFAULT_PRAYERS.map((p) => ({ ...p, enabled: true }));
const at = (y, m, d, hh, mm) => new Date(y, m - 1, d, hh, mm);
// 2026-12-03 is a Thursday, 2026-12-04 a Friday, 2026-12-05 a Saturday.

test('week starts Saturday and ends Friday', () => {
  assert.equal(weekStart('2026-12-05'), '2026-12-05'); // Sat
  assert.equal(weekStart('2026-12-06'), '2026-12-05'); // Sun
  assert.equal(weekStart('2026-12-11'), '2026-12-05'); // Fri
  assert.equal(weekStart('2026-12-12'), '2026-12-12'); // next Sat
});

test('scan window: 15 min before and after the prayer time', () => {
  // Fajr 06:00 -> window 05:45 to 06:15
  assert.equal(findWindow(prayers, at(2026, 12, 3, 5, 44), '2026-12-03'), null);
  assert.equal(findWindow(prayers, at(2026, 12, 3, 5, 45), '2026-12-03').key, 'fajr');
  assert.equal(findWindow(prayers, at(2026, 12, 3, 6, 14), '2026-12-03').key, 'fajr');
  assert.equal(findWindow(prayers, at(2026, 12, 3, 6, 15), '2026-12-03'), null);
});

test("Friday: Jumu'ah replaces Dhuhr, with its own wide window", () => {
  const fri = '2026-12-04';
  assert.equal(findWindow(prayers, at(2026, 12, 4, 11, 45), fri).key, 'jumuah');
  assert.equal(findWindow(prayers, at(2026, 12, 4, 14, 14), fri).key, 'jumuah');
  assert.equal(findWindow(prayers, at(2026, 12, 4, 12, 15), fri).points, 10);
  // On Thursday the same time is Dhuhr
  assert.equal(findWindow(prayers, at(2026, 12, 3, 12, 15), '2026-12-03').key, 'dhuhr');
  // Thursday 11:50 is outside Dhuhr (12:00-12:30) and there is no Jumu'ah
  assert.equal(findWindow(prayers, at(2026, 12, 3, 11, 50), '2026-12-03'), null);
});

test('switched-off prayers are not counted', () => {
  const off = prayers.map((p) => (p.key === 'asr' ? { ...p, enabled: false } : p));
  assert.equal(findWindow(off, at(2026, 12, 3, 14, 30), '2026-12-03'), null);
});

test('a window crossing midnight belongs to the prayer day', () => {
  const late = prayers.map((p) => (p.key === 'isha' ? { ...p, time: '23:55' } : p));
  const w = findWindow(late, at(2026, 12, 4, 0, 5), '2026-12-04');
  assert.equal(w.key, 'isha');
  assert.equal(w.date, '2026-12-03');
});

test('default prayer settings are valid', () => {
  assert.deepEqual(validatePrayers(prayers), []);
});

test('overlapping windows are rejected', () => {
  const bad = prayers.map((p) => (p.key === 'maghrib' ? { ...p, time: '14:40' } : p));
  assert.ok(validatePrayers(bad).some((e) => e.includes('overlap')));
  const badJumuah = prayers.map((p) => (p.key === 'jumuah' ? { ...p, end_time: '14:30' } : p));
  assert.ok(validatePrayers(badJumuah).some((e) => e.includes("Jumu'ah") && e.includes('Asr')));
  const badTime = prayers.map((p) => (p.key === 'fajr' ? { ...p, time: '6am' } : p));
  assert.ok(validatePrayers(badTime).length > 0);
});

test('age groups: under 7 joins 7-11, 18+ not allowed', () => {
  assert.equal(groupForAge(5), 'jr');
  assert.equal(groupForAge(11), 'jr');
  assert.equal(groupForAge(12), 'sr');
  assert.equal(groupForAge(17), 'sr');
  assert.equal(groupForAge(18), null);
  assert.equal(ageOn('2008-12-05', '2026-12-04'), 17);
  assert.equal(ageOn('2008-12-05', '2026-12-05'), 18);
});

test('display name is first name + last initial', () => {
  assert.equal(displayName('Ahmed', 'Khan'), 'Ahmed K.');
  assert.equal(displayName(' Sara ', 'mahmoud'), 'Sara M.');
});

test('night dimming range works across midnight', () => {
  assert.equal(inDailyRange(at(2026, 12, 3, 23, 0), '22:30', '04:30'), true);
  assert.equal(inDailyRange(at(2026, 12, 3, 3, 0), '22:30', '04:30'), true);
  assert.equal(inDailyRange(at(2026, 12, 3, 12, 0), '22:30', '04:30'), false);
  assert.equal(inDailyRange(at(2026, 12, 3, 4, 30), '22:30', '04:30'), false);
});

// ---------- Fajr streak ----------
const days = (end, n) => Array.from({ length: n }, (_, i) => addDays(end, -i));
const windowEnd = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(y, m - 1, dd, 6, 15); };
const streak = (scans, today, now, isCounted = () => true) =>
  fajrStreak({ scanDates: new Set(scans), firstDate: [...scans].sort()[0], today, now, isCounted, windowEnd });

test('streak counts Fajr days in a row', () => {
  assert.equal(streak(days('2026-12-03', 5), '2026-12-03', at(2026, 12, 3, 9, 0)), 5);
});

test('streak continues across weeks', () => {
  // 10 days in a row spans a Saturday week reset
  assert.equal(streak(days('2026-12-08', 10), '2026-12-08', at(2026, 12, 8, 9, 0)), 10);
});

test('streak is not broken before today’s Fajr window has ended', () => {
  const scans = days('2026-12-02', 4); // up to yesterday
  assert.equal(streak(scans, '2026-12-03', at(2026, 12, 3, 5, 0)), 4);
  assert.equal(streak(scans, '2026-12-03', at(2026, 12, 3, 6, 10)), 4);
});

test('streak breaks once a Fajr window passes without a scan', () => {
  const scans = days('2026-12-02', 4);
  assert.equal(streak(scans, '2026-12-03', at(2026, 12, 3, 6, 15)), 0);
  // a gap in the middle
  const gap = ['2026-12-03', '2026-12-02', '2026-11-30', '2026-11-29'];
  assert.equal(streak(gap, '2026-12-03', at(2026, 12, 3, 9, 0)), 2);
});

test('streak pauses (does not break) on days Fajr was switched off', () => {
  const off = new Set(['2026-12-01', '2026-12-02']);
  const scans = ['2026-12-03', '2026-11-30', '2026-11-29', '2026-11-28'];
  assert.equal(streak(scans, '2026-12-03', at(2026, 12, 3, 9, 0), (d) => !off.has(d)), 4);
});

test('Fajr on/off history decides which days count', () => {
  const toggles = [
    { enabled: false, at: at(2026, 12, 1, 0, 0) },
    { enabled: true, at: at(2026, 12, 2, 12, 0) },
  ];
  assert.equal(prayerCountedOn(toggles, at(2026, 11, 30, 5, 45)), true);
  assert.equal(prayerCountedOn(toggles, at(2026, 12, 1, 5, 45)), false);
  assert.equal(prayerCountedOn(toggles, at(2026, 12, 2, 5, 45)), false);
  assert.equal(prayerCountedOn(toggles, at(2026, 12, 3, 5, 45)), true);
});
