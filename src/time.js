// Local-time date helpers. Dates are handled as 'YYYY-MM-DD' strings in the
// mini PC's own time zone; prayer times are 'HH:MM' strings.

const pad = (n) => String(n).padStart(2, '0');

export function ymd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

// A Date for the given local date and 'HH:MM', plus optional minutes.
export function atTime(s, hhmm, plusMinutes = 0) {
  const [y, m, d] = s.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm + plusMinutes);
}

// 0 = Sunday ... 5 = Friday, 6 = Saturday
export function dayOfWeek(s) {
  return parseYmd(s).getDay();
}

// The week runs Saturday 00:00 to Friday 23:59.
export function weekStart(s) {
  const back = (dayOfWeek(s) + 1) % 7; // Sat -> 0, Sun -> 1, ... Fri -> 6
  return addDays(s, -back);
}

export function ageOn(dob, s) {
  const [by, bm, bd] = dob.split('-').map(Number);
  const [y, m, d] = s.split('-').map(Number);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age;
}

export function isHHMM(v) {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

// Is local time-of-day `now` inside the daily range [start, end)? Handles ranges over midnight.
export function inDailyRange(now, start, end) {
  const mins = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const s = sh * 60 + sm;
  const e = eh * 60 + em;
  if (s === e) return false;
  return s < e ? mins >= s && mins < e : mins >= s || mins < e;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function prettyDate(s) {
  const d = parseYmd(s);
  return `${DAY_NAMES[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
