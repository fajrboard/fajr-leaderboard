// Fajr Leaderboard local server.
//   node src/server.js          real mode: data/fajr.db
//   node src/server.js --demo   demo mode: data/demo.db + test clock + /dev panel
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes } from 'node:crypto';
import { openDb, getPrayers } from './db.js';
import * as clock from './clock.js';
import { recordScan, leaderboard, kioskSettings, deactivateAdults } from './service.js';
import { windowsForDate } from './rules.js';
import { ymd, addDays } from './time.js';
import { handleAdmin, BANNER_TYPES } from './admin-routes.js';
import { syncNow, SYNC_EVERY_MS } from './sync.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = process.argv.includes('--demo');
const PORT = Number(process.env.PORT) || 8080;
const DB_PATH = process.env.FL_DB || (DEMO ? join(ROOT, 'data', 'demo', 'demo.db') : join(ROOT, 'data', 'fajr.db'));
const DATA_DIR = dirname(DB_PATH);

// Version: from package.json. build.json is written by deploy/update-from-mac.sh
// (commit + install time); on a development Mac the commit comes from git instead.
function buildInfo() {
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  let b = {};
  try { b = JSON.parse(readFileSync(join(ROOT, 'build.json'), 'utf8')); } catch { /* not installed by the update script */ }
  if (!b.commit) {
    try {
      const git = (...a) => execFileSync('git', a, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
      b.commit = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain', '--untracked-files=no') ? '+changes' : '');
    } catch { /* no git here */ }
  }
  return { version, commit: b.commit || '', installedAt: b.installedAt || '' };
}
const BUILD = buildInfo();

let db = openDb(DB_PATH);

// Demo: start the test clock at the moment the demo data was built for
// (scripts/seed-demo.js writes it), so the board looks the same every run.
function startDemoClock() {
  try {
    const start = new Date(readFileSync(join(DATA_DIR, 'demo-now.txt'), 'utf8').trim());
    if (!Number.isNaN(start.getTime())) clock.setNow(start);
  } catch { /* no demo moment saved: use real time */ }
}
if (DEMO) startDemoClock();

// ---------- live updates (Server-Sent Events) ----------
// `clients` is the kiosk itself; `viewers` are view-only screens (/board/) on the network.
const clients = new Set();
const viewers = new Set();
const MAX_VIEWERS = 20;
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
  if (!viewers.size) return;
  const view = event === 'scan'
    ? { popup: { ...data.popup, kidId: viewId(data.popup.kidId) }, board: viewBoard(data.board) }
    : data;
  const vmsg = `event: ${event}\ndata: ${JSON.stringify(view)}\n\n`;
  for (const res of viewers) res.write(vmsg);
}

// The kiosk only needs the visible boards and stats, not every kid's ID.
function publicBoard(board) {
  return { week: board.week, boards: board.boards, stats: board.stats };
}

// View-only screens can be opened by any device on the network, so they never see
// real kid IDs (the ID is what the QR card contains). Each ID is swapped for a code
// that only lets the screen match a scan popup to its row; it changes on every restart.
const VIEW_SALT = randomBytes(16).toString('hex');
const viewId = (id) => createHash('sha256').update(VIEW_SALT + id).digest('hex').slice(0, 12);
function viewBoard(board) {
  const boards = {};
  for (const [g, rows] of Object.entries(board.boards)) boards[g] = rows.map((r) => ({ ...r, id: viewId(r.id) }));
  return { ...board, boards };
}

function kioskState() {
  const now = clock.now();
  return { board: publicBoard(leaderboard(db, now)), settings: kioskSettings(db, now) };
}

// ---------- helpers ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

// Reads the request body; returns null if it is bigger than `limit` bytes.
async function readRaw(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  const raw = await readRaw(req, 1e5);
  if (raw === null) throw new Error('too large');
  return raw.length ? JSON.parse(raw.toString('utf8')) : {};
}

async function serveStatic(res, dir, rel) {
  const safe = normalize(rel || 'index.html').replace(/^(\.\.[/\\])+/, '');
  const file = join(ROOT, 'public', dir, safe);
  if (!file.startsWith(join(ROOT, 'public', dir))) return send(res, 404, { error: 'not found' });
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(body);
  } catch {
    send(res, 404, { error: 'not found' });
  }
}

