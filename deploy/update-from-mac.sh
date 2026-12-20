#!/bin/bash
# Copy the current committed app to the kiosk PC and install it.
#   bash deploy/update-from-mac.sh [ssh-host]      (default host: fajr-wyse, see ~/.ssh/config)
# Asks for the PC's password (for sudo) unless passwordless sudo is on.
set -euo pipefail
trap 'echo "Update stopped at line $LINENO of deploy/update-from-mac.sh. Nothing was installed unless it says Done." >&2' ERR
HOST="${1:-fajr-wyse}"
cd "$(dirname "$0")/.."

# Only committed code is sent, so stop if there are uncommitted changes to tracked files.
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Stopped: there are uncommitted changes. Commit them first (only committed code is sent)." >&2
  git status --short --untracked-files=no >&2
  exit 1
fi

VERSION=$(node -p "require('./package.json').version")
COMMIT=$(git rev-parse --short HEAD)
if git tag --points-at HEAD | grep -qx "v$VERSION"; then RELEASE="release v$VERSION"; else RELEASE="not a tagged release"; fi
OLD=$(ssh "$HOST" 'cat /opt/fajr-leaderboard/build.json 2>/dev/null || true' | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    try { const b = JSON.parse(s); console.log(`${b.version} (${b.commit})`); } catch { console.log("unknown version"); }
  });')
echo "Updating $HOST: $OLD -> $VERSION ($COMMIT, $RELEASE)"

git archive --format=tar HEAD | ssh "$HOST" 'rm -rf /tmp/fajr-src && mkdir -p /tmp/fajr-src && tar -x -C /tmp/fajr-src'
printf '{"version":"%s","commit":"%s","installedAt":"%s"}\n' "$VERSION" "$COMMIT" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  | ssh "$HOST" 'cat > /tmp/fajr-src/build.json'
ssh -t "$HOST" 'sudo bash /tmp/fajr-src/deploy/install.sh && rm -rf /tmp/fajr-src'
