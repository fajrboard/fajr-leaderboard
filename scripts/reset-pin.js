// Removes the admin PIN, for when it is forgotten. Kids, points and settings are kept.
// Afterwards, create a new PIN on the kiosk PC itself (see docs/install-kiosk.md, step 3).
//
// On the kiosk PC:   sudo -u fajr node /opt/fajr-leaderboard/scripts/reset-pin.js
// Other database:    FL_DB=path/to/fajr.db node scripts/reset-pin.js
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const path = process.env.FL_DB || '/var/lib/fajr/fajr.db';
if (!existsSync(path)) {
  console.error(`No database at ${path}. Set FL_DB=path/to/fajr.db`);
  process.exit(1);
}
const db = new DatabaseSync(path);
const { changes } = db.prepare("DELETE FROM settings WHERE key = 'admin_pin'").run();
db.close();
console.log(changes
  ? 'The admin PIN was removed. Create a new one on the kiosk PC: open http://localhost/admin/ there.'
  : 'No admin PIN was set. Create one on the kiosk PC: open http://localhost/admin/ there.');
