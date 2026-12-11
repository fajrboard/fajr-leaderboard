// Admin HTTP API. Every route except session/login/setup needs a signed-in admin.
import { randomBytes } from 'node:crypto';
import { writeFileSync, readFileSync, rmSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDb, getPrayers, setSetting } from './db.js';
import {
  hasPin, setPin, checkPin, PIN_RULE, savePrayers, getDisplay, saveDisplay, kidsList,
  weeksWithScans, weekSummary, kidsCsv, scansCsv,
} from './admin.js';
import { weekStart } from './time.js';
import { syncStatus, saveSyncSettings, checkSyncSettings, cleanSyncUrl, fetchSheet, getSyncConfig, syncNow, syncFromCsv } from './sync.js';

const SESSION_IDLE_MS = 30 * 60 * 1000;
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;
const sessions = new Map(); // token -> expires (ms)
const fails = new Map(); // ip -> { n, until }

const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
export const BANNER_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };

function cookieToken(req) {
  const m = /(?:^|;\s*)fl_admin=([a-f0-9]{48})/.exec(req.headers.cookie || '');
  return m ? m[1] : null;
}

function signedIn(req) {
  const t = cookieToken(req);
  if (!t || !sessions.has(t)) return false;
  if (sessions.get(t) < Date.now()) { sessions.delete(t); return false; }
  sessions.set(t, Date.now() + SESSION_IDLE_MS); // stay signed in while active
  return true;
}

function startSession(res) {
  const t = randomBytes(24).toString('hex');
  sessions.set(t, Date.now() + SESSION_IDLE_MS);
  res.setHeader('Set-Cookie', `fl_admin=${t}; HttpOnly; SameSite=Strict; Path=/`);
}

function lockedFor(ip) {
  const f = fails.get(ip);
  return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 1000) : 0;
}
function noteFail(ip) {
  const f = fails.get(ip) || { n: 0, until: 0 };
  f.n += 1;
  if (f.n >= MAX_FAILS) { f.until = Date.now() + LOCK_MS; f.n = 0; }
  fails.set(ip, f);
}

const stamp = (d) => d.toISOString().slice(0, 16).replace(/[-:T]/g, (c) => (c === 'T' ? '-' : c === ':' ? '' : c));

