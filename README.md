# Fajr Leaderboard

[![Tests](https://github.com/fajrboard/fajr-leaderboard/actions/workflows/test.yml/badge.svg)](https://github.com/fajrboard/fajr-leaderboard/actions/workflows/test.yml)

A free, self-hosted leaderboard that encourages kids to pray in the masjid.

Kids hold up their QR card to a scanner when they arrive for a prayer. They get points, a weekly
leaderboard updates on a screen in the masjid, and a flame shows how many Fajr prayers in a row they
have attended. Parents register their kids through a Google Form and receive the QR card by email.

<p align="center">
  <img src="docs/images/kiosk-portrait.png" alt="The kiosk screen: two leaderboards, by age group, with points, streak flames and weekly stats" width="300">
  &nbsp;
  <img src="docs/images/board-landscape.png" alt="The optional landscape board for a second screen" width="520">
</p>

*Screenshots from the built-in demo (made-up kids).*

## What you get

- **Kiosk screen** (portrait): two leaderboards by age group (up to 11, and 12–17), top 10 each,
  medals, ▲ arrows for kids moving up, and a celebration pop-up after every scan.
- **Points**: Fajr 20, other prayers 10, Jumu'ah 10. Each prayer has a scan window around its time,
  so a card only counts during the prayer. Weekly points reset every Saturday.
- **Fajr streak**: Fajr prayers in a row, shown as a flame that changes colour at 3, 7, 14 and 30 days.
- **Registration by parents**: a Google Form and Sheet, set up by one script. Each child gets an ID
  and a QR code by email. The QR code holds only the ID, no personal data.
- **Admin pages** (PIN, from any phone or laptop on the masjid wifi): prayer times, banner, night
  dimming, the kids list and sync, past weeks, Excel exports, backup and restore.
- **Extra screens**: a view-only landscape board for TVs elsewhere in the masjid.
- **Works offline**: everything runs on one small PC in the masjid. If the internet drops, scanning
  and the leaderboard keep working; new registrations arrive when it is back.
- **No monthly costs**: no cloud server, no subscriptions. Google's free account is enough.

## How it fits together

```
 Parents ──► Google Form ──► Google Sheet + script ──► email with the QR card
                                   │
                                   │  every 15 min, read-only (secret key)
                                   ▼
 Kid's QR card ──► USB scanner ──► Kiosk PC (Ubuntu) ──► leaderboard screen
                                   │
                                   └──► admin pages, extra screens (masjid wifi)
```

## Try the demo (Windows, Mac or Linux)

You need [Node.js](https://nodejs.org) version 22.13 or newer (the LTS download is fine) and the
project files (green **Code** button → **Download ZIP**, then unzip, or `git clone`).

Open a terminal in the project folder (on Windows: PowerShell or Command Prompt) and run:

```bash
npm run demo
```

Then open in your browser:

| Page | Address |
| --- | --- |
| Kiosk screen | http://localhost:8080/kiosk/ |
| Landscape board | http://localhost:8080/board/ |
| Admin pages (PIN **1234**) | http://localhost:8080/admin/ |
| Test panel (simulate scans, move the clock) | http://localhost:8080/dev |

The demo has 24 made-up kids and five weeks of history. A USB QR scanner plugged into your computer
works too. Nothing is installed; stop it with Ctrl+C. Running it again starts a fresh demo.

## Set it up at your masjid

About half a day, once. Follow the guides in order:

1. **[Hardware](docs/hardware.md)**: what to buy (a small used PC, a 24" screen, a QR scanner).
2. **[Registration](docs/registration.md)**: the Google Form, Sheet and emails (~15 minutes).
3. **[Install the kiosk PC](docs/install-kiosk.md)**: Ubuntu, then one command.
4. **[Admin guide](docs/admin-guide.md)**: prayer times, the banner, connecting the sheet, everyday use.

Then, as needed:

- **[Updating](docs/updating.md)**: `sudo fajr-update` installs the newest release.
- **[Remote access](docs/remote-access.md)** (optional): update and check the PC from home.
- **[How scoring works](docs/how-it-works.md)**: windows, points, streaks, age groups.
- **[Kids' privacy](docs/privacy.md)**: what is stored, where, and what to tell parents.
- **[Troubleshooting](docs/troubleshooting.md)**: blank screen, scanner, sync, finding the PC.

All the setup is done from a web browser and the kiosk PC itself, so it doesn't matter whether you
use Windows, a Mac or Linux.

## For developers

See **[Development](docs/development.md)** for how the code is organised, running the tests and
making a release. Contributions are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). The original
design notes are in [docs/design.md](docs/design.md), and changes per version in
[CHANGELOG.md](CHANGELOG.md).

Built with Node.js and its built-in SQLite, no other packages. The registration side is Google
Apps Script.

## License

[MIT](LICENSE): free to use, change and share, including for other masjids and organisations.