const adminCtx = {
  DEMO, DB_PATH, DATA_DIR, send, readJson, readRaw, isLocal, broadcast,
  now: () => clock.now(),
  getDb: () => db,
  setDb: (next) => { db = next; },
};

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;
  // The kiosk runs on this PC. Scanning and the kiosk feed are only open to it
  // (in demo mode, to any device, for testing).
  const kioskAllowed = DEMO || isLocal(req);

  try {
    if (path === '/') { res.writeHead(302, { Location: '/kiosk/' }); return res.end(); }

    if (path.startsWith('/kiosk/')) return serveStatic(res, 'kiosk', path.slice('/kiosk/'.length));
    if (path === '/board') { res.writeHead(302, { Location: '/board/' }); return res.end(); }
    if (path.startsWith('/board/')) return serveStatic(res, 'board', path.slice('/board/'.length));
    if (path === '/admin') { res.writeHead(302, { Location: '/admin/' }); return res.end(); }
    if (path.startsWith('/admin/')) return serveStatic(res, 'admin', path.slice('/admin/'.length));

    if (await handleAdmin(req, res, path, adminCtx)) return;

    if (path === '/api/version' && req.method === 'GET') return send(res, 200, BUILD);

    if (path === '/media/banner' && req.method === 'GET') {
      for (const [ext, type] of Object.entries(BANNER_TYPES)) {
        try {
          const body = await readFile(join(DATA_DIR, `banner.${ext}`));
          res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
          return res.end(body);
        } catch { /* try next */ }
      }
      return send(res, 404, { error: 'no banner' });
    }

    if (path === '/api/kiosk' && req.method === 'GET') {
      if (!kioskAllowed) return send(res, 403, { error: 'kiosk only' });
      return send(res, 200, kioskState());
    }

    // View-only leaderboard for extra screens: open to the local network, read-only.
    if (path === '/api/board' && req.method === 'GET') {
      const now = clock.now();
      return send(res, 200, { board: viewBoard(publicBoard(leaderboard(db, now))), settings: { ...kioskSettings(db, now), rotation: 'none' } });
    }

    if (path === '/api/board/events' && req.method === 'GET') {
      if (viewers.size >= MAX_VIEWERS) return send(res, 503, { error: 'too many screens' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      viewers.add(res);
      req.on('close', () => viewers.delete(res));
      return;
    }

    if (path === '/api/events' && req.method === 'GET') {
      if (!kioskAllowed) return send(res, 403, { error: 'kiosk only' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.write('retry: 3000\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    if (path === '/api/scan' && req.method === 'POST') {
      if (!kioskAllowed) return send(res, 403, { error: 'kiosk only' });
      const { code } = await readJson(req);
      const result = recordScan(db, code, clock.now());
      if (result.type === 'ok') {
        const { board, ...popup } = result;
        broadcast('scan', { popup, board: publicBoard(board) });
      } else if (result.type === 'no_window' || result.type === 'unknown') {
        broadcast('notice', { type: result.type });
      }
      // duplicates are ignored silently
      const { board, ...summary } = result;
      return send(res, 200, summary);
    }

    // ----- demo / test tools -----
    if (DEMO && path.startsWith('/dev')) {
      if (path === '/dev' || path === '/dev/') return serveStatic(res, 'dev', 'index.html');
      return serveStatic(res, 'dev', path.slice('/dev/'.length));
    }
    if (DEMO && path === '/api/dev/state' && req.method === 'GET') {
      const now = clock.now();
      const today = ymd(now);
      const prayers = getPrayers(db);
      const windows = [addDays(today, -1), today, addDays(today, 1)].flatMap((d) => windowsForDate(prayers, d))
        .map((w) => ({ key: w.key, label: w.label, date: w.date, start: w.start.toISOString(), end: w.end.toISOString(), points: w.points, enabled: w.enabled }));
      const kids = db.prepare('SELECT id, first_name, last_name, dob, active FROM kids ORDER BY id').all();
      return send(res, 200, { now: now.toISOString(), testClock: clock.isOverridden(), windows, kids });
    }
    if (DEMO && path === '/api/dev/reset' && req.method === 'POST') {
      // Fresh demo data and clock back to the demo moment, without restarting.
      db.close();
      try {
        execFileSync(process.execPath, [join(ROOT, 'scripts', 'seed-demo.js')], { stdio: 'ignore' });
      } finally {
        db = openDb(DB_PATH);
      }
      startDemoClock();
      broadcast('refresh', {});
      return send(res, 200, { now: clock.now().toISOString() });
    }
    if (DEMO && path === '/api/dev/clock' && req.method === 'POST') {
      const body = await readJson(req);
      if (body.reset) clock.resetClock();
      else {
        const d = new Date(body.iso);
        if (Number.isNaN(d.getTime())) return send(res, 400, { error: 'bad time' });
        clock.setNow(d);
      }
      deactivateAdults(db, clock.now());
      broadcast('refresh', {});
      return send(res, 200, { now: clock.now().toISOString() });
    }

    send(res, 404, { error: 'not found' });
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, 500, { error: 'server error' });
  }
});

// Once a minute: deactivate kids who turned 18, and nudge the kiosk to refresh
// so the date, week reset and night dimming stay current.
setInterval(() => {
  if (deactivateAdults(db, clock.now()) > 0) broadcast('refresh', {});
  broadcast('tick', { dim: kioskSettings(db, clock.now()).dim });
}, 60_000);
// Pull registrations from the Google Sheet every 15 minutes (first run shortly after start).
async function autoSync() {
  const last = await syncNow(db, clock.now());
  if (last.skipped) return;
  if (!last.ok) console.log(`Sync failed: ${last.error}`);
  else if (last.result.added + last.result.updated + last.result.removed + last.result.reactivated > 0) broadcast('refresh', {});
}
setTimeout(autoSync, 20_000);
setInterval(autoSync, SYNC_EVERY_MS);
// Keep event streams alive.
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 25_000);

deactivateAdults(db, clock.now());
server.listen(PORT, () => {
  console.log(`Fajr Leaderboard ${DEMO ? '(DEMO mode, test clock on)' : ''} running`);
  console.log(`  Version ${BUILD.version}${BUILD.commit ? ` (${BUILD.commit})` : ''}`);
  console.log(`  Kiosk:  http://localhost:${PORT}/kiosk/`);
  console.log(`  Board:  http://localhost:${PORT}/board/  (view-only, landscape)`);
  console.log(`  Admin:  http://localhost:${PORT}/admin/`);
  if (DEMO) console.log(`  Test panel: http://localhost:${PORT}/dev`);
  console.log(`  Database: ${DB_PATH}`);
});
