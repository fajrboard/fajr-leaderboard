#!/bin/bash
# Copy the current committed app to the kiosk PC and install it.
#   bash deploy/update-from-mac.sh [ssh-host]      (default host: fajr-wyse, see ~/.ssh/config)
# Asks for the PC's password (for sudo) unless passwordless sudo is on.
set -euo pipefail
HOST="${1:-fajr-wyse}"
cd "$(dirname "$0")/.."
git archive --format=tar HEAD | ssh "$HOST" 'rm -rf /tmp/fajr-src && mkdir -p /tmp/fajr-src && tar -x -C /tmp/fajr-src'
ssh -t "$HOST" 'sudo bash /tmp/fajr-src/deploy/install.sh && rm -rf /tmp/fajr-src'
