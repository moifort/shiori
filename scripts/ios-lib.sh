#!/usr/bin/env bash
# What every script that runs xcodebuild shares: where the build goes, the one set of build
# settings, the Mac's build slot, the gitignored files a slot needs and the Apollo code.
# Sourced, never run. A session never hand-writes an xcodebuild line: it calls ios-build.sh
# or ios-test.sh, which go through here.
#
# Why one place. xcodebuild recompiles a target whenever one of its build settings changes:
# a line with COMPILER_INDEX_STORE_ENABLE=NO after one without it rebuilt the whole app
# (measured on 2026-12-11, see docs/ios-guide.md, "Build times"). Every build of a checkout
# must therefore pass the same settings, and the only way to hold that across sessions is to
# keep them here.

ios_lib_init() {
  WORKTREE="$(git rev-parse --show-toplevel)"
  MAIN_CHECKOUT="$(cd "$(git -C "$WORKTREE" rev-parse --git-common-dir)/.." && pwd)"
  export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"
  IOS_PROJECT="ios/Shiori.xcodeproj"
  IOS_SCHEME="Shiori"

  # Xcode's own DerivedData for the main checkout, a fixed build/dd per slot, with the main
  # checkout's packages. Never a fresh path, never /tmp.
  MAIN_DERIVED_DATA=""
  local info
  for info in "$HOME"/Library/Developer/Xcode/DerivedData/"$IOS_SCHEME"-*/info.plist; do
    [ -f "$info" ] || continue
    if [ "$(plutil -extract WorkspacePath raw "$info" 2>/dev/null)" = "$MAIN_CHECKOUT/$IOS_PROJECT" ]; then
      MAIN_DERIVED_DATA="$(dirname "$info")"
    fi
  done
  IOS_LOCATION=()
  if [ "$WORKTREE" = "$MAIN_CHECKOUT" ]; then
    IOS_DERIVED_DATA="$MAIN_DERIVED_DATA"
  else
    IOS_DERIVED_DATA="$WORKTREE/build/dd"
    IOS_LOCATION=(-derivedDataPath "$IOS_DERIVED_DATA")
    [ -n "$MAIN_DERIVED_DATA" ] &&
      IOS_LOCATION+=(-clonedSourcePackagesDirPath "$MAIN_DERIVED_DATA/SourcePackages")
  fi
  # A caller that keeps its build elsewhere: the e2e run's own build/dd (the Debug + E2E build,
  # which would otherwise take turns with the slot's Debug build in one folder) and the packages
  # of the working checkout, from the night clone where no main DerivedData exists.
  if [ -n "${IOS_DERIVED_DATA_OVERRIDE:-}" ]; then
    IOS_DERIVED_DATA="$IOS_DERIVED_DATA_OVERRIDE"
    IOS_LOCATION=(-derivedDataPath "$IOS_DERIVED_DATA")
    local packages="${IOS_SOURCE_PACKAGES_OVERRIDE:-${MAIN_DERIVED_DATA:+$MAIN_DERIVED_DATA/SourcePackages}}"
    [ -n "$packages" ] && IOS_LOCATION+=(-clonedSourcePackagesDirPath "$packages")
  fi

  # The one set of build settings. Changing a line here recompiles every checkout once.
  #
  # The compilation cache keeps what each compile produced, keyed by its inputs, in one store
  # every checkout shares: a slot that reaches a tree another already built replays it instead
  # of compiling (99 s against 3 min 30 to 13 min for a whole build on 2026-12-12). It needs
  # explicit modules, so SWIFT_ENABLE_EXPLICIT_MODULES=NO is gone; the prefix mappings take
  # the checkout's own path out of the keys, without which a slot only ever hits itself.
  # The store sits beside Xcode's DerivedData, which the weekly cleaning purges.
  local derived="${IOS_DERIVED_DATA:-$HOME/Library/Developer/Xcode/DerivedData}"
  IOS_SETTINGS=(
    COMPILER_INDEX_STORE_ENABLE=NO
    COMPILATION_CACHE_ENABLE_CACHING=YES
    "COMPILATION_CACHE_CAS_PATH=$HOME/Library/Developer/Xcode/DerivedData/CompilationCache.noindex"
    SWIFT_ENABLE_PREFIX_MAPPING=YES
    SWIFT_ENABLE_PROJECT_PREFIX_MAPPING=YES
    CLANG_ENABLE_PREFIX_MAPPING=YES
    CLANG_ENABLE_PROJECT_PREFIX_MAPPING=YES
    "SWIFT_OTHER_PREFIX_MAPPINGS=$derived=/^dd $WORKTREE=/^wt"
    "CLANG_OTHER_PREFIX_MAPPINGS=$derived=/^dd $WORKTREE=/^wt"
  )
  mkdir -p "$MAIN_CHECKOUT/build" "$WORKTREE/build"
}

