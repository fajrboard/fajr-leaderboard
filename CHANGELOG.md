# Changelog

What changed in each release of Fajr Leaderboard, in plain words.
Every commit is in the git history; each release links to the commits it covers.

**Version numbers** are MAJOR.MINOR.PATCH:
- **PATCH** (1.0.1): fixes only.
- **MINOR** (1.1.0): new features.
- **MAJOR** (2.0.0): big changes that need extra care when updating, e.g. a new database layout or sheet format.
- **0.x** means before the first live use at a masjid; **1.0.0** marks that.

The admin page footer shows the version a kiosk PC is running. The PC also keeps a
history of every update in `/var/lib/fajr/versions.log`.

How to make a release: see [docs/development.md](docs/development.md#making-a-release).
How to install one on a kiosk PC: see [docs/updating.md](docs/updating.md).

## [Unreleased]

## [0.10.0] – 2026-12-30

First public release, at [github.com/fajrboard/fajr-leaderboard](https://github.com/fajrboard/fajr-leaderboard),
under the MIT license.

### Added
- **Updates from GitHub:** `sudo fajr-update` on the kiosk PC installs the latest release by itself,
  from any computer or none (`--check`, a version number to go back, `--file` for offline installs).
  The first install is the same command. Node.js is now installed automatically.
- **Settings in the registration sheet:** masjid name, program name, sender name and reply-to are set
  from the sheet's **Fajr Leaderboard → Settings** menu, and survive pasting a newer script.
- **Forgotten PIN:** `scripts/reset-pin.js` removes the PIN without touching any data.
- **Documentation** for any masjid: README, hardware, registration, installing, admin guide,
  updating, remote access, scoring, privacy, troubleshooting and development guides.
- Automatic tests on Windows, macOS and Linux for every change, including a check that the
  emailed QR codes scan back to the right ID.
- MIT license, contributing guide, security policy and issue templates.

### Changed
- The project is called **Fajr Leaderboard** everywhere (menu, admin pages, emails' attachment name).
- New installs start with a neutral banner ("Our Masjid" / "Fajr Leaderboard"). Existing kiosks keep
  their banner.
- Remote access setup (`deploy/setup-tailscale.sh`) runs on the kiosk PC itself.

### Removed
- `deploy/update-from-mac.sh` and `deploy/setup-tailscale-from-mac.sh`, replaced by the above.

**Google script changed:** paste the new `google/Code.gs` and `google/Qr.gs`, deploy a new version,
then fill in **Fajr Leaderboard → Settings** (the names used to be written in the code).

**Kiosk PCs on 0.9.x:** move to the self-updater once, as described in
[docs/updating.md](docs/updating.md). After that, `sudo fajr-update` is all it takes.

Commits: [v0.9.1…v0.10.0](https://github.com/fajrboard/fajr-leaderboard/compare/v0.9.1...v0.10.0)

## [0.9.1] – 2026-12-19

### Fixed
- The update script quit without a word on a kiosk PC that had no version record yet
  (the first update after 0.9.0). It now carries on, and if any step fails it says so.

Commits: [v0.9.0…v0.9.1](https://github.com/fajrboard/fajr-leaderboard/compare/v0.9.0...v0.9.1)

## [0.9.0] – 2026-12-19

First tracked version: everything built so far, ready for testing at the masjid.

### What the app does
- **Kiosk screen** (portrait, 24"): weekly leaderboards for ages 11 & under and 12–17,
  scan popups with points, rank and streak, glowing row, stats, banner, night dimming.
- **Scanning**: QR cards read by a USB scanner. Points per prayer window (Fajr 20, others 10),
  one scan per prayer, streak flames from 3 days (colours at 7, 14 and 30), ▲ and NEW markers.
- **View-only landscape board** (`/board/`) for extra screens on the masjid wifi: live, read-only,
  never accepts scans and never sees card IDs.
- **Admin pages** (PIN): prayer times, display settings and banner, kids list, past weeks,
  backups and restore, CSV downloads for Excel, PIN change.
- **Registration**: Google Form → Google Sheet → Apps Script emails each family a QR card.
  The kiosk PC syncs the kids list from the sheet every 15 minutes (or from a CSV file).
  The Kids page shows the last sync with its full date and refreshes every minute.
- **Kiosk PC** (Dell Wyse 5070, Ubuntu 24.04): one-command install, auto-login, full-screen kiosk,
  no update or crash pop-ups, updates only at night, restart at 02:00, firewall for the local network.
- **Remote updates** over Tailscale (`fajr-alfalah`) from the Mac.
- **Demo** on the Mac (`npm run demo`): sample kids, streaks and ranks, test clock, Reset demo button.

### History before versioning
- 2026-12-06: core rules, portrait kiosk, demo test panel; admin pages and screen rotation.
- 2026-12-07: Google Form registration script.
- 2026-12-08: kiosk PC setup for Ubuntu; registration sync from the sheet.
- 2026-12-10: sync fixes (clean links, visible errors).
- 2026-12-11: remote updates over Tailscale; night-time maintenance; demo always opens on Thursday Fajr.
- 2026-12-16: no update or crash pop-ups on the kiosk; Reset demo button.
- 2026-12-19: landscape view-only board; full sync date on the Kids page; version shown on the admin page.

Commits: [all up to v0.9.0](https://github.com/fajrboard/fajr-leaderboard/commits/v0.9.0)
