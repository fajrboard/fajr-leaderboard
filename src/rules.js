// Pure rules: prayer windows, age groups, ranking, Fajr streak.
import { addDays, atTime, dayOfWeek, ageOn, isHHMM } from './time.js';

const FRIDAY = 5;

// The scan windows for one local date. On Fridays Jumu'ah replaces Dhuhr.
// Each window is [start, end): a scan exactly at `end` is outside.
export function windowsForDate(prayers, date) {
  const friday = dayOfWeek(date) === FRIDAY;
  const out = [];
  for (const p of prayers) {
    if (p.key === 'jumuah' && !friday) continue;
    if (p.key === 'dhuhr' && friday) continue;
    let start, end;
    if (p.key === 'jumuah') {
      start = atTime(date, p.start_time);
      end = atTime(date, p.end_time);
    } else {
      start = atTime(date, p.time, -p.before_min);
      end = atTime(date, p.time, p.after_min);
    }
    out.push({ key: p.key, label: p.label, points: p.points, enabled: p.enabled, date, start, end });
  }
  return out;
}

// The counted window that contains `now`, if any. Looks at yesterday and
// tomorrow too, because a window can cross midnight (late Isha, early Fajr).
export function findWindow(prayers, now, today) {
  for (const d of [addDays(today, -1), today, addDays(today, 1)]) {
    for (const w of windowsForDate(prayers, d)) {
      if (w.enabled && now >= w.start && now < w.end) return w;
    }
  }
  return null;
}

// Checks a prayer configuration. Returns a list of problems (empty = OK).
// `refDate` is any date; 8 days from it cover every weekday and the Friday swap.
export function validatePrayers(prayers, refDate = '2026-01-01') {
  const errors = [];
  for (const p of prayers) {
    if (p.key === 'jumuah') {
      if (!isHHMM(p.start_time) || !isHHMM(p.end_time)) errors.push(`${p.label}: start and end must be HH:MM`);
      else if (p.end_time <= p.start_time) errors.push(`${p.label}: end must be after start`);
    } else {
      if (!isHHMM(p.time)) errors.push(`${p.label}: time must be HH:MM`);
      if (!(Number.isInteger(p.before_min) && p.before_min >= 0)) errors.push(`${p.label}: minutes before must be 0 or more`);
      if (!(Number.isInteger(p.after_min) && p.after_min >= 0)) errors.push(`${p.label}: minutes after must be 0 or more`);
      if (p.before_min + p.after_min <= 0) errors.push(`${p.label}: window must be longer than 0 minutes`);
    }
    if (!(Number.isInteger(p.points) && p.points >= 0)) errors.push(`${p.label}: points must be 0 or more`);
  }
  if (errors.length) return errors;

  const all = [];
  for (let i = 0; i < 8; i++) all.push(...windowsForDate(prayers, addDays(refDate, i)));
  all.sort((a, b) => a.start - b.start);
  const seen = new Set();
  for (let i = 1; i < all.length; i++) {
    const a = all[i - 1], b = all[i];
    if (b.start < a.end) {
      const msg = `${a.label} and ${b.label} windows overlap`;
      if (!seen.has(msg)) { seen.add(msg); errors.push(msg); }
    }
  }
  return errors;
}

// Age groups. Under 7 joins the younger board. 18+ is not allowed.
export function groupForAge(age) {
  if (age >= 18) return null;
  return age <= 11 ? 'jr' : 'sr';
}

export function groupFor(dob, today) {
  return groupForAge(ageOn(dob, today));
}

export function displayName(first, last) {
  const initial = (last || '').trim().charAt(0).toUpperCase();
  return initial ? `${first.trim()} ${initial}.` : first.trim();
}

const collator = new Intl.Collator('en', { sensitivity: 'base' });

// Highest points first; equal points listed alphabetically.
export function compareRank(a, b) {
  return b.points - a.points || collator.compare(a.sortName, b.sortName);
}

// Whether Fajr counted on `date`: its on/off state as of that day's window start.
// With no toggle recorded before then, Fajr was on (the default).
export function prayerCountedOn(toggles, windowStart) {
  let enabled = true;
  for (const t of toggles) {
    if (t.at <= windowStart) enabled = t.enabled;
    else break;
  }
  return enabled;
}

// Fajr streak: Fajr days in a row, counted back from today.
// - a day Fajr was switched off is skipped (the streak pauses)
// - today without a scan yet doesn't break it while the window is still open or ahead
// - any other counted day without a scan ends the streak
export function fajrStreak({ scanDates, firstDate, today, now, isCounted, windowEnd }) {
  if (!firstDate) return 0;
  let count = 0;
  for (let d = today; d >= firstDate; d = addDays(d, -1)) {
    if (!isCounted(d)) continue;
    if (scanDates.has(d)) { count++; continue; }
    if (d === today && now < windowEnd(d)) continue;
    break;
  }
  return count;
}
