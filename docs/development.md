# Development

Fajr Leaderboard is deliberately small: plain Node.js (22.13 or newer) with its built-in SQLite
(`node:sqlite`), plain HTML/CSS/JavaScript pages, and **no npm packages**. There is nothing to
install beyond Node.js, and it runs the same on Windows, Mac and Linux.

## Run it

```bash
npm run demo     # fresh demo database with made-up kids, test clock and the /dev panel, port 8080
npm start        # real mode: data/fajr.db, port 8080 (PORT=… to change)
npm test         # all tests (node --test)
```

The demo always opens on a Thursday just after Fajr starts, so the boards are full and streaks are
alive. The **test panel** at http://localhost:8080/dev simulates scans (including unknown cards),
moves the clock and resets the demo. In demo mode, the kiosk page also works from other devices.

`data/` (databases, banner, backups) is never committed.

## How the code is organised

```
src/
  server.js         HTTP server: static pages, kiosk/board APIs, live updates (Server-Sent Events),
                    auto-sync timer, demo endpoints
  service.js        scanning, the weekly leaderboard, kid records
  rules.js          pure rules: prayer windows, age groups, ranking, Fajr streak
  time.js           local-time date helpers ('YYYY-MM-DD' strings, 'HH:MM' times)
  clock.js          the system clock, with an offset for the demo's test clock
  db.js             SQLite schema, default prayers and settings
  admin.js          admin logic: PIN, display settings, kids list, history, CSV export
  admin-routes.js   admin HTTP API (sessions, rate limits, backup/restore)
  sync.js           pulls the kids list from the Google Sheet (or a CSV) and applies it
public/
  kiosk/            the portrait kiosk screen (1080×1920 canvas, scaled to fit)
  board/            the landscape view-only board (reuses the kiosk code with data-view="board")
  admin/            admin pages
  dev/              demo test panel
google/
  Code.gs, Qr.gs    Google Apps Script: form setup, IDs, QR emails, read-only sync link
deploy/
  fajr-update       installs/updates a release from GitHub on the kiosk PC
  install.sh        sets up Ubuntu: Node.js, services, kiosk browser, night maintenance, firewall
  *.service, *.timer  systemd units
  setup-tailscale.sh  optional remote access
scripts/
  seed-demo.js      builds the demo database
  reset-pin.js      removes a forgotten admin PIN
test/               node:test tests, including the Apps Script files run against small fakes
```

**Security model, in short:** the kiosk feed and scan API answer only to the PC itself (localhost);
extra screens get a separate feed without kid IDs; the admin API needs a PIN session, and the first
PIN can only be created from the PC. The Google side exposes only a read-only list behind a secret
key. The PC holds no email credentials. Please keep it that way.

## Tests

`npm test` runs everything in about a second. GitHub runs the tests on Windows, macOS and Linux for
every push and pull request. One QR test decodes the generated images with OpenCV if Python's `cv2`
is installed, and skips otherwise.

Please add or update tests with every change in `src/` or `google/`.

## Making a release

Releases are what kiosk PCs install, so only release what is tested.

1. Make sure `npm test` passes and the change is in `master`.
2. Raise `version` in `package.json` ([semantic versioning](https://semver.org): fixes → patch,
   features → minor, anything needing care when updating → major).
3. Move the notes under **Unreleased** in [CHANGELOG.md](../CHANGELOG.md) into a new section
   `## [x.y.z] – YYYY-MM-DD`. Say if `google/*.gs` changed (masjids must paste the new script).
4. Commit as `Release x.y.z`, tag it and push both:

   ```bash
   git tag -a vx.y.z -m "Release x.y.z"
   git push origin master vx.y.z
   ```

5. On GitHub, publish a release for the tag: **Releases → Draft a new release**, choose the tag,
   paste the changelog notes, **Publish release**. **`fajr-update` only sees published releases**,
   so this step is what makes it available to kiosk PCs.
6. Update kiosk PCs with `sudo fajr-update`.

`fajr-update` checks that the release's `package.json` version matches the tag, so steps 2 and 4
must agree.
