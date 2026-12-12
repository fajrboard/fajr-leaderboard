// Builds a fresh demo database (data/demo/demo.db) with sample kids and five
// weeks of made-up scans, so the kiosk has something to show.
// Never touches the real database (data/fajr.db).
//
// The demo always opens at the same moment of the week: Thursday, just after
// Fajr opens. The week is then nearly full, every streak is still alive, and a
// few kids have already scanned this morning (so ▲ and NEW show). The server
// reads that moment from data/demo/demo-now.txt and starts its test clock there.
import { rmSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb, getPrayers } from '../src/db.js';
import { upsertKid } from '../src/service.js';
import { setPin } from '../src/admin.js';
import { windowsForDate } from '../src/rules.js';
import { ymd, addDays, dayOfWeek, weekStart } from '../src/time.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DEMO_DIR = join(ROOT, 'data', 'demo');
const path = join(DEMO_DIR, 'demo.db');
for (const f of [path, `${path}-wal`, `${path}-shm`]) rmSync(f, { force: true });

const db = openDb(path);
const prayers = getPrayers(db);

// Demo day: the most recent Thursday (today if it is Thursday).
const THURSDAY = 4;
const realToday = ymd(new Date());
const demoDay = addDays(realToday, -((dayOfWeek(realToday) - THURSDAY + 7) % 7));
const fajrToday = windowsForDate(prayers, demoDay).find((w) => w.key === 'fajr');
const demoNow = new Date(fajrToday.start.getTime() + 7 * 60000); // 7 min into Fajr
const weekStartDay = weekStart(demoDay);
const HISTORY_DAYS = 40;
const yearsAgo = (y, extraDays) => addDays(`${Number(demoDay.slice(0, 4)) - y}-${demoDay.slice(5)}`, -extraDays);

// [first, last, age, chance of coming to Fajr, chance for other prayers, plan]
// plan.streak     Fajr every day for this many days up to yesterday (the day before is missed)
// plan.away       no scans at all this week before this morning
// plan.earlyBird  already scanned at Fajr this morning (shows ▲, or NEW if away)
const KIDS = [
  ['Yusuf', 'Ahmed', 9, 0.95, 0.5, { streak: 14 }],
  ['Maryam', 'Saleh', 10, 0.9, 0.55, { streak: 10 }],
  ['Adam', 'Rahman', 8, 0.6, 0.6, {}],
  ['Hana', 'Karim', 11, 0.85, 0.4, { streak: 5, earlyBird: true }],
  ['Ibrahim', 'Musa', 7, 0.5, 0.5, {}],
  ['Zainab', 'Tariq', 10, 0.4, 0.55, { streak: 2 }], // her next Fajr scan lights her first flame
  ['Ali', 'Hassan', 9, 1.0, 0.3, { streak: 33 }],
  ['Noor', 'Farouk', 6, 0.3, 0.45, { away: true }],
  ['Bilal', 'Qureshi', 11, 0.35, 0.35, { earlyBird: true }],
  ['Sara', 'Mahmoud', 8, 0.2, 0.3, { away: true, earlyBird: true }],
  ['Idris', 'Bakr', 10, 0.25, 0.2, { away: true }],
  ['Layla', 'Nasser', 9, 0, 0, {}], // never scanned: scan her for a live NEW
  ['Omar', 'Hadi', 16, 1.0, 0.6, { streak: 30 }],
  ['Fatima', 'Zaki', 14, 0.95, 0.55, { streak: 18 }],
  ['Hamza', 'Daud', 15, 0.8, 0.6, { streak: 7 }],
  ['Aisha', 'Rashid', 13, 0.7, 0.5, { streak: 3, earlyBird: true }],
  ['Khalid', 'Jaber', 17, 0.5, 0.65, {}],
  ['Amina', 'Waleed', 12, 0.6, 0.4, {}],
  ['Zayd', 'Lutfi', 15, 0.4, 0.5, { earlyBird: true }],
  ['Huda', 'Polat', 13, 0.75, 0.35, { streak: 4 }],
  ['Musa', 'Celik', 16, 0.3, 0.45, {}],
  ['Ruqayya', 'Emin', 12, 0.2, 0.35, {}],
  ['Tariq', 'Ghani', 14, 0.15, 0.25, {}],
  ['Salma', 'Vahid', 17, 0.25, 0.15, {}],
];

// Repeatable "random" numbers so the demo looks the same each time.
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const ins = db.prepare('INSERT OR IGNORE INTO scans (kid_id, prayer_key, prayer_date, scanned_at, points) VALUES (?, ?, ?, ?, ?)');
const yesterday = addDays(demoDay, -1);

KIDS.forEach(([first, last, age, fajrChance, otherChance, plan], i) => {
  const id = `FL-${String(i + 1).padStart(4, '0')}`;
  upsertKid(db, { id, first_name: first, last_name: last, dob: yearsAgo(age, 30 + i * 7), gender: i % 2 ? 'F' : 'M' },
    new Date(demoNow.getTime() - HISTORY_DAYS * 864e5));

  for (let back = HISTORY_DAYS; back >= 0; back--) {
    const d = addDays(demoDay, -back);
    for (const w of windowsForDate(prayers, d)) {
      if (w.end > demoNow) continue; // only prayers that are already over
      if (plan.away && d >= weekStartDay) continue;
      let came;
      if (w.key === 'fajr') {
        const daysBeforeToday = back; // 1 = yesterday
        if (plan.streak !== undefined && daysBeforeToday <= plan.streak) came = true;
        else if (plan.streak !== undefined && daysBeforeToday === plan.streak + 1) came = false;
        else if (plan.streak === undefined && d === yesterday) came = false; // keeps unplanned streaks short
        else came = rand() < fajrChance;
      } else {
        came = rand() < otherChance;
      }
      if (came) ins.run(id, w.key, d, new Date(w.start.getTime() + (w.end - w.start) / 2).toISOString(), w.points);
    }
  }
  if (plan.earlyBird) {
    ins.run(id, 'fajr', demoDay, new Date(fajrToday.start.getTime() + (2 + i % 4) * 60000).toISOString(), fajrToday.points);
  }
});

setPin(db, '1234');
for (const e of ['png', 'jpg', 'webp']) rmSync(join(DEMO_DIR, `banner.${e}`), { force: true });
writeFileSync(join(DEMO_DIR, 'demo-now.txt'), `${demoNow.toISOString()}\n`);

console.log(`Demo database ready (admin PIN 1234): ${KIDS.length} kids, codes FL-0001 to FL-${String(KIDS.length).padStart(4, '0')}`);
console.log(`Demo clock starts at ${demoNow.toString()}`);
