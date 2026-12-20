# Install the kiosk PC

About an hour, once. Everything is done **on the kiosk PC itself**, with a keyboard, mouse and the
screen plugged in. Your own computer can be Windows, a Mac or Linux; you only need it later for
optional remote access.

## 1. Install Ubuntu

1. Download **Ubuntu 24.04 LTS Desktop** from [ubuntu.com/download/desktop](https://ubuntu.com/download/desktop).
2. Put it on a USB stick (8 GB or more):
   - **Windows:** [Rufus](https://rufus.ie) or [balenaEtcher](https://etcher.balena.io).
   - **Mac or Linux:** [balenaEtcher](https://etcher.balena.io).
3. Start the kiosk PC from the USB stick (usually by pressing **F12**, **F10** or **Esc** at power-on
   for the boot menu) and choose **Install Ubuntu**. Erase the disk when asked; nothing else needs
   to run on this PC.
4. During installation:
   - **Your name / username:** this account will sign in automatically and show the kiosk. Any name
     works, e.g. `kiosk`. Choose a password and **keep it** (in the masjid's password manager or with
     the person responsible); you need it for updates.
   - **Computer name:** e.g. `fajr-board`. Phones and laptops can then find the PC as
     `fajr-board.local`.
   - **Time zone:** the masjid's. Prayer windows depend on it.
5. Connect to the masjid wifi (top-right corner of the screen) and let Ubuntu finish any updates it
   offers on the first start.

## 2. Install Fajr Leaderboard

Open **Terminal** on the kiosk PC (press the ⊞/Super key, type `terminal`, press Enter) and run
these two commands:

```bash
wget https://raw.githubusercontent.com/fajrboard/fajr-leaderboard/master/deploy/fajr-update
sudo bash fajr-update
```

Type the account's password when asked (nothing shows while you type). The installer:

- downloads the **latest release** from GitHub and checks it before installing;
- installs **Node.js** (from nodejs.org, checksum verified) if it isn't there;
- installs the app in `/opt/fajr-leaderboard` and keeps its data in `/var/lib/fajr`;
- starts the server, and sets up **Chromium** to open the kiosk screen full screen at every start;
- turns on automatic sign-in for this account, and turns off sleep, the screen lock and pop-up windows;
- schedules updates of Ubuntu at night (00:30–01:45) and a daily restart at 02:00, away from Fajr;
- turns on the firewall so only the local network can reach the PC;
- installs the `fajr-update` command for later updates.

It ends with `Done. Server: active`. It's safe to run again.

## 3. Create the admin PIN

For safety, the first PIN can only be created **on the kiosk PC itself**. Before restarting, open
**Firefox** on the PC, go to **http://localhost/admin/** and create a PIN (4–8 digits).

(From another computer instead: see [creating the PIN over SSH](#create-the-pin-from-another-computer).)

## 4. Restart and check

1. Restart the PC. It signs in by itself and the leaderboard fills the screen.
2. If the screen is the wrong way round, use the [screen rotation](admin-guide.md#screen-rotation)
   setting on the admin page, or Ubuntu's **Settings → Displays → Orientation**.
3. On a phone or laptop on the same wifi, open **http://fajr-board.local/admin/** (use your computer
   name) and sign in with the PIN. If `.local` doesn't work on that device, use the PC's address
   instead, e.g. `http://192.168.1.50/admin/` (shown in Ubuntu's **Settings → Wi-Fi → ⚙**).
4. Plug in the scanner and scan a card. Until the sheet is connected, it says "Card not recognized",
   which proves the scanner works.

Next: the [admin guide](admin-guide.md) (prayer times, banner, connecting the registration sheet).
You can unplug the keyboard and mouse now.

## Recommended at the masjid

- **A fixed address:** ask whoever manages the masjid's router to give the kiosk PC a **DHCP
  reservation** (a fixed IP address). Then the admin address never changes, even when `.local`
  names don't work on a phone.
- **Power on after a power cut:** set it in the PC's BIOS, see [hardware](hardware.md#the-pc).
- **Remote access** (optional): update and check the PC from home, see [remote access](remote-access.md).

## What gets installed

| Part | Where | Notes |
| --- | --- | --- |
| Node.js 24 | `/opt/node`, `/usr/local/bin/node` | Official build from nodejs.org, checksum verified |
| App | `/opt/fajr-leaderboard` | Read-only; replaced on every update |
| **Data** | `/var/lib/fajr` | Database, banner, backup copies, update history. **Never touched by updates.** |
| Settings for updates | `/etc/fajr/fajr.conf` | The kiosk user's name, and optionally `REPO=owner/name` for a fork |
| Server | `fajr-leaderboard` system service, port 80 | Runs as the `fajr` user, starts at boot, restarts if it stops |
| Kiosk | `fajr-kiosk` user service | Chromium full screen on `http://localhost/kiosk/`, restarts if closed |
| Update command | `/usr/local/sbin/fajr-update` | See [updating](updating.md) |
| Firewall | `ufw` | Only local networks can reach port 80 (app), 22 (SSH) and 5353/udp (`.local` name) |

Night-time maintenance: Ubuntu and Chromium updates 00:30–01:45, restart at 02:00 (the screen is
dark for about a minute; skipped if the PC was off). System logs are capped at 200 MB. The Software
Updater, the "new Ubuntu version" offer, crash reports, App Center and Firmware Updater are removed so
no window can cover the leaderboard; security updates still install automatically.

## Remote login (SSH)

SSH lets you type commands on the kiosk PC from your own computer, for updates and checks, without a
keyboard at the kiosk. Turn it on once, on the PC:

```bash
sudo apt install -y openssh-server
```

Then from your computer, on the same network:

| Your computer | How |
| --- | --- |
| **Windows 10 / 11** | Open **PowerShell** and type `ssh kiosk@fajr-board.local` (SSH is built in) |
| **Mac / Linux** | Open **Terminal** and type `ssh kiosk@fajr-board.local` |
| **Phone** | An SSH app such as Termius |

(Use your kiosk account's username and the computer name, or the PC's IP address.) Type `exit` to
leave. The firewall only allows SSH from the local network (and over Tailscale, if you set up
[remote access](remote-access.md)).

### Create the PIN from another computer

The admin page only allows creating the first PIN from the PC itself. Over SSH you can make your
computer count as "the PC itself" for a moment:

```bash
ssh -N -L 8081:localhost:80 kiosk@fajr-board.local
```

Leave that window open, open **http://localhost:8081/admin/** in your browser, create the PIN, then
press Ctrl+C in the window. This works the same in Windows PowerShell, a Mac and Linux.

## Useful commands (on the PC, or over SSH)

```bash
sudo fajr-update --check                          # installed and latest version
systemctl status fajr-leaderboard                 # server
journalctl -u fajr-leaderboard -n 50              # server log
systemctl --user restart fajr-kiosk               # reload the kiosk screen (as the kiosk user)
sudo ls /var/lib/fajr/backups                     # backup copies (last 20)
cat /var/lib/fajr/versions.log                    # what was installed when
```

## Installing without internet access to GitHub

Download the release's **Source code (tar.gz)** from the project's Releases page on any computer,
copy it to the PC (USB stick), and install it with:

```bash
sudo bash fajr-update --file fajr-leaderboard-0.9.1.tar.gz
```

The PC still needs internet once for Node.js and Chromium, unless they are already installed.
