// Scanning, the weekly leaderboard and kid records, on top of the database.
import { getPrayers, getSettings, getToggles } from './db.js';
import { ymd, addDays, weekStart, ageOn, prettyDate, inDailyRange } from './time.js';
import {
  findWindow, windowsForDate, groupFor, displayName, compareRank, fajrStreak, prayerCountedOn,
} from './rules.js';

export const BOARD_SIZE = 10;

export function normalizeCode(raw) {
  return String(raw ?? '').trim().toUpperCase();
}

// Add or update a kid by ID (used by sync and the demo seed).
// Nobody 18 or older is added; an existing kid who is 18+ is deactivated.
export function upsertKid(db, kid, now) {
  const today = ymd(now);
  const id = normalizeCode(kid.id);
  const adult = ageOn(kid.dob, today) >= 18;
  const existing = db.prepare('SELECT id FROM kids WHERE id = ?').get(id);
  if (!existing && adult) return { action: 'skipped_adult', id };
  const stamp = now.toISOString();
  if (existing) {
    db.prepare(`UPDATE kids SET first_name = ?, last_name = ?, dob = ?, gender = ?, parent_name = ?, parent_email = ?,
      active = ?, inactive_reason = ?, updated_at = ? WHERE id = ?`)
      .run(kid.first_name, kid.last_name, kid.dob, kid.gender ?? null, kid.parent_name ?? null, kid.parent_email ?? null,
        adult ? 0 : 1, adult ? 'turned_18' : null, stamp, id);
    return { action: 'updated', id };
  }
  db.prepare(`INSERT INTO kids (id, first_name, last_name, dob, gender, parent_name, parent_email, active, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
    .run(id, kid.first_name, kid.last_name, kid.dob, kid.gender ?? null, kid.parent_name ?? null, kid.parent_email ?? null,
      stamp, stamp);
  return { action: 'added', id };
}

export function deactivateKid(db, id, reason, now) {
  db.prepare('UPDATE kids SET active = 0, inactive_reason = ?, updated_at = ? WHERE id = ? AND active = 1')
    .run(reason, now.toISOString(), normalizeCode(id));
}

// Deactivate every active kid who is now 18 or older. Returns how many.
export function deactivateAdults(db, now) {
  const today = ymd(now);
  let n = 0;
  for (const k of db.prepare('SELECT id, dob FROM kids WHERE active = 1').all()) {
    if (ageOn(k.dob, today) >= 18) { deactivateKid(db, k.id, 'turned_18', now); n++; }
  }
  return n;
}

// Switch a prayer on or off, remembering when (the Fajr streak pauses on "off" days).
export function setPrayerEnabled(db, key, enabled, now) {
  db.prepare('UPDATE prayers SET enabled = ? WHERE key = ?').run(enabled ? 1 : 0, key);
  db.prepare('INSERT INTO prayer_toggles (prayer_key, enabled, changed_at) VALUES (?, ?, ?)')
    .run(key, enabled ? 1 : 0, now.toISOString());
}

// Fajr streak for every kid, as { kidId: days }.
export function fajrStreaks(db, now, kidIds) {
  const today = ymd(now);
  const prayers = getPrayers(db);
  const fajr = prayers.find((p) => p.key === 'fajr');
  const toggles = getToggles(db, 'fajr');
  const fajrWindow = (d) => windowsForDate([fajr], d)[0];
  const countedCache = new Map();
  const isCounted = (d) => {
    if (!countedCache.has(d)) countedCache.set(d, prayerCountedOn(toggles, fajrWindow(d).start));
    return countedCache.get(d);
  };
  const windowEnd = (d) => fajrWindow(d).end;

  const byKid = new Map();
  for (const r of db.prepare("SELECT kid_id, prayer_date FROM scans WHERE prayer_key = 'fajr' ORDER BY prayer_date").all()) {
    if (!byKid.has(r.kid_id)) byKid.set(r.kid_id, new Set());
    byKid.get(r.kid_id).add(r.prayer_date);
  }
  const out = {};
  for (const id of kidIds) {
    const dates = byKid.get(id);
    const firstDate = dates ? [...dates][0] : null;
    out[id] = dates ? fajrStreak({ scanDates: dates, firstDate, today, now, isCounted, windowEnd }) : 0;
  }
  return out;
}

// The weekly leaderboard, stats, and every active kid's rank.
export function leaderboard(db, now) {
  const today = ymd(now);
  const ws = weekStart(today);
  const we = addDays(ws, 6);
  const settings = getSettings(db);

  const kids = db.prepare('SELECT id, first_name, last_name, dob FROM kids WHERE active = 1').all();
  const totals = new Map();
  for (const r of db.prepare(`SELECT kid_id, SUM(points) AS total,
      SUM(CASE WHEN prayer_date < ? THEN points ELSE 0 END) AS before_today
      FROM scans WHERE prayer_date BETWEEN ? AND ? GROUP BY kid_id`).all(today, ws, we)) {
    totals.set(r.kid_id, { total: r.total, start: r.before_today });
  }
  const streaks = fajrStreaks(db, now, kids.map((k) => k.id));

  const groups = { jr: [], sr: [] };
  for (const k of kids) {
    const g = groupFor(k.dob, today);
    if (!g) continue;
    const t = totals.get(k.id) || { total: 0, start: 0 };
    groups[g].push({
      id: k.id,
      name: displayName(k.first_name, k.last_name),
      sortName: `${k.first_name} ${k.last_name}`,
      points: t.total,
      startPoints: t.start,
      streak: streaks[k.id] || 0,
      group: g,
    });
  }

  const ranks = {};
  const boards = {};
  for (const g of ['jr', 'sr']) {
    // Rank at the start of today, for the ▲ arrows.
    const startRank = new Map();
    groups[g].filter((e) => e.startPoints > 0)
      .map((e) => ({ ...e, points: e.startPoints }))
      .sort(compareRank)
      .forEach((e, i) => startRank.set(e.id, i + 1));

    const ranked = groups[g].filter((e) => e.points > 0).sort(compareRank);
    ranked.forEach((e, i) => {
      e.rank = i + 1;
      if (e.startPoints === 0) e.arrow = { type: 'new' };
      else {
        const up = startRank.get(e.id) - e.rank;
        e.arrow = up > 0 ? { type: 'up', n: up } : null;
      }
      ranks[e.id] = e.rank;
    });
    boards[g] = ranked.slice(0, BOARD_SIZE).map(({ sortName, startPoints, ...row }) => row);
  }

  const s = db.prepare('SELECT COUNT(DISTINCT kid_id) AS kids, COUNT(*) AS prayers FROM scans WHERE prayer_date BETWEEN ? AND ?')
    .get(ws, we);
  const minutes = Number(settings.minutes_per_prayer) || 15;
  return {
    week: { start: ws, end: we, label: `${prettyDate(ws)} – ${prettyDate(we)}` },
    boards,
    ranks,
    streaks,
    stats: { kids: s.kids, prayers: s.prayers, hours: Math.round((s.prayers * minutes) / 60) },
  };
}

// Handle one scan. Result types:
//   ok         – recorded; includes popup details and the fresh board
//   duplicate  – already counted in this window (the kiosk ignores it)
//   no_window  – not inside any counted prayer window
//   unknown    – unknown or deactivated code
export function recordScan(db, rawCode, now) {
  const code = normalizeCode(rawCode);
  const today = ymd(now);
  const kid = code ? db.prepare('SELECT * FROM kids WHERE id = ?').get(code) : null;
  if (!kid || !kid.active) return { type: 'unknown', code };
  if (ageOn(kid.dob, today) >= 18) {
    deactivateKid(db, kid.id, 'turned_18', now);
    return { type: 'unknown', code };
  }

  const win = findWindow(getPrayers(db), now, today);
  if (!win) return { type: 'no_window', code };

  const res = db.prepare(`INSERT OR IGNORE INTO scans (kid_id, prayer_key, prayer_date, scanned_at, points)
    VALUES (?, ?, ?, ?, ?)`).run(kid.id, win.key, win.date, now.toISOString(), win.points);
  if (res.changes === 0) return { type: 'duplicate', code, prayer: win.key };

  const board = leaderboard(db, now);
  return {
    type: 'ok',
    kidId: kid.id,
    name: displayName(kid.first_name, kid.last_name),
    prayer: win.key,
    prayerLabel: win.label,
    points: win.points,
    rank: board.ranks[kid.id],
    streak: board.streaks[kid.id] || 0,
    group: groupFor(kid.dob, today),
    board,
  };
}

// What the kiosk needs besides the board.
export function kioskSettings(db, now) {
  const s = getSettings(db);
  return {
    popupSeconds: Number(s.popup_seconds) || 4,
    glowSeconds: Number(s.glow_seconds) || 5,
    dim: s.dim_enabled === '1' && inDailyRange(now, s.dim_start, s.dim_end),
    bannerTitle: s.banner_title,
    bannerSubtitle: s.banner_subtitle,
    // e.g. "banner.png?v=1765..." when an image is uploaded
    bannerImage: s.banner_image || '',
    rotation: s.rotation || 'none',
  };
}
