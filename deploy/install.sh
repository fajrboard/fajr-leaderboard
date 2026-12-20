#!/bin/bash
# Fajr Leaderboard — install or update on Ubuntu 24.04.
# Normally run by fajr-update (see docs/install-kiosk.md). It can also be run by hand
# from an unpacked release folder, signed in as the kiosk user:   sudo bash deploy/install.sh
# Safe to run again: the data in /var/lib/fajr is never touched.
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP=/opt/fajr-leaderboard
DATA=/var/lib/fajr
CONF=/etc/fajr/fajr.conf
NODE_MAJOR=24
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }

# The kiosk user (the account that signs in automatically and shows the screen):
# KIOSK_USER=name, else the one saved by an earlier install, else the account running sudo.
SAVED_KU=$(sed -n 's/^KIOSK_USER=//p' "$CONF" 2>/dev/null | tr -d '"' | head -1)
KU="${KIOSK_USER:-${SAVED_KU:-${SUDO_USER:-}}}"
[ -n "$KU" ] && [ "$KU" != root ] || { echo "Run with sudo from the kiosk user's account, or set KIOSK_USER=<name>"; exit 1; }
id "$KU" &>/dev/null || { echo "User '$KU' does not exist"; exit 1; }
KH=$(getent passwd "$KU" | cut -d: -f6)
KUID=$(id -u "$KU")

echo "== Settings file $CONF (kiosk user: $KU)"
install -d -m 755 /etc/fajr
touch "$CONF"
sed -i '/^KIOSK_USER=/d' "$CONF"
echo "KIOSK_USER=$KU" >> "$CONF"
grep -q '^# ' "$CONF" || sed -i '1i # Fajr Leaderboard settings for fajr-update. REPO=owner/name changes where releases come from.' "$CONF"

echo "== Node.js $NODE_MAJOR"
have=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
if [ "$have" -lt "$NODE_MAJOR" ]; then
  case "$(uname -m)" in x86_64) arch=x64 ;; aarch64) arch=arm64 ;; *) echo "Unsupported processor: $(uname -m)"; exit 1 ;; esac
  base="https://nodejs.org/dist/latest-v$NODE_MAJOR.x"
  tmp=$(mktemp -d)
  wget -q -T 30 -O "$tmp/SHASUMS256.txt" "$base/SHASUMS256.txt"
  file=$(grep -o "node-v[0-9.]*-linux-$arch.tar.xz" "$tmp/SHASUMS256.txt" | head -1)
  [ -n "$file" ] || { echo "Could not find Node.js $NODE_MAJOR for linux-$arch"; exit 1; }
  echo "Downloading $file from nodejs.org ..."
  wget -q -T 120 -O "$tmp/$file" "$base/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c --quiet -) || { echo "Node.js download failed its checksum. Nothing was changed."; rm -rf "$tmp"; exit 1; }
  tar -xJf "$tmp/$file" -C /opt
  ln -sfn "/opt/${file%.tar.xz}" /opt/node
  ln -sfn /opt/node/bin/node /usr/local/bin/node
  rm -rf "$tmp"
fi
echo "Node.js $(/usr/local/bin/node -v 2>/dev/null || node -v)"
[ -x /usr/local/bin/node ] || ln -sfn "$(command -v node)" /usr/local/bin/node

echo "== Service account and data folder"
id fajr &>/dev/null || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin fajr
install -d -o fajr -g fajr -m 750 "$DATA"

echo "== App code -> $APP"
if [ "$SRC" != "$APP" ]; then
  rm -rf "$APP.new"; mkdir -p "$APP.new"
  cp -a "$SRC/." "$APP.new/"; rm -rf "$APP.new/data" "$APP.new/.git"
  rm -rf "$APP.old"; [ -d "$APP" ] && mv "$APP" "$APP.old"; mv "$APP.new" "$APP"; rm -rf "$APP.old"
fi
chown -R root:root "$APP"; chmod -R go-w "$APP"
# Keep a history of what was installed when (build.json is written by fajr-update).
if [ -f "$APP/build.json" ]; then
  echo "$(date '+%Y-%m-%d %H:%M') $(tr -d '\n' < "$APP/build.json")" >> "$DATA/versions.log"
  chown fajr:fajr "$DATA/versions.log"
fi

echo "== Update command: sudo fajr-update"
install -m 755 "$APP/deploy/fajr-update" /usr/local/sbin/fajr-update

echo "== Server service"
install -m 644 "$APP/deploy/fajr-leaderboard.service" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --quiet fajr-leaderboard
systemctl restart fajr-leaderboard

