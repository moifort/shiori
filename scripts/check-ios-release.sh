#!/usr/bin/env bash
# Compiles the app in Release for a generic iOS device, unsigned, before a commit that touches
# ios/. Debug builds, the simulator and the pull request build all compile Debug, so a symbol
# that only exists under #if DEBUG and is used outside it passes all three and breaks the
# nightly archive. This is the only place that sees it before CI does.
#
#   scripts/check-ios-release.sh    prints the error lines and the verdict, exits 1 on failure
#
# The main checkout builds into Xcode's own DerivedData, as every other build of it does; a
# worktree into its fixed build/dd, with the main checkout's packages. Never a fresh path.
# One heavy build at a time on the Mac: it waits for the shared slot build/build-slot-1.lock
# of the main checkout and releases it the moment the build ends.
set -uo pipefail

cd "$(dirname "$0")/.."
WORKTREE="$PWD"
MAIN_CHECKOUT="$(cd "$(git rev-parse --git-common-dir)/.." && pwd)"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"

project=$(ls -d ios/*.xcodeproj 2>/dev/null | head -1)
[ -n "$project" ] || { echo "error: no Xcode project under ios/" >&2; exit 2; }
scheme=$(basename "$project" .xcodeproj)

MAIN_DERIVED_DATA=""
for info in "$HOME"/Library/Developer/Xcode/DerivedData/"$scheme"-*/info.plist; do
  [ -f "$info" ] || continue
  if [ "$(plutil -extract WorkspacePath raw "$info" 2>/dev/null)" = "$MAIN_CHECKOUT/$project" ]; then
    MAIN_DERIVED_DATA="$(dirname "$info")"
  fi
done
location=()
if [ "$WORKTREE" != "$MAIN_CHECKOUT" ]; then
  location=(-derivedDataPath "$WORKTREE/build/dd")
  [ -n "$MAIN_DERIVED_DATA" ] &&
    location+=(-clonedSourcePackagesDirPath "$MAIN_DERIVED_DATA/SourcePackages")
fi

mkdir -p "$MAIN_CHECKOUT/build" "$WORKTREE/build"
SLOT="$MAIN_CHECKOUT/build/build-slot-1.lock"
waited=0
until mkdir "$SLOT" 2>/dev/null; do
  if [ "$waited" -eq 0 ]; then
    echo "The build slot is taken, waiting:" >&2
    sed 's/^/  /' "$SLOT/owner" >&2 2>/dev/null || true
  fi
  sleep 15
  waited=$((waited + 15))
done
printf 'check-ios-release.sh pid=%s worktree=%s started=%s\n' \
  "$$" "$WORKTREE" "$(date '+%Y-%m-%d %H:%M:%S')" >"$SLOT/owner"
trap 'rm -rf "$SLOT"' EXIT

log="$WORKTREE/build/ios-release-check.log"
start=$SECONDS
bun "$(dirname "$0")/check-ios-dark.ts" || exit 1
echo "Compiling $scheme in Release (generic iOS device, unsigned)…"
xcodebuild -project "$project" -scheme "$scheme" \
  -configuration Release \
  -destination 'generic/platform=iOS' \
  ${location[@]+"${location[@]}"} \
  SWIFT_ENABLE_EXPLICIT_MODULES=NO \
  CODE_SIGNING_ALLOWED=NO \
  COMPILER_INDEX_STORE_ENABLE=NO \
  build >"$log" 2>&1
status=$?
rm -rf "$SLOT"
trap - EXIT

if [ "$status" -ne 0 ]; then
  scripts/xcode-errors.sh "$log"
  echo "✗ Release compile failed in $((SECONDS - start)) s (full log: $log)"
  exit 1
fi
echo "✓ Release compiles ($((SECONDS - start)) s)"