# --- Destinations ---------------------------------------------------------------

# The one simulator every session shares, by its id: a name alone also matches other runtimes,
# and "generic/platform=iOS Simulator" compiles x86_64 as well, twice the work.
ios_simulator_id() {
  local name="${SHIORI_SIMULATOR:-iPhone 17}"
  xcrun simctl list devices available -j | NAME="$name" python3 -c '
import json, os, sys
for runtime, devices in sorted(json.load(sys.stdin)["devices"].items(), reverse=True):
    for device in devices:
        if device["name"] == os.environ["NAME"]:
            print(device["udid"]); sys.exit(0)
sys.exit(1)'
}

# The iPhone as xcodebuild names it (its hardware udid), empty when it is not reachable.
ios_device_udid() {
  local name="${SHIORI_DEVICE:-TiPhone junior}" json
  json=$(mktemp)
  xcrun devicectl list devices -q -j "$json" >/dev/null 2>&1 || true
  NAME="$name" python3 - "$json" <<'PY'
import json, os, sys
try:
    devices = json.load(open(sys.argv[1]))["result"]["devices"]
except Exception:
    devices = []
for device in devices:
    hardware, connection = device["hardwareProperties"], device["connectionProperties"]
    if hardware.get("reality") != "physical":
        continue
    if os.environ["NAME"] not in (device["deviceProperties"].get("name"), device["identifier"], hardware.get("udid")):
        continue
    if connection.get("pairingState") == "paired" and connection.get("tunnelState") != "unavailable":
        print(hardware["udid"])
    break
PY
  rm -f "$json"
}

# --- What a slot lacks -----------------------------------------------------------

# The gitignored files a build needs, copied from the main checkout when a slot lacks them:
# the Firebase config (the app dies at launch without it), the secrets (the compile fails
# without them) and the resolved package versions (a slot would resolve its own otherwise).
ios_copy_untracked() {
  [ "$WORKTREE" = "$MAIN_CHECKOUT" ] && return 0
  local file
  for file in \
    ios/Shiori/GoogleService-Info.plist \
    ios/Shiori/Shared/Secrets.swift \
    ios/Shiori/Shared/E2ESecrets.swift \
    ios/ShioriUITests/Support/TestSecrets.swift \
    ios/Shiori.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved; do
    [ -f "$MAIN_CHECKOUT/$file" ] || continue
    if ! cmp -s "$MAIN_CHECKOUT/$file" "$WORKTREE/$file"; then
      mkdir -p "$(dirname "$WORKTREE/$file")"
      # -p keeps the time: the same file in every slot, no recompile for a copy.
      cp -p "$MAIN_CHECKOUT/$file" "$WORKTREE/$file"
    fi
  done
}

