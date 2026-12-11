#!/usr/bin/env bash
#
# Build, install and launch Shiori on the physical iPhone "TiPhone junior".
# On-demand dev helper — not part of the CI or release flow.
#
# Usage: scripts/install-device.sh
#
# The build is scripts/ios-build.sh device: the checkout's own DerivedData (the one
# device-capture.sh builds into, so the two never compile the same thing twice), the shared
# settings and compilation cache, and the Mac's build slot. A generic destination builds
# without the iPhone: a device destination waits for it to be unlocked, while devicectl
# installs on a locked one.
set -euo pipefail

cd "$(dirname "$0")/.."
DEVICE_ID="8F972B31-AA93-5250-B1BA-21912EF9733E" # TiPhone junior (iPhone 15 Pro)
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer

echo "==> Building for the iPhone"
if ! built=$(scripts/ios-build.sh device); then
  echo "$built" >&2
  exit 1
fi
APP=$(echo "$built" | tail -1)

echo "==> Installing ${APP}"
xcrun devicectl device install app "$APP" --device "$DEVICE_ID"

BUNDLE_ID=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")

echo "==> Launching ${BUNDLE_ID}"
xcrun devicectl device process launch --device "$DEVICE_ID" "$BUNDLE_ID"
