// Registration sync: pull the kids list from the Google Sheet's sync link (or a CSV upload)
// and bring the local kids table in line with it.
//   - new ID            -> kid added
//   - known ID          -> kid updated (names, date of birth, ...); reactivated if they were removed
//   - ID no longer there -> kid deactivated ("Removed from sheet"), history kept
import { getSettings, setSetting } from './db.js';
import { upsertKid, deactivateKid, normalizeCode } from './service.js';

export const SYNC_EVERY_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 30_000;
const ID_RULE = /^[A-Z]{1,4}-\d{4,}$/;

export function getSyncConfig(db) {
  const s = getSettings(db);
  return {
    url: s.sync_url || '',
    key: s.sync_key || '',
    last: s.sync_last ? JSON.parse(s.sync_last) : null,
  };
}

// What the admin page may see (never the full key).
export function syncStatus(db) {
  const { url, key, last } = getSyncConfig(db);
  return { url, keySet: !!key, keyEnd: key ? key.slice(-4) : '', everyMinutes: SYNC_EVERY_MS / 60000, last };
}

// Links copied while signed in to several Google accounts contain /u/1/ — they only work in that browser.
export function cleanSyncUrl(url) {
  return String(url ?? '').trim().replace(/^(https:\/\/script\.google\.com\/macros)\/u\/\d+\/s\//, '$1/s/');
}

export function checkSyncSettings(url, key) {
  const errors = [];
  let u = null;
  try { u = new URL(url); } catch { /* handled below */ }
  if (!u || u.protocol !== 'https:') errors.push('The sync link must be a full https:// link (from "Show sync link & key" in the sheet).');
  if (!key || key.length < 16) errors.push('The sync key looks too short.');
  return errors;
}

export function saveSyncSettings(db, { url, key }) {
  const cur = getSyncConfig(db);
  const nextUrl = cleanSyncUrl(url);
  const nextKey = String(key ?? '').trim() || cur.key; // blank key = keep the saved one
  const errors = checkSyncSettings(nextUrl, nextKey);
  if (errors.length) return { errors };
  setSetting(db, 'sync_url', nextUrl);
  setSetting(db, 'sync_key', nextKey);
  return { ok: true, changedSheet: !!cur.url && cur.url !== nextUrl };
}

// Fetch the list from the sheet. Returns { kids, problems } or throws an Error with a plain message.
export async function fetchSheet(url, key, fetchImpl = fetch) {
  const full = new URL(url);
  full.searchParams.set('key', key);
  let res;
  try {
    res = await fetchImpl(full, { redirect: 'follow', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'The sheet took too long to answer. Is the internet working?'
      : 'Could not reach the sheet. Is the internet working?');
  }
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch {
    throw new Error(res.status === 404 ? 'Sync link not found. Copy the link ending in /exec from Deploy → Manage deployments in Apps Script.'
      : 'The link did not return the kids list. Check the link, and that the web app is deployed with access "Anyone".');
  }
  if (!body.ok) throw new Error(body.error === 'bad_key' ? 'The sync key is wrong.' : `The sheet answered with an error: ${body.error || 'unknown'}`);
  if (!Array.isArray(body.kids)) throw new Error('The sheet answered, but without a kids list.');
  return { kids: body.kids, problems: Array.isArray(body.problems) ? body.problems : [] };
}

function cleanKid(k) {
  const s = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
  return {
    id: normalizeCode(k.id), first_name: s(k.first_name), last_name: s(k.last_name), dob: s(k.dob),
    gender: s(k.gender) || null, parent_name: s(k.parent_name) || null, parent_email: s(k.parent_email).toLowerCase() || null,
  };
}

function validDob(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return false;
  const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return t.getUTCMonth() === +m[2] - 1 && t.getUTCDate() === +m[3];
}

// Bring the kids table in line with a full list. Returns counts and any rows that were skipped.
export function applyKidList(db, list, now, { source = 'sheet' } = {}) {
  const problems = [];
  const kids = [];
  const seen = new Set();
  for (const raw of list) {
    const k = cleanKid(raw);
    const issue = !ID_RULE.test(k.id) ? 'missing or invalid ID'
      : seen.has(k.id) ? 'same ID used twice'
      : !k.first_name || !k.last_name ? 'name missing'
      : !validDob(k.dob) ? 'date of birth not readable'
      : '';
    if (issue) { problems.push({ id: k.id, name: `${k.first_name} ${k.last_name}`.trim(), issue }); continue; }
    seen.add(k.id);
    kids.push(k);
  }

  const before = new Map(db.prepare('SELECT * FROM kids').all().map((k) => [k.id, k]));
  const activeBefore = [...before.values()].filter((k) => k.active).length;
  // Safety: an empty list would remove everyone — more likely a broken sheet than a real change.
  if (kids.length === 0 && activeBefore > 0) {
    throw new Error(`The ${source} has no valid kids, so nothing was changed (it would have removed all ${activeBefore}).`);
  }

  const r = { added: 0, updated: 0, reactivated: 0, removed: 0, skippedAdults: 0, unchanged: 0, total: kids.length, problems };
  db.exec('BEGIN');
  try {
    for (const k of kids) {
      const old = before.get(k.id);
      const out = upsertKid(db, k, now);
      if (out.action === 'skipped_adult') { r.skippedAdults++; continue; }
      if (!old) { r.added++; continue; }
      const cur = db.prepare('SELECT * FROM kids WHERE id = ?').get(k.id);
      if (!old.active && cur.active) r.reactivated++;
      else if (['first_name', 'last_name', 'dob', 'gender', 'parent_name', 'parent_email', 'active'].some((f) => (old[f] ?? null) !== (cur[f] ?? null))) r.updated++;
      else r.unchanged++;
    }
    for (const [id, old] of before) {
      if (old.active && !seen.has(id)) { deactivateKid(db, id, 'removed_from_sheet', now); r.removed++; }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return r;
}

function recordResult(db, now, source, result, error) {
  const last = { at: now.toISOString(), source, ok: !error, error: error || null, result: result || null };
  setSetting(db, 'sync_last', JSON.stringify(last));
  return last;
}

// Pull from the saved sync link and apply. Never throws: the outcome is stored and returned.
// If a sync is already running (timer + button), the second call waits for the first.
let running = null;
export function syncNow(db, now, fetchImpl = fetch) {
  if (!running) running = doSync(db, now, fetchImpl).finally(() => { running = null; });
  return running;
}

async function doSync(db, now, fetchImpl) {
  const { url, key } = getSyncConfig(db);
  if (!url || !key) return { at: now.toISOString(), source: 'sheet', ok: false, error: 'Sync is not set up yet.', result: null, skipped: true };
  try {
    const { kids, problems } = await fetchSheet(url, key, fetchImpl);
    const result = applyKidList(db, kids, now, { source: 'sheet' });
    result.sheetProblems = problems;
    return recordResult(db, now, 'sheet', result, null);
  } catch (e) {
    return recordResult(db, now, 'sheet', null, e.message);
  }
}

// ---------- CSV fallback (File → Download → CSV of the sheet's "Kids" tab) ----------

export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

const CSV_COLUMNS = {
  id: ['id'], first_name: ['first name', 'first_name'], last_name: ['last name', 'last_name'],
  dob: ['date of birth', 'dob'], gender: ['gender'], parent_name: ['parent name', 'parent_name'], parent_email: ['parent email', 'parent_email'],
};

export function kidsFromCsv(text) {
  const rows = parseCsv(text);
  if (rows.length < 1) throw new Error('The file is empty.');
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = {};
  for (const [field, names] of Object.entries(CSV_COLUMNS)) col[field] = head.findIndex((h) => names.includes(h));
  const missing = ['id', 'first_name', 'last_name', 'dob'].filter((f) => col[f] < 0);
  if (missing.length) {
    throw new Error('This doesn\'t look like the "Kids" tab. Columns needed: ID, First name, Last name, Date of birth.');
  }
  return rows.slice(1).map((r) => Object.fromEntries(Object.entries(col).map(([f, i]) => [f, i >= 0 ? r[i] ?? '' : ''])));
}

export function syncFromCsv(db, text, now) {
  try {
    const result = applyKidList(db, kidsFromCsv(text), now, { source: 'CSV file' });
    return recordResult(db, now, 'csv', result, null);
  } catch (e) {
    return recordResult(db, now, 'csv', null, e.message);
  }
}