# The Apollo code, regenerated only when what it is generated from changed (the schema, an
# operation, the config), then stamped by content. apollo-ios-cli rewrites every file it
# generates, changed or not, and Xcode recompiles a file whose time moved: 391 of 431 files on
# 2026-12-11. A time derived from the content leaves an unchanged file alone.
ios_generate_graphql() {
  local cli="${APOLLO_IOS_CLI:-$HOME/.cache/apollo-cli/apollo-ios-cli}"
  local out="$WORKTREE/ios/Shiori/Generated/GraphQL"
  local stamp="$out/.inputs"
  local inputs
  inputs=$(cd "$WORKTREE" && {
    cat ios/apollo-codegen-config.json shared/schema.graphql
    find ios/Shiori/Features -path '*/GraphQL/*.graphql' -print0 | sort -z | xargs -0 shasum
  } | shasum -a 256 | cut -c1-32)
  if [ "$(cat "$stamp" 2>/dev/null)" = "$inputs" ] && [ -f "$out/ShioriGraphQL.graphql.swift" ]; then
    return 0
  fi
  [ -x "$cli" ] || { echo "error: no Apollo CLI at $cli (APOLLO_IOS_CLI)" >&2; return 1; }
  echo "==> Generating the Apollo code (the schema or an operation changed)" >&2
  (cd "$WORKTREE/ios" && "$cli" generate >/dev/null) || return 1
  # Not the hand-edited custom scalars: they are tracked, and git keeps their time.
  find "$out" -name '*.swift' -not -path '*/Schema/CustomScalars/*' -print0 |
    xargs -0 python3 "$WORKTREE/scripts/stable-mtimes.py" --by-content >/dev/null
  echo "$inputs" >"$stamp"
}

# --- The Mac's build slot --------------------------------------------------------

# One heavy build at a time on the Mac, Gradle and xcodebuild alike, whatever the project: the
# lock is a folder in the home, not in the checkout, because another app's sessions build on
# the same Mac (on 2026-12-12 a build that takes 3 min 30 alone took 13 min beside one). A
# lock whose owner died is taken over, so a killed build holds nobody.
ios_slot_take() {
  IOS_SLOT="${BUILD_SLOT:-$HOME/.cache/build-slot-1.lock}"
  mkdir -p "$(dirname "$IOS_SLOT")"
  local waited=0 pid age
  until mkdir "$IOS_SLOT" 2>/dev/null; do
    pid=$(sed -n 's/.*pid=\([0-9]*\).*/\1/p' "$IOS_SLOT/owner" 2>/dev/null | head -1)
    age=$(($(date +%s) - $(stat -f %m "$IOS_SLOT" 2>/dev/null || date +%s)))
    if { [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; } || { [ -z "$pid" ] && [ "$age" -gt 30 ]; }; then
      echo "    the build slot's owner (${pid:-none}) is gone: taking it over" >&2
      rm -rf "$IOS_SLOT"
      continue
    fi
    if [ "$waited" -eq 0 ]; then
      echo "    the build slot is taken, waiting:" >&2
      sed 's/^/      /' "$IOS_SLOT/owner" >&2 2>/dev/null || true
    fi
    sleep 5
    waited=$((waited + 5))
  done
  printf '%s pid=%s worktree=%s started=%s\n' \
    "$(basename "$0")" "$$" "$WORKTREE" "$(date '+%Y-%m-%d %H:%M:%S')" >"$IOS_SLOT/owner"
  IOS_SLOT_WAITED=$waited
  # Every wait is written down, so the queue can be read afterwards.
  printf '%s\t%s\t%s\twaited=%ss\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$(basename "$0")" \
    "$WORKTREE" "$waited" >>"$(dirname "$IOS_SLOT")/build-slot.log"
}

ios_slot_release() {
  [ -n "${IOS_SLOT:-}" ] && rm -rf "$IOS_SLOT"
  IOS_SLOT=""
}

# ios_xcodebuild <log> <xcodebuild arguments…>: one build under the slot, with the checkout's
# location and the shared settings; the slot is released the moment it ends.
ios_xcodebuild() {
  local log="$1" status
  shift
  ios_slot_take
  trap 'ios_slot_release' EXIT
  xcodebuild -project "$IOS_PROJECT" -scheme "$IOS_SCHEME" \
    ${IOS_LOCATION[@]+"${IOS_LOCATION[@]}"} "$@" "${IOS_SETTINGS[@]}" >"$log" 2>&1
  status=$?
  ios_slot_release
  trap - EXIT
  return $status
}
