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
- The first admin PIN can only be created on the PC itself, or through an SSH tunnel: `ssh -N -L 8081:localhost:80 fajr-wyse`, then open `http://localhost:8081/admin/`.

## Fresh install

1. Install Ubuntu 24.04 desktop. Set the computer name (e.g. `Fajr-board`) and the time zone.
2. On the PC: `sudo apt install -y openssh-server`, then from the Mac (in the Mac's own Terminal app): `ssh-copy-id -i ~/.ssh/fajr_wyse.pub user@<PC address>`.
3. Install Node.js 24 on the PC (official Linux x64 build from nodejs.org into `/opt`, link `/usr/local/bin/node`).
4. From the Mac, in this folder: `bash deploy/update-from-mac.sh` (asks for the PC password).
5. Restart the PC. Create the admin PIN (see Addresses).

## Updating the app

Commit the change, then from the Mac: `bash deploy/update-from-mac.sh`. It asks for the PC's password once. Data, PIN and settings stay as they are.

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
