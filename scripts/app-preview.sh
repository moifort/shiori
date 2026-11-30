#!/usr/bin/env bash
#
# Films the App Store preview's tour (ShioriUITests/AppPreviewTest) on the
# simulator already in use, in the showcase, one film per shot, for
# scripts/cut-app-preview.ts to cut.
#
#   scripts/app-preview.sh        # screenshots/preview/fr/
#   scripts/app-preview.sh en     # screenshots/preview/en/
#
# Reuses the booted simulator (or the "iPhone 17"), never creates one.
set -euo pipefail
cd "$(dirname "$0")/.."

export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
LANGUAGE="${1:-fr}"
OUT="screenshots/preview/$LANGUAGE"
mkdir -p "$OUT"

udid=$(xcrun simctl list devices booted -j | bun -e '
  const { devices } = JSON.parse(await Bun.stdin.text())
  console.log(Object.values(devices).flat()[0]?.udid ?? "")
')
if [ -z "$udid" ]; then
  udid=$(xcrun simctl list devices available -j | bun -e '
    const { devices } = JSON.parse(await Bun.stdin.text())
    console.log(Object.values(devices).flat().find((d) => d.name === "iPhone 17")?.udid ?? "")
  ')
  open -g -a /Applications/Xcode.app/Contents/Applications/DeviceHub.app
  xcrun simctl boot "$udid"
fi
xcrun simctl bootstatus "$udid" -b >/dev/null
xcrun simctl status_bar "$udid" override --time "9:41" --batteryState charged \
  --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi

echo "==> Building the tour"
xcodebuild build-for-testing -project ios/Shiori.xcodeproj -scheme Shiori -configuration Debug \
  -destination "platform=iOS Simulator,id=$udid" SWIFT_ENABLE_EXPLICIT_MODULES=NO \
  | grep -E "error:|\*\* TEST BUILD" || true

rm -rf "$OUT/shots"
mkdir -p "$OUT/shots"
SHOTS="$PWD/$OUT/shots"

# The camera: one film per shot. The test leaves ready-<shot>, the camera
# rolls, go-<shot> lets the test play it, done-<shot> cuts the camera.
(
  while true; do
    for ready in "$SHOTS"/ready-*; do
      [ -e "$ready" ] || continue
      name=${ready##*/ready-}
      [ -e "$SHOTS/go-$name" ] && continue
      xcrun simctl io "$udid" recordVideo --codec=h264 --force "$SHOTS/$name.mov" 2>/dev/null &
      recorder=$!
      sleep 1.5
      touch "$SHOTS/go-$name"
      while [ ! -e "$SHOTS/done-$name" ]; do sleep 0.1; done
      # The simulator hands its last frames over late: a margin, or the end
      # of the shot is lost.
      sleep 2
      kill -INT "$recorder"
      wait "$recorder" 2>/dev/null || true
    done
    [ -e "$SHOTS/finished" ] && break
    sleep 0.1
  done
) &
camera=$!

echo "==> Filming in $LANGUAGE"
TEST_RUNNER_SHIORI_CAPTURE_LANGUAGE="$LANGUAGE" TEST_RUNNER_SHIORI_PREVIEW_DIR="$SHOTS" \
  xcodebuild test-without-building -project ios/Shiori.xcodeproj -scheme Shiori -configuration Debug \
  -destination "platform=iOS Simulator,id=$udid" -only-testing:ShioriUITests/AppPreviewTest \
  SWIFT_ENABLE_EXPLICIT_MODULES=NO | grep -E "error:|Test Case|\*\* TEST" || true
touch "$SHOTS/finished"
wait "$camera" || true
ls -la "$SHOTS"/*.mov
