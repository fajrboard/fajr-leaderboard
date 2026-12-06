// Builds a fresh demo database (data/demo.db) with sample kids and three
// weeks of made-up scans, so the kiosk has something to show.
// Never touches the real database (data/fajr.db).
import { rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, getPrayers } from '../src/db.js';
import { upsertKid } from '../src/service.js';
import { setPin } from '../src/admin.js';
import { windowsForDate } from '../src/rules.js';
import { ymd, addDays } from '../src/time.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEMO_DIR = join(ROOT, 'data', 'demo');
const path = join(DEMO_DIR, 'demo.db');
for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });

const db = openDb(path);
const now = new Date();
const today = ymd(now);
const yearsAgo = (y, extraDays) => addDays(`${now.getFullYear() - y}-${today.slice(5)}`, -extraDays);

// [first, last, age, chance of coming to Fajr, chance for other prayers]
const KIDS = [
  ['Yusuf', 'Ahmed', 9, 0.95, 0.5], ['Maryam', 'Saleh', 10, 0.9, 0.55], ['Adam', 'Rahman', 8, 0.6, 0.6],
  ['Hana', 'Karim', 11, 0.85, 0.4], ['Ibrahim', 'Musa', 7, 0.5, 0.5], ['Zainab', 'Tariq', 10, 0.4, 0.55],
  ['Ali', 'Hassan', 9, 1.0, 0.3], ['Noor', 'Farouk', 6, 0.3, 0.45], ['Bilal', 'Qureshi', 11, 0.35, 0.35],
  ['Sara', 'Mahmoud', 8, 0.2, 0.3], ['Idris', 'Bakr', 10, 0.25, 0.2], ['Layla', 'Nasser', 9, 0, 0],
  ['Omar', 'Hadi', 16, 1.0, 0.6], ['Fatima', 'Zaki', 14, 0.95, 0.55], ['Hamza', 'Daud', 15, 0.8, 0.6],
  ['Aisha', 'Rashid', 13, 0.7, 0.5], ['Khalid', 'Jaber', 17, 0.5, 0.65], ['Amina', 'Waleed', 12, 0.6, 0.4],
  ['Zayd', 'Lutfi', 15, 0.4, 0.5], ['Huda', 'Polat', 13, 0.75, 0.35], ['Musa', 'Celik', 16, 0.3, 0.45],
  ['Ruqayya', 'Emin', 12, 0.2, 0.35], ['Tariq', 'Ghani', 14, 0.15, 0.25], ['Salma', 'Vahid', 17, 0.25, 0.15],
];

// Repeatable "random" numbers so the demo looks the same each time.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const prayers = getPrayers(db);
const ins = db.prepare('INSERT OR IGNORE INTO scans (kid_id, prayer_key, prayer_date, scanned_at, points) VALUES (?, ?, ?, ?, ?)');

KIDS.forEach(([first, last, age, fajrChance, otherChance], i) => {
  const id = `FL-${String(i + 1).padStart(4, '0')}`;
  upsertKid(db, { id, first_name: first, last_name: last, dob: yearsAgo(age, 30 + i * 7), gender: i % 2 ? 'F' : 'M' }, new Date(now.getTime() - 30 * 864e5));
  for (let back = 21; back >= 0; back--) {
    const d = addDays(today, -back);
    for (const w of windowsForDate(prayers, d)) {
      if (w.end > now) continue; // only prayers that are already over
      const chance = w.key === 'fajr' ? fajrChance : otherChance;
      if (rand() < chance) {
        const at = new Date(w.start.getTime() + (w.end - w.start) / 2);
        ins.run(id, w.key, d, at.toISOString(), w.points);
      }
    }
  }
});

setPin(db, '1234');
for (const e of ['png', 'jpg', 'webp']) rmSync(join(DEMO_DIR, `banner.${e}`), { force: true });

console.log(`Demo database ready (admin PIN 1234): ${KIDS.length} kids, codes FL-0001 to FL-${String(KIDS.length).padStart(4, '0')}`);
