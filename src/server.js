// Fajr Leaderboard local server.
//   node src/server.js          real mode: data/fajr.db
//   node src/server.js --demo   demo mode: data/demo.db + test clock + /dev panel
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, getPrayers } from './db.js';
import * as clock from './clock.js';
import { recordScan, leaderboard, kioskSettings, deactivateAdults } from './service.js';
import { windowsForDate } from './rules.js';
import { ymd, addDays } from './time.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEMO = process.argv.includes('--demo');
const PORT = Number(process.env.PORT) || 8080;
const DB_PATH = process.env.FL_DB || join(ROOT, 'data', DEMO ? 'demo.db' : 'fajr.db');

const db = openDb(DB_PATH);

// ---------- live updates (Server-Sent Events) ----------
const clients = new Set();
function broadcast(event, data) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

// The kiosk only needs the visible boards and stats, not every kid's ID.
function publicBoard(board) {
  return { week: board.week, boards: board.boards, stats: board.stats };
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

async function readJson(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 1e5) throw new Error('too large'); }
  return raw ? JSON.parse(raw) : {};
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

    if (path === '/api/kiosk' && req.method === 'GET') {
      if (!kioskAllowed) return send(res, 403, { error: 'kiosk only' });
      return send(res, 200, kioskState());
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
    send(res, 500, { error: 'server error' });
  }
});

// Once a minute: deactivate kids who turned 18, and nudge the kiosk to refresh
// so the date, week reset and night dimming stay current.
setInterval(() => {
  if (deactivateAdults(db, clock.now()) > 0) broadcast('refresh', {});
  broadcast('tick', { dim: kioskSettings(db, clock.now()).dim });
}, 60_000);
// Keep event streams alive.
setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 25_000);

deactivateAdults(db, clock.now());
server.listen(PORT, () => {
  console.log(`Fajr Leaderboard ${DEMO ? '(DEMO mode, test clock on)' : ''} running`);
  console.log(`  Kiosk:  http://localhost:${PORT}/kiosk/`);
  if (DEMO) console.log(`  Test panel: http://localhost:${PORT}/dev`);
  console.log(`  Database: ${DB_PATH}`);
});
