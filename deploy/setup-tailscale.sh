#!/bin/bash
# Optional: join the kiosk PC to your private Tailscale network, so you can reach it
# (and update it) from home, from any Windows, Mac or Linux computer or phone that has
# the Tailscale app. Nothing is opened on the masjid's router.
#
# Run on the kiosk PC (or over SSH):
#   sudo bash /opt/fajr-leaderboard/deploy/setup-tailscale.sh [name]
# name: how the PC appears in Tailscale, e.g. fajr-noor (default: this PC's hostname).
# It prints a login link: open it on any device and sign in with the account that
# owns your Tailscale network. See docs/remote-access.md.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo"; exit 1; }
NAME="${1:-$(hostname)}"
. /etc/os-release

if ! command -v tailscale >/dev/null; then
  echo "Installing Tailscale from its official Ubuntu repository..."
  wget -qO- "https://pkgs.tailscale.com/stable/ubuntu/$VERSION_CODENAME.noarmor.gpg" > /usr/share/keyrings/tailscale-archive-keyring.gpg
  wget -qO- "https://pkgs.tailscale.com/stable/ubuntu/$VERSION_CODENAME.tailscale-keyring.list" > /etc/apt/sources.list.d/tailscale.list
  apt-get update -qq
  apt-get install -y -qq tailscale
fi
systemctl enable --now tailscaled
echo
echo "Open the link below on any device and sign in with the account that owns your Tailscale network:"
tailscale up --hostname="$NAME"
echo
echo "Done. Tailscale name: $NAME   address: $(tailscale ip -4)"
echo "Next, in the Tailscale admin console: open this machine's menu and choose 'Disable key expiry'."
