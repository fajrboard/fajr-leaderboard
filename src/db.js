import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS kids (
  id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  dob TEXT NOT NULL,
  gender TEXT,
  parent_name TEXT,
  parent_email TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  inactive_reason TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prayers (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  sort INTEGER NOT NULL,
  time TEXT,
  before_min INTEGER,
  after_min INTEGER,
  start_time TEXT,
  end_time TEXT,
  points INTEGER NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS prayer_toggles (
  id INTEGER PRIMARY KEY,
  prayer_key TEXT NOT NULL,
  enabled INTEGER NOT NULL,
  changed_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY,
  kid_id TEXT NOT NULL,
  prayer_key TEXT NOT NULL,
  prayer_date TEXT NOT NULL,
  scanned_at TEXT NOT NULL,
  points INTEGER NOT NULL,
  UNIQUE (kid_id, prayer_key, prayer_date)
);
CREATE INDEX IF NOT EXISTS scans_by_date ON scans (prayer_date);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

// Placeholder times until the admin enters the real ones.
export const DEFAULT_PRAYERS = [
  { key: 'fajr', label: 'Fajr', sort: 1, time: '06:00', before_min: 15, after_min: 15, points: 20 },
  { key: 'dhuhr', label: 'Dhuhr', sort: 2, time: '12:15', before_min: 15, after_min: 15, points: 10 },
  { key: 'asr', label: 'Asr', sort: 3, time: '14:30', before_min: 15, after_min: 15, points: 10 },
  { key: 'maghrib', label: 'Maghrib', sort: 4, time: '16:45', before_min: 15, after_min: 15, points: 10 },
  { key: 'isha', label: 'Isha', sort: 5, time: '18:30', before_min: 15, after_min: 15, points: 10 },
  { key: 'jumuah', label: "Jumu'ah", sort: 6, start_time: '11:45', end_time: '14:15', points: 10 },
];

export const DEFAULT_SETTINGS = {
  dim_enabled: '1',
  dim_start: '22:30',
  dim_end: '04:30',
  popup_seconds: '4',
  glow_seconds: '5',
  minutes_per_prayer: '15',
  banner_title: 'Al-Falah Mosque',
  banner_subtitle: 'The Stars of Fajr - نجوم الفجر',
  banner_image: '',
  rotation: 'none',
};

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);

  const insPrayer = db.prepare(`INSERT OR IGNORE INTO prayers
    (key, label, sort, time, before_min, after_min, start_time, end_time, points, enabled)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`);
  for (const p of DEFAULT_PRAYERS) {
    insPrayer.run(p.key, p.label, p.sort, p.time ?? null, p.before_min ?? null, p.after_min ?? null,
      p.start_time ?? null, p.end_time ?? null, p.points);
  }
  const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insSetting.run(k, v);
  return db;
}

export function getSettings(db) {
  const out = {};
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, String(value));
}

export function getPrayers(db) {
  return db.prepare('SELECT * FROM prayers ORDER BY sort').all().map((r) => ({ ...r, enabled: !!r.enabled }));
}

export function getToggles(db, prayerKey) {
  return db.prepare('SELECT enabled, changed_at FROM prayer_toggles WHERE prayer_key = ? ORDER BY changed_at')
    .all(prayerKey).map((r) => ({ enabled: !!r.enabled, at: new Date(r.changed_at) }));
}