// Returns true when it handled the request.
export async function handleAdmin(req, res, path, ctx) {
  if (!path.startsWith('/api/admin/')) return false;
  const { send, readJson, readRaw, isLocal, broadcast, now } = ctx;
  const db = ctx.getDb();
  const route = `${req.method} ${path.slice('/api/admin'.length)}`;
  const ip = req.socket.remoteAddress || '';

  // ----- open routes -----
  if (route === 'GET /session') {
    const needsSetup = !hasPin(db);
    send(res, 200, { signedIn: signedIn(req), needsSetup, canSetup: needsSetup && (ctx.DEMO || isLocal(req)) });
    return true;
  }
  if (route === 'POST /setup') {
    if (hasPin(db)) { send(res, 409, { error: 'A PIN is already set' }); return true; }
    if (!(ctx.DEMO || isLocal(req))) { send(res, 403, { error: 'Set the first PIN on the kiosk PC itself' }); return true; }
    const { pin } = await readJson(req);
    if (!PIN_RULE.test(pin || '')) { send(res, 400, { error: 'PIN must be 4 to 8 digits' }); return true; }
    setPin(db, pin);
    startSession(res);
    send(res, 200, { ok: true });
    return true;
  }
  if (route === 'POST /login') {
    const wait = lockedFor(ip);
    if (wait) { send(res, 429, { error: `Too many wrong PINs. Try again in ${Math.ceil(wait / 60)} min.` }); return true; }
    const { pin } = await readJson(req);
    if (!checkPin(db, String(pin ?? ''))) { noteFail(ip); send(res, 401, { error: 'Wrong PIN' }); return true; }
    fails.delete(ip);
    startSession(res);
    send(res, 200, { ok: true });
    return true;
  }
  if (route === 'POST /logout') {
    const t = cookieToken(req);
    if (t) sessions.delete(t);
    res.setHeader('Set-Cookie', 'fl_admin=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    send(res, 200, { ok: true });
    return true;
  }

  // ----- everything below needs a signed-in admin -----
  if (!signedIn(req)) { send(res, 401, { error: 'Please sign in' }); return true; }

  switch (route) {
    case 'PUT /pin': {
      const { current, next } = await readJson(req);
      if (!checkPin(db, String(current ?? ''))) { send(res, 400, { error: 'Current PIN is wrong' }); return true; }
      if (!PIN_RULE.test(next || '')) { send(res, 400, { error: 'New PIN must be 4 to 8 digits' }); return true; }
      setPin(db, next);
      send(res, 200, { ok: true });
      return true;
    }
    case 'GET /prayers':
      send(res, 200, { prayers: getPrayers(db) });
      return true;
    case 'PUT /prayers': {
      const { prayers } = await readJson(req);
      const r = savePrayers(db, Array.isArray(prayers) ? prayers : [], now());
      if (r.errors) { send(res, 400, { errors: r.errors }); return true; }
      broadcast('refresh', {});
      send(res, 200, { ok: true, prayers: getPrayers(db) });
      return true;
    }
    case 'GET /display':
      send(res, 200, getDisplay(db));
      return true;
    case 'PUT /display': {
      const r = saveDisplay(db, await readJson(req));
      if (r.errors) { send(res, 400, { errors: r.errors }); return true; }
      broadcast('refresh', {});
      send(res, 200, { ok: true, display: getDisplay(db) });
      return true;
    }
    case 'POST /banner': {
      const ext = IMAGE_TYPES[(req.headers['content-type'] || '').split(';')[0]];
      if (!ext) { send(res, 400, { error: 'Use a PNG, JPG or WebP image' }); return true; }
      const body = await readRaw(req, 5 * 1024 * 1024);
      if (!body) { send(res, 413, { error: 'Image must be 5 MB or smaller' }); return true; }
      for (const e of Object.keys(BANNER_TYPES)) rmSync(join(ctx.DATA_DIR, `banner.${e}`), { force: true });
      writeFileSync(join(ctx.DATA_DIR, `banner.${ext}`), body);
      setSetting(db, 'banner_image', `banner.${ext}?v=${Date.now()}`);
      broadcast('refresh', {});
      send(res, 200, { ok: true, display: getDisplay(db) });
      return true;
    }
    case 'DELETE /banner':
      for (const e of Object.keys(BANNER_TYPES)) rmSync(join(ctx.DATA_DIR, `banner.${e}`), { force: true });
      setSetting(db, 'banner_image', '');
      broadcast('refresh', {});
      send(res, 200, { ok: true, display: getDisplay(db) });
      return true;
    case 'GET /kids':
      send(res, 200, { kids: kidsList(db, now()) });
      return true;
    case 'GET /sync':
      send(res, 200, syncStatus(db));
      return true;
    case 'PUT /sync': {
      const r = saveSyncSettings(db, await readJson(req));
      if (r.errors) { send(res, 400, { errors: r.errors }); return true; }
      send(res, 200, { ok: true, changedSheet: r.changedSheet, sync: syncStatus(db) });
      return true;
    }
    case 'POST /sync/test': {
      // Try a link + key without saving or changing anything. A blank key means the saved one.
      const body = await readJson(req);
      const url = cleanSyncUrl(body.url);
      const key = String(body.key ?? '').trim() || getSyncConfig(db).key;
      const errors = checkSyncSettings(url, key);
      if (errors.length) { send(res, 400, { errors }); return true; }
      try {
        const { kids, problems } = await fetchSheet(url, key);
        send(res, 200, { ok: true, kids: kids.length, problems });
      } catch (e) {
        send(res, 200, { ok: false, error: e.message });
      }
      return true;
    }
    case 'POST /sync/now': {
      const last = await syncNow(db, now());
      if (last.ok) broadcast('refresh', {});
      send(res, 200, { last, sync: syncStatus(db) });
      return true;
    }
    case 'POST /sync/csv': {
      const body = await readRaw(req, 2 * 1024 * 1024);
      if (!body) { send(res, 413, { error: 'The file is too large (2 MB max).' }); return true; }
      const last = syncFromCsv(db, body.toString('utf8'), now());
      if (last.ok) broadcast('refresh', {});
      send(res, 200, { last, sync: syncStatus(db) });
      return true;
    }
    case 'GET /weeks':
      send(res, 200, { weeks: weeksWithScans(db) });
      return true;
    case 'GET /export/kids.csv':
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="kids-${stamp(now())}.csv"` });
      res.end('﻿' + kidsCsv(db)); // BOM so Excel reads Arabic/accents correctly
      return true;
    case 'GET /export/scans.csv':
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="scans-${stamp(now())}.csv"` });
      res.end('﻿' + scansCsv(db));
      return true;
    case 'GET /backup': {
      const file = makeBackup(db, ctx.DATA_DIR, `fajr-backup-${stamp(now())}.db`);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${file.name}"` });
      res.end(readFileSync(file.path));
      return true;
    }
    case 'POST /restore': {
      const body = await readRaw(req, 200 * 1024 * 1024);
      if (!body) { send(res, 413, { error: 'Backup file is too large' }); return true; }
      const tmp = join(ctx.DATA_DIR, 'backups', `incoming-${Date.now()}.db`);
      mkdirSync(join(ctx.DATA_DIR, 'backups'), { recursive: true });
      writeFileSync(tmp, body);
      const problem = checkBackupFile(tmp);
      if (problem) { rmSync(tmp, { force: true }); send(res, 400, { error: problem }); return true; }
      // Keep a copy of what we are about to replace.
      makeBackup(db, ctx.DATA_DIR, `before-restore-${stamp(now())}.db`);
      db.close();
      for (const f of [ctx.DB_PATH, `${ctx.DB_PATH}-wal`, `${ctx.DB_PATH}-shm`]) rmSync(f, { force: true });
      copyFileSync(tmp, ctx.DB_PATH);
      rmSync(tmp, { force: true });
      ctx.setDb(openDb(ctx.DB_PATH));
      sessions.clear(); // the restored file may have a different PIN
      broadcast('refresh', {});
      send(res, 200, { ok: true });
      return true;
    }
  }

  if (req.method === 'GET' && path.startsWith('/api/admin/weeks/')) {
    const ws = path.slice('/api/admin/weeks/'.length);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ws) || weekStart(ws) !== ws) { send(res, 400, { error: 'Not a week start (Saturday)' }); return true; }
    send(res, 200, weekSummary(db, ws));
    return true;
  }

  send(res, 404, { error: 'not found' });
  return true;
}

// A consistent copy of the live database, kept in data/backups (newest 20).
function makeBackup(db, dataDir, name) {
  const dir = join(dataDir, 'backups');
  mkdirSync(dir, { recursive: true });
  const path = join(dir, name);
  rmSync(path, { force: true });
  db.exec(`VACUUM INTO '${path.replace(/'/g, "''")}'`);
  const old = readdirSync(dir).filter((f) => f.endsWith('.db') && !f.startsWith('incoming-')).sort().reverse().slice(20);
  for (const f of old) rmSync(join(dir, f), { force: true });
  return { path, name };
}

function checkBackupFile(path) {
  let test;
  try {
    test = new DatabaseSync(path, { readOnly: true });
    if (test.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') return 'The backup file is damaged';
    const tables = new Set(test.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    for (const t of ['kids', 'scans', 'prayers', 'settings']) if (!tables.has(t)) return 'This is not a Fajr Leaderboard backup';
    return null;
  } catch {
    return 'This is not a Fajr Leaderboard backup';
  } finally {
    try { test?.close(); } catch {}
  }
}

export function bannerFileExists(dataDir, name) {
  return existsSync(join(dataDir, name));
}
