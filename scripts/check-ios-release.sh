#!/usr/bin/env bash
# Compiles the app in Release for a generic iOS device, unsigned, once per batch before the
# push. Debug builds, the simulator and the pull request build all compile Debug, so a symbol
# that only exists under #if DEBUG and is used outside it passes all three and breaks the
# nightly archive. This is the only place that sees it before CI does.
#
#   scripts/check-ios-release.sh    prints the error lines and the verdict, exits 1 on failure
#
# The build itself is scripts/ios-build.sh release: the checkout's own DerivedData, the
# shared settings and compilation cache, and the Mac's build slot, which it takes itself
# (never wrap this script in the slot).
set -uo pipefail

cd "$(dirname "$0")/.."
bun scripts/check-ios-dark.ts || exit 1
echo "Compiling in Release (generic iOS device, unsigned)…"
if ! scripts/ios-build.sh release >build/ios-release-check.out 2>&1; then
  sed '/^✗/d' build/ios-release-check.out
  echo "✗ Release compile failed (full log: build/ios-build-release.log)"
  exit 1
fi
echo "✓ Release compiles ($(sed -n 's/^✓ release build in \([0-9]* s\).*/\1/p' build/ios-release-check.out))"
