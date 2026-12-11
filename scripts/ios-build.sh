#!/usr/bin/env bash
# Builds the app. The one way a session compiles iOS: never a hand-written xcodebuild line,
# whose settings would differ from the last build's and recompile everything.
#
#   scripts/ios-build.sh                 Debug for the iPhone (what device-capture.sh installs)
#   scripts/ios-build.sh sim             Debug for the shared simulator
#   scripts/ios-build.sh release         Release for a generic iPhone, unsigned (the Release check)
#   scripts/ios-build.sh <kind> -- …     more xcodebuild arguments
#
# Prints the errors alone on failure, else the time and where the app is. Copies the gitignored
# files a slot lacks, regenerates the Apollo code when the schema or an operation changed, waits
# for the Mac's build slot and writes the full log to build/ios-build-<kind>.log.
set -uo pipefail

cd "$(dirname "$0")/.."
. scripts/ios-lib.sh
ios_lib_init

kind="${1:-device}"
[ $# -gt 0 ] && shift
[ "${1:-}" = "--" ] && shift

case "$kind" in
  device)
    arguments=(-configuration Debug -destination 'generic/platform=iOS' -allowProvisioningUpdates)
    products="Debug-iphoneos" ;;
  sim)
    simulator=$(ios_simulator_id) || { echo "error: no simulator named ${SHIORI_SIMULATOR:-iPhone 17}" >&2; exit 2; }
    arguments=(-configuration Debug -destination "id=$simulator")
    products="Debug-iphonesimulator" ;;
  release)
    arguments=(-configuration Release -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO)
    products="Release-iphoneos" ;;
  *) sed -n '2,12p' "$0" >&2; exit 2 ;;
esac

ios_copy_untracked
ios_generate_graphql || exit 1

log="$WORKTREE/build/ios-build-$kind.log"
start=$SECONDS
if ! ios_xcodebuild "$log" build "${arguments[@]}" "$@"; then
  scripts/xcode-errors.sh "$log"
  echo "✗ $kind build failed in $((SECONDS - start - IOS_SLOT_WAITED)) s (full log: $log)"
  exit 1
fi
# The main checkout's DerivedData is only known once Xcode made it.
[ -n "$IOS_DERIVED_DATA" ] || { ios_lib_init; }
echo "✓ $kind build in $((SECONDS - start - IOS_SLOT_WAITED)) s, ${IOS_SLOT_WAITED} s waiting for the slot"
echo "$IOS_DERIVED_DATA/Build/Products/$products/Shiori.app"