echo "== Auto-login for $KU"
CONF=/etc/gdm3/custom.conf
sed -i -E '/^#?[[:space:]]*AutomaticLogin(Enable)?[[:space:]]*=/d' "$CONF"
sed -i "/^\[daemon\]/a AutomaticLoginEnable=True\nAutomaticLogin=$KU" "$CONF"

echo "== Kiosk browser (Chromium)"
snap list chromium &>/dev/null || snap install chromium
sudo -u "$KU" mkdir -p "$KH/snap/chromium/common/fajr-kiosk" "$KH/.config/systemd/user/graphical-session.target.wants"
install -o "$KU" -g "$KU" -m 644 "$APP/deploy/fajr-kiosk.service" "$KH/.config/systemd/user/fajr-kiosk.service"
sudo -u "$KU" ln -sfn ../fajr-kiosk.service "$KH/.config/systemd/user/graphical-session.target.wants/fajr-kiosk.service"

echo "== Desktop: no sleep, no lock, no pop-ups"
gs() {
  if [ -S "/run/user/$KUID/bus" ]; then
    sudo -u "$KU" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$KUID/bus" gsettings set "$@" 2>/dev/null || true
  else
    sudo -u "$KU" dbus-run-session gsettings set "$@" 2>/dev/null || true
  fi
}
gs org.gnome.desktop.session idle-delay 0
gs org.gnome.desktop.screensaver lock-enabled false
gs org.gnome.desktop.screensaver idle-activation-enabled false
gs org.gnome.desktop.lockdown disable-lock-screen true
gs org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing'
gs org.gnome.settings-daemon.plugins.power idle-dim false
gs org.gnome.desktop.notifications show-banners false
gs com.ubuntu.update-notifier no-show-notifications true

echo "== Night-time maintenance: updates 00:30-01:45, restart 02:00"
# Ubuntu's own schedule installs updates around 06:00, which is Fajr time.
install -d /etc/systemd/system/apt-daily.timer.d /etc/systemd/system/apt-daily-upgrade.timer.d
printf '[Timer]\nOnCalendar=\nOnCalendar=*-*-* 00:30\nRandomizedDelaySec=0\n' > /etc/systemd/system/apt-daily.timer.d/fajr.conf
printf '[Timer]\nOnCalendar=\nOnCalendar=*-*-* 01:00\nRandomizedDelaySec=0\n' > /etc/systemd/system/apt-daily-upgrade.timer.d/fajr.conf
snap set system refresh.timer=01:15-01:45   # Chromium and other snaps
snap set system refresh.retain=2            # keep only one older copy of each snap
install -m 644 "$APP/deploy/fajr-nightly-reboot.service" "$APP/deploy/fajr-nightly-reboot.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable --quiet --now fajr-nightly-reboot.timer
systemctl restart apt-daily.timer apt-daily-upgrade.timer

echo "== No pop-up windows over the kiosk"
# Updates install by themselves at night (above), so the desktop's update
# windows and crash reports are not needed and would cover the leaderboard.
apt-get remove -y -qq update-notifier update-manager ubuntu-release-upgrader-gtk apport-gtk >/dev/null 2>&1 || true
sed -i 's/^Prompt=.*/Prompt=never/' /etc/update-manager/release-upgrades 2>/dev/null || true   # no "new Ubuntu version" offer
sed -i 's/^enabled=.*/enabled=0/' /etc/default/apport 2>/dev/null || true; systemctl disable --now apport.service >/dev/null 2>&1 || true
for s in snap-store firmware-updater; do snap list "$s" &>/dev/null && snap remove "$s" >/dev/null || true; done
systemctl is-active --quiet unattended-upgrades || systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true

echo "== System logs: at most 200 MB"
install -d /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=200M\n' > /etc/systemd/journald.conf.d/fajr.conf
systemctl restart systemd-journald

echo "== Firewall: web (80) and SSH (22) from local networks only"
if command -v ufw >/dev/null; then
  for net in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16; do
    ufw allow from "$net" to any port 80 proto tcp >/dev/null
    ufw allow from "$net" to any port 22 proto tcp >/dev/null
    ufw allow from "$net" to any port 5353 proto udp >/dev/null   # lets phones find <hostname>.local
  done
  ufw --force enable >/dev/null
fi

if [ -S "/run/user/$KUID/bus" ]; then
  sudo -u "$KU" XDG_RUNTIME_DIR="/run/user/$KUID" systemctl --user daemon-reload || true
fi
echo
echo "Done. Server: $(systemctl is-active fajr-leaderboard). Restart the PC to start the kiosk screen."
