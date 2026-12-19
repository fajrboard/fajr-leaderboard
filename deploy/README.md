# Kiosk PC setup (Ubuntu 24.04)

Tested on a **Dell Wyse 5070** (Celeron J4105, 4 GB RAM, 32 GB), Ubuntu 24.04 desktop.

## What gets installed

| Part | Where | Notes |
| --- | --- | --- |
| Node.js 24 | `/opt/node`, `/usr/local/bin/node` | Official build from nodejs.org, checksum verified |
| App | `/opt/fajr-leaderboard` | Read-only; replaced on every update |
| **Data** | `/var/lib/fajr` | Database, banner, automatic backups. **Never touched by updates.** |
| Server | `fajr-leaderboard` system service, port 80 | Runs as user `fajr`, starts at boot, restarts if it stops |
| Kiosk | `fajr-kiosk` user service | Chromium full screen on `http://localhost/kiosk/`, restarts if closed |
| Desktop | GNOME | Auto-login, no sleep, no screen lock, no pop-up notifications |
| Firewall | `ufw` | Only local networks can reach port 80 (app), 22 (SSH), 5353/udp (`.local` name) |

Firefox's kiosk mode left a black screen on the Wyse, so the kiosk uses **Chromium**.

## Addresses

- Kiosk screen: on the PC itself.
- Admin: `http://fajr-board.local/admin/` from any phone or laptop on the same wifi (or `http://<PC address>/admin/`).
- Extra screen (view-only, landscape): open `http://fajr-board.local/board/` (or `http://<PC address>/board/`) full-screen on any TV browser or small PC on the same wifi. It shows the boards and scan celebrations live but never accepts scans, and never sees the kids' card IDs. Up to 20 screens.
- Version: shown at the bottom of the admin page. Release notes are in `CHANGELOG.md`; the PC keeps a history of every update in `/var/lib/fajr/versions.log`.
- The first admin PIN can only be created on the PC itself, or through an SSH tunnel: `ssh -N -L 8081:localhost:80 fajr-wyse`, then open `http://localhost:8081/admin/`.

## Fresh install

1. Install Ubuntu 24.04 desktop. Set the computer name (e.g. `Fajr-board`) and the time zone.
2. On the PC: `sudo apt install -y openssh-server`, then from the Mac (in the Mac's own Terminal app): `ssh-copy-id -i ~/.ssh/fajr_wyse.pub user@<PC address>`.
3. Install Node.js 24 on the PC (official Linux x64 build from nodejs.org into `/opt`, link `/usr/local/bin/node`).
4. From the Mac, in this folder: `bash deploy/update-from-mac.sh` (asks for the PC password).
5. Restart the PC. Create the admin PIN (see Addresses).

## Updating the app

Commit the change, then from the Mac: `bash deploy/update-from-mac.sh`. It asks for the PC's password once. Data, PIN and settings stay as they are.

From anywhere (over Tailscale): `bash deploy/update-from-mac.sh fajr-alfalah`. The Mac's Tailscale app must be connected (account fajrboard@gmail.com).

### Remote access (Tailscale)

- The PC joins the private Tailscale network once: `bash deploy/setup-tailscale-from-mac.sh` (asks for the PC password, prints a login link).
- In the Tailscale admin console, **Disable key expiry** for the PC, or it drops off after about 6 months.
- The Mac's `~/.ssh/config` has a `fajr-alfalah` entry (Tailscale name, same key as `fajr-wyse`).
- A future mosque: run the setup script with its own name, e.g. `bash deploy/setup-tailscale-from-mac.sh fajr-wyse fajr-noor`.
- Nothing is opened on the masjid router. If Tailscale is blocked there, update on site with `fajr-wyse` as before.

## Night-time maintenance (set up by install.sh)

- 00:30–01:45: Ubuntu updates and Chromium (snap) updates. Never near Fajr.
- 02:00: the PC restarts (screen dark about a minute) so the kiosk browser starts fresh every day. If the PC was off at 02:00, the restart is skipped.
- System logs are capped at 200 MB; only one older copy of each snap is kept.
- Check: `systemctl list-timers | grep -E 'fajr|apt'`
- No pop-ups: the Software Updater, the "new Ubuntu version" offer, crash reports, App Center and Firmware Updater are removed. Security updates still install automatically (unattended-upgrades).

## Once, at the PC: power-on after a power cut

The Wyse should switch itself back on when power returns:
restart → press **F2** at the Dell logo → **Power Management → AC Recovery → Power On** → Apply → Exit.

## Useful commands (on the PC)

```bash
systemctl status fajr-leaderboard                 # server
journalctl -u fajr-leaderboard -n 50              # server log
systemctl --user restart fajr-kiosk               # reload the kiosk screen
sudo ls /var/lib/fajr/backups                     # automatic backups
```
