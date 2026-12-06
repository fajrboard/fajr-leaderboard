// Admin logic: PIN, display settings, kids list, history, CSV export.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { getSettings, setSetting, getPrayers } from './db.js';
import { ymd, addDays, weekStart, ageOn, prettyDate, isHHMM } from './time.js';
import { groupFor, displayName, compareRank, validatePrayers } from './rules.js';
import { setPrayerEnabled, fajrStreaks, BOARD_SIZE } from './service.js';

// ---------- PIN ----------
export const PIN_RULE = /^\d{4,8}$/;

export function hasPin(db) {
  return !!getSettings(db).admin_pin;
}

export function setPin(db, pin) {
  if (!PIN_RULE.test(pin)) throw new Error('PIN must be 4 to 8 digits');
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pin, salt, 32).toString('hex');
  setSetting(db, 'admin_pin', `${salt}:${hash}`);
}

export function checkPin(db, pin) {
  const stored = getSettings(db).admin_pin;
  if (!stored || typeof pin !== 'string') return false;
  const [salt, hash] = stored.split(':');
  const test = scryptSync(pin, salt, 32);
  return timingSafeEqual(test, Buffer.from(hash, 'hex'));
}

// ---------- prayers ----------
// `input` is the full list from the admin page. Returns { errors } or { ok }.
export function savePrayers(db, input, now) {
  const current = getPrayers(db);
  const next = current.map((p) => {
    const i = input.find((x) => x.key === p.key) || {};
    const n = { ...p };
    if (p.key === 'jumuah') {
      if (i.start_time !== undefined) n.start_time = i.start_time;
      if (i.end_time !== undefined) n.end_time = i.end_time;
    } else {
      if (i.time !== undefined) n.time = i.time;
      if (i.before_min !== undefined) n.before_min = Number(i.before_min);
      if (i.after_min !== undefined) n.after_min = Number(i.after_min);
    }
    if (i.points !== undefined) n.points = Number(i.points);
    if (i.enabled !== undefined) n.enabled = !!i.enabled;
    return n;
  });
  const errors = validatePrayers(next);
  if (errors.length) return { errors };

  const upd = db.prepare('UPDATE prayers SET time = ?, before_min = ?, after_min = ?, start_time = ?, end_time = ?, points = ? WHERE key = ?');
  for (const n of next) {
    upd.run(n.time ?? null, n.before_min ?? null, n.after_min ?? null, n.start_time ?? null, n.end_time ?? null, n.points, n.key);
    const was = current.find((p) => p.key === n.key).enabled;
    if (was !== n.enabled) setPrayerEnabled(db, n.key, n.enabled, now);
  }
  return { ok: true };
}

// ---------- display settings ----------
export const ROTATIONS = ['none', 'cw', 'ccw'];

export function getDisplay(db) {
  const s = getSettings(db);
  return {
    banner_title: s.banner_title,
    banner_subtitle: s.banner_subtitle,
    banner_image: s.banner_image || '',
    dim_enabled: s.dim_enabled === '1',
    dim_start: s.dim_start,
    dim_end: s.dim_end,
    popup_seconds: Number(s.popup_seconds),
    rotation: s.rotation || 'none',
  };
}

export function saveDisplay(db, input) {
  const errors = [];
  const title = String(input.banner_title ?? '').trim();
  const subtitle = String(input.banner_subtitle ?? '').trim();
  if (title.length > 60) errors.push('Banner title: 60 characters at most');
  if (subtitle.length > 80) errors.push('Banner second line: 80 characters at most');
  if (!isHHMM(input.dim_start) || !isHHMM(input.dim_end)) errors.push('Dimming hours must be HH:MM');
  const popup = Number(input.popup_seconds);
  if (!(Number.isInteger(popup) && popup >= 2 && popup <= 10)) errors.push('Popup time must be 2 to 10 seconds');
  if (!ROTATIONS.includes(input.rotation)) errors.push('Unknown screen rotation');
  if (errors.length) return { errors };
  setSetting(db, 'banner_title', title);
  setSetting(db, 'banner_subtitle', subtitle);
  setSetting(db, 'dim_enabled', input.dim_enabled ? '1' : '0');
  setSetting(db, 'dim_start', input.dim_start);
  setSetting(db, 'dim_end', input.dim_end);
  setSetting(db, 'popup_seconds', String(popup));
  setSetting(db, 'rotation', input.rotation);
  return { ok: true };
}

