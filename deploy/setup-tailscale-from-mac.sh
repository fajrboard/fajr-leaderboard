#!/usr/bin/env bash
# Installs Tailscale on the Wyse and joins it to the private network, so the
# Mac can reach it (and update it) from anywhere. Run from the Mac's Terminal app:
#   bash deploy/setup-tailscale-from-mac.sh [ssh-host] [tailscale-name]
# Defaults: host fajr-wyse (see ~/.ssh/config), name fajr-alfalah.
# It asks for the Wyse password, then prints a login link: open it on the Mac
# and sign in with the account that owns the Tailscale network.
set -euo pipefail
HOST="${1:-fajr-wyse}"
NAME="${2:-fajr-alfalah}"

ssh -t "$HOST" "set -e
  . /etc/os-release
  if ! command -v tailscale >/dev/null; then
    echo 'Installing Tailscale from its official Ubuntu repository...'
    wget -qO- https://pkgs.tailscale.com/stable/ubuntu/\$VERSION_CODENAME.noarmor.gpg | sudo tee /usr/share/keyrings/tailscale-archive-keyring.gpg >/dev/null
    wget -qO- https://pkgs.tailscale.com/stable/ubuntu/\$VERSION_CODENAME.tailscale-keyring.list | sudo tee /etc/apt/sources.list.d/tailscale.list >/dev/null
    sudo apt-get update -qq
    sudo apt-get install -y -qq tailscale
  fi
  sudo systemctl enable --now tailscaled
  echo
  echo 'Open the link below on the Mac and sign in with the Tailscale owner account:'
  sudo tailscale up --hostname=$NAME
  echo
  echo \"Done. Tailscale address: \$(tailscale ip -4)  name: $NAME\"
"
