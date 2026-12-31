# Updating

New versions are published as **releases** on GitHub (see [CHANGELOG.md](../CHANGELOG.md) for
what changed in each). The kiosk PC downloads and installs them itself, so it doesn't matter what
computer you use.

## Update the kiosk PC

On the kiosk PC (Terminal), or from your computer [over SSH](install-kiosk.md#remote-login-ssh):

```bash
sudo fajr-update
```

It shows the change, e.g. `Updating: 0.9.1 -> 0.10.0`, and ends with `Done. Server: active`. The
kiosk screen reloads once. Kids, points, the PIN and all settings stay as they are.

| Command | What it does |
| --- | --- |
| `sudo fajr-update` | Install the latest release (does nothing if it's already installed) |
| `sudo fajr-update --check` | Show the installed and the latest version, install nothing |
| `sudo fajr-update v0.9.1` | Install that release, also to go back to an older one |
| `sudo fajr-update --force` | Reinstall the current release |
| `sudo fajr-update --file X.tar.gz` | Install from a downloaded release file (no GitHub access needed) |
| `fajr-update --dry-run` | Download and check the latest release, install nothing |

**Best time:** any time except just before or during a prayer. The update takes a minute or two
(longer the first time, when it removes the pop-up programs).

**Checks before installing:** it only installs published releases (never unfinished work), over
HTTPS from GitHub. It checks that the download unpacks, that it is really this app, and that its
version matches the release name. If anything is wrong it stops with "Nothing was changed".

The admin page footer shows the installed version, and the PC keeps a dated list of every update in
`/var/lib/fajr/versions.log`.

## Kiosk PCs installed before 0.10.0

Older installs don't have `fajr-update` yet. Get it once, the same way as a
[first install](install-kiosk.md#2-install-fajr-leaderboard), signed in as the kiosk's own account:

```bash
wget https://raw.githubusercontent.com/fajrboard/fajr-leaderboard/master/deploy/fajr-update
sudo bash fajr-update
```

Data, PIN and settings stay as they are. From then on, `sudo fajr-update` is enough.

## Also update the Google script?

Only when the changelog says the release changes `google/Code.gs` or `google/Qr.gs`. Then paste the
new files into Apps Script, as described in [registration](registration.md#good-to-know).

## Updating from home

With [remote access](remote-access.md) set up, connect your computer or phone to Tailscale, then
`ssh` to the PC by its Tailscale name and run `sudo fajr-update` as above.

## Using your own fork

If you change the code in your own copy of the project on GitHub, make releases there, and point the
PC at it once:

```bash
echo 'REPO=your-name/fajr-leaderboard' | sudo tee -a /etc/fajr/fajr.conf
```

Making a release is described in [development](development.md#making-a-release).