// ---------- kids ----------
export function kidsList(db, now) {
  const today = ymd(now);
  const ws = weekStart(today);
  const kids = db.prepare('SELECT * FROM kids ORDER BY first_name, last_name').all();
  const week = new Map(db.prepare('SELECT kid_id, SUM(points) AS p FROM scans WHERE prayer_date BETWEEN ? AND ? GROUP BY kid_id')
    .all(ws, addDays(ws, 6)).map((r) => [r.kid_id, r.p]));
  const all = new Map(db.prepare('SELECT kid_id, COUNT(*) AS n, MAX(prayer_date) AS last FROM scans GROUP BY kid_id')
    .all().map((r) => [r.kid_id, r]));
  const streaks = fajrStreaks(db, now, kids.map((k) => k.id));
  return kids.map((k) => {
    const age = ageOn(k.dob, today);
    const g = groupFor(k.dob, today);
    return {
      id: k.id,
      name: `${k.first_name} ${k.last_name}`,
      age,
      group: g === 'jr' ? '11 & under' : g === 'sr' ? '12–17' : '—',
      gender: k.gender || '',
      active: !!k.active,
      status: k.active ? 'Active' : k.inactive_reason === 'turned_18' ? 'Turned 18' : 'Removed from sheet',
      weekPoints: week.get(k.id) || 0,
      streak: streaks[k.id] || 0,
      totalPrayers: all.get(k.id)?.n || 0,
      lastPrayer: all.get(k.id)?.last || '',
    };
  });
}

// ---------- history ----------
export function weeksWithScans(db) {
  const starts = new Set();
  for (const r of db.prepare('SELECT DISTINCT prayer_date FROM scans ORDER BY prayer_date DESC').all()) starts.add(weekStart(r.prayer_date));
  return [...starts].map((s) => ({ start: s, label: `${prettyDate(s)} – ${prettyDate(addDays(s, 6))}` }));
}

// One week's results: top 10 per age group (ages as of the week's last day),
// totals, and every kid's attendance by prayer.
export function weekSummary(db, ws) {
  const we = addDays(ws, 6);
  const prayers = getPrayers(db);
  const rows = db.prepare(`SELECT s.kid_id, s.prayer_key, s.points, k.first_name, k.last_name, k.dob
    FROM scans s JOIN kids k ON k.id = s.kid_id WHERE s.prayer_date BETWEEN ? AND ?`).all(ws, we);
  const byKid = new Map();
  for (const r of rows) {
    if (!byKid.has(r.kid_id)) {
      byKid.set(r.kid_id, {
        id: r.kid_id, name: displayName(r.first_name, r.last_name), fullName: `${r.first_name} ${r.last_name}`,
        sortName: `${r.first_name} ${r.last_name}`, group: groupFor(r.dob, we) || 'sr', points: 0, counts: {},
      });
    }
    const k = byKid.get(r.kid_id);
    k.points += r.points;
    k.counts[r.prayer_key] = (k.counts[r.prayer_key] || 0) + 1;
  }
  const all = [...byKid.values()].sort(compareRank);
  const top = (g) => all.filter((k) => k.group === g).slice(0, BOARD_SIZE).map((k, i) => ({ rank: i + 1, name: k.name, points: k.points }));
  const minutes = Number(getSettings(db).minutes_per_prayer) || 15;
  return {
    start: ws,
    label: `${prettyDate(ws)} – ${prettyDate(we)}`,
    prayers: prayers.map((p) => ({ key: p.key, label: p.label })),
    top: { jr: top('jr'), sr: top('sr') },
    totals: { kids: byKid.size, prayers: rows.length, hours: Math.round((rows.length * minutes) / 60) },
    kids: all.map(({ sortName, ...k }) => k),
  };
}

// ---------- CSV ----------
function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop Excel treating text as a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
const toCsv = (header, rows) => [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

export function kidsCsv(db) {
  const rows = db.prepare('SELECT * FROM kids ORDER BY id').all();
  return toCsv(['id', 'first_name', 'last_name', 'dob', 'gender', 'parent_name', 'parent_email', 'active', 'inactive_reason', 'created_at', 'updated_at'],
    rows.map((k) => [k.id, k.first_name, k.last_name, k.dob, k.gender, k.parent_name, k.parent_email, k.active, k.inactive_reason, k.created_at, k.updated_at]));
}

export function scansCsv(db) {
  const rows = db.prepare(`SELECT s.id, s.kid_id, k.first_name, k.last_name, s.prayer_key, s.prayer_date, s.scanned_at, s.points
    FROM scans s LEFT JOIN kids k ON k.id = s.kid_id ORDER BY s.scanned_at`).all();
  const local = (iso) => { const d = new Date(iso); return `${ymd(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  return toCsv(['scan_id', 'kid_id', 'first_name', 'last_name', 'prayer', 'prayer_date', 'scanned_at', 'points', 'week_start'],
    rows.map((r) => [r.id, r.kid_id, r.first_name, r.last_name, r.prayer_key, r.prayer_date, local(r.scanned_at), r.points, weekStart(r.prayer_date)]));
}
