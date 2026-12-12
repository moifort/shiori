#!/bin/bash
# The iOS end-to-end run of Shiori on the Mac's simulator, against production.
#
# The counterpart of android/e2e/run.sh. pi6 starts it over SSH at night (see
# ios/e2e/README.md); it also runs by hand from any checkout. It builds the e2e app (the Debug
# build with the E2E condition, which signs the test readers in by email and password), boots
# the one existing simulator through DeviceHub, runs the Maestro flows of ios/e2e/flows and
# writes a report. No Claude in the loop.
#
# Usage: ios/e2e/run.sh [--no-build] [--showcase] [flow.yaml ...]
#   --no-build   reuse the last e2e build of this checkout
#   --showcase   the flows that run on the Debug showcase library (no account, no server)
# Exit: 0 all green, 1 a flow failed, 2 the run could not start (session, lock, build, tools).
# Output: $E2E_DATA/runs/<stamp>/ (report.md, junit.xml, maestro.log, build.log, the failures'
# screenshots) and $E2E_DATA/screens/, every screen the flows captured.
set -uo pipefail

REPO=$(cd "$(dirname "$0")/../.." && pwd)
# Locks live in the main checkout, shared by every worktree; the night clone (ssh-entry.sh) names
# the working checkout, so a run and the development sessions see the same locks. The absolute
# path: git answers a bare ".git" in a plain clone, which a cd from elsewhere cannot follow.
WORKING=${SHIORI_WORKING_CHECKOUT:-$(cd "$(git -C "$REPO" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)}
APP_ID=com.polyforms.shiori.app
E2E_DATA=${E2E_DATA:-$HOME/.claude/taches-donnees/shiori-e2e-ios}
SECRETS_ENV=${SHIORI_E2E_ENV:-$HOME/Code/.shiori-e2e.env}
SIMULATOR=${E2E_SIMULATOR:-iPhone 17}
DD=$REPO/build/dd
DEVICE_HUB=/Applications/Xcode.app/Contents/Applications/DeviceHub.app
export DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer
export JAVA_HOME=${JAVA_HOME:-$(/opt/homebrew/bin/brew --prefix openjdk@21 2>/dev/null)/libexec/openjdk.jdk/Contents/Home}
export PATH=/opt/homebrew/bin:$JAVA_HOME/bin:$HOME/.maestro/bin:$PATH
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

build=1 showcase=0
while [ $# -gt 0 ]; do
  case $1 in
    --no-build) build=0 ;;
    --showcase) showcase=1 ;;
    *) break ;;
  esac
  shift
done
flows=("$@")
explicit_flows=$([ ${#flows[@]} -gt 0 ] && echo 1 || echo 0)
if [ ${#flows[@]} -eq 0 ]; then
  [ $showcase = 1 ] && flows=("$REPO/ios/e2e/flows/showcase") || flows=("$REPO/ios/e2e/flows")
fi

stamp=$(date '+%Y-%m-%d_%H%M%S')
RUN=$E2E_DATA/runs/$stamp
mkdir -p "$RUN"
ln -sfn "$RUN" "$E2E_DATA/runs/latest"
log() { printf '%s %s\n' "$(date '+%H:%M:%S')" "$*" | tee -a "$RUN/run.log"; }
abort() {
  log "ABORT: $*"
  printf '# E2E iOS — %s\n\n**Not run**: %s\n' "$stamp" "$*" >"$RUN/report.md"
  exit 2
}
run_start=$(date +%s)

# 0. A graphical session. The simulator needs the user's GUI session: after a reboot with
# FileVault, or at the login window, nobody is logged in and nothing can boot.
console_user=$(stat -f %Su /dev/console 2>/dev/null)
if [ "$console_user" != "$(id -un)" ]; then
  abort "no graphical session for $(id -un) (console: ${console_user:-none}): after a reboot, log in on the Mac once (FileVault), then run again"
fi
launchctl print "gui/$(id -u)" >/dev/null 2>&1 || abort "no GUI launchd domain for $(id -un): log in on the Mac once, then run again"
# Awake for the run, whatever the energy settings say; the assertion dies with this script.
caffeinate -dimsu -w $$ &
for tool in maestro xcodebuild java; do
  command -v $tool >/dev/null || abort "$tool not found (brew install mobile-dev-inc/tap/maestro openjdk@21)"
done

# The iOS run has its own throwaway reader and never touches Android's A: on 2026-12-02 the two
# suites shared it, and the iOS reset deleted A under the running Android suite. Refused before
# anything starts when a flow names Android's A.
if grep -rlF 'shiori.e2e.a@gmail.com' "$REPO/ios/e2e/flows" >/dev/null; then
  abort "a flow names Android's reader shiori.e2e.a@gmail.com: iOS uses shiori.e2e.a+ios@gmail.com only ($(grep -rlF 'shiori.e2e.a@gmail.com' "$REPO/ios/e2e/flows" | tr '\n' ' '))"
fi

# 1. The simulator to this run alone: one simulator on this Mac, every session in turn.
LOCK=$WORKING/build/ios-simulator.lock
[ -n "$WORKING" ] && mkdir -p "$WORKING/build" || abort "cannot create the lock folder $WORKING/build"
take_lock() { # <dir> <label> <max seconds>: mkdir lock, a dead owner's lock taken over
  local dir=$1 label=$2 max=$3 waited=0 owner
  until mkdir "$dir" 2>/dev/null; do
    owner=$(sed -n 's/.*pid=\([0-9]*\).*/\1/p' "$dir/owner" 2>/dev/null | head -1)
    if [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; then rm -rf "$dir"; continue; fi
    [ $waited -eq 0 ] && log "$label taken, waiting: $(tr '\n' ' ' <"$dir/owner" 2>/dev/null)"
    [ $waited -ge "$max" ] && return 1
    sleep 15
    waited=$((waited + 15))
  done
  printf 'ios/e2e/run.sh pid=%s checkout=%s started=%s\n' $$ "$REPO" "$(date '+%Y-%m-%d %H:%M:%S')" >"$dir/owner"
}
take_lock "$LOCK" "the simulator" 1800 || abort "the simulator has been busy for 30 minutes: $(cat "$LOCK/owner" 2>/dev/null)"
trap 'rm -rf "$LOCK"' EXIT

# 2. The e2e build: Debug plus the E2E condition, which compiles the email sign-in in. The
# passwords are written into the gitignored E2ESecrets.swift from ~/Code/.shiori-e2e.env, so
# they never travel as a launch argument Maestro would log.
#
# Built through scripts/ios-lib.sh, like every iOS build on this Mac: the build slot, one
# architecture (the simulator's own id: "generic/platform=iOS Simulator" compiled x86_64 too,
# 993 files twice), the compilation cache, and the Apollo code regenerated only when the schema
# or an operation changed (regenerated every night by ssh-entry.sh, it recompiled 450 files that
# had not changed). A night with no iOS change builds in seconds instead of three minutes.
E2E_PASSWORD_IOS='' E2E_PASSWORD_B=''
# shellcheck disable=SC1090
[ -f "$SECRETS_ENV" ] && . "$SECRETS_ENV"
cd "$REPO" || abort "cannot enter $REPO"
# The packages of the working checkout's own DerivedData, never a stale one of another path.
packages=''
for dd in "$HOME"/Library/Developer/Xcode/DerivedData/Shiori-*; do
  [ "$(plutil -extract WorkspacePath raw "$dd/info.plist" 2>/dev/null)" = "$WORKING/ios/Shiori.xcodeproj" ] \
    && [ -d "$dd/SourcePackages" ] && packages=$dd/SourcePackages
done
# shellcheck source=../../scripts/ios-lib.sh
. "$REPO/scripts/ios-lib.sh"
IOS_DERIVED_DATA_OVERRIDE=$DD IOS_SOURCE_PACKAGES_OVERRIDE=$packages ios_lib_init
if [ $build = 1 ]; then
  # A worktree takes the gitignored files from the main checkout first (the night clone has
  # them from ssh-entry.sh); the secrets are written after, so this run's passwords win.
  ios_copy_untracked
  secrets=$REPO/ios/Shiori/Shared/E2ESecrets.swift
  [ -n "$E2E_PASSWORD_B" ] || log "warning: no E2E_PASSWORD_B in $SECRETS_ENV: the account flows will fail at sign-in"
  esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
  contents="#if E2E
// Written by ios/e2e/run.sh from $SECRETS_ENV. Gitignored: never commit it.
enum E2ESecrets {
    static let passwords: [String: String] = [
        \"shiori.e2e.a+ios@gmail.com\": \"$(esc "$E2E_PASSWORD_IOS")\",
        \"shiori.e2e.b@gmail.com\": \"$(esc "$E2E_PASSWORD_B")\",
    ]
    static let createdOnDemand: Set<String> = [\"shiori.e2e.a+ios@gmail.com\"]
}
#endif"
  # Rewritten only when it changed: a new time would recompile it and what depends on it.
  if [ "$(cat "$secrets" 2>/dev/null)" != "$contents" ]; then
    (umask 077 && printf '%s\n' "$contents" >"$secrets")
  fi
  [ -f "$REPO/ios/Shiori/GoogleService-Info.plist" ] || abort "ios/Shiori/GoogleService-Info.plist missing (copy it from the main checkout)"
  [ -f "$REPO/ios/Shiori/Shared/Secrets.swift" ] || abort "ios/Shiori/Shared/Secrets.swift missing (copy it from the main checkout)"
  ios_generate_graphql >>"$RUN/build.log" 2>&1 || abort "Apollo code generation failed (see build.log)"
  destination=$(ios_simulator_id) || abort "no simulator named ${SHIORI_SIMULATOR:-iPhone 17}"
  log "building the e2e app (Debug + E2E)"
  build_start=$(date +%s)
  ios_xcodebuild "$RUN/build.log" build -configuration Debug -destination "id=$destination" \
    'SWIFT_ACTIVE_COMPILATION_CONDITIONS=$(inherited) E2E' CODE_SIGN_IDENTITY=-
  build_status=$?
  # ios_xcodebuild clears the EXIT trap it set for the slot: the simulator lock's comes back.
  trap 'rm -rf "$LOCK"' EXIT
  [ $build_status -eq 0 ] || abort "build failed: $(grep -m3 'error:' "$RUN/build.log" | tr '\n' ' ')"
  log "built in $(($(date +%s) - build_start)) s (${IOS_SLOT_WAITED:-0} s of it waiting for the build slot)"
fi
APP=$DD/Build/Products/Debug-iphonesimulator/Shiori.app
[ -d "$APP" ] || abort "no e2e build at $APP (run without --no-build)"

# 3. The simulator: whichever one is booted, else the existing one, booted with DeviceHub open
# (a simulator booted without it has no display and SpringBoard crashes, 2026-11-09 and -12).
udid=$(xcrun simctl list devices booted -j | python3 -c '
import json, sys
for runtime, devices in json.load(sys.stdin)["devices"].items():
    for d in devices:
        if d["state"] == "Booted" and "iPhone" in d["name"]: print(d["udid"]); sys.exit()')
if [ -z "$udid" ]; then
  udid=$(xcrun simctl list devices available -j | python3 -c '
import json, sys
name = sys.argv[1]
for runtime, devices in json.load(sys.stdin)["devices"].items():
    for d in devices:
        if d["name"] == name and d["isAvailable"]: print(d["udid"]); sys.exit()' "$SIMULATOR")
  [ -n "$udid" ] || abort "no simulator named $SIMULATOR: none is created by this script"
  open -g -a "$DEVICE_HUB" || abort "DeviceHub does not open: no GUI session?"
  sleep 3
  xcrun simctl boot "$udid" 2>>"$RUN/run.log" || abort "simulator $udid does not boot"
fi
xcrun simctl bootstatus "$udid" -b >/dev/null 2>&1 || abort "simulator $udid never finished booting"
log "simulator $udid ready"
xcrun simctl install "$udid" "$APP" || abort "install failed"
# The release-alert permission dialog would cover the first screen.
xcrun simctl privacy "$udid" grant notifications "$APP_ID" 2>/dev/null || true
# The scan flow picks the newest photo: the same Bel-Ami cover as Android's, added again every
# run so it is always the newest (a screenshot or another photo first would be read, and paid).
# The app re-encodes it (1000 px, JPEG 0.7) the same way every night, so the server answers from
# its scan cache after the first iOS night: one Gemini scan, once.
xcrun simctl privacy "$udid" grant photos "$APP_ID" 2>/dev/null || true
xcrun simctl addmedia "$udid" "$REPO/android/e2e/assets/cover.jpg" 2>>"$RUN/run.log" \
  || log "the cover could not be added to the photo library: the scan flow will fail"
# Light, French, as Android's run.
xcrun simctl ui "$udid" appearance light 2>/dev/null || true
crashes_before=$(ls ~/Library/Logs/DiagnosticReports/SpringBoard-*.ips 2>/dev/null | wc -l)

# 4. The journeys
# The reset (00-reset) signs the iOS reader in, signing it up when it is gone, only to delete it:
# 90 s every night for a reader the previous night already deleted. It plays only when that
# reader still exists, asked of Firebase Auth the way the app signs in (the app's API key, the
# password read from the env file and sent on stdin, never on a command line): a sign-in that
# works means a failed night left it. No answer either way plays the reset, to be safe.
reader_survived() {
  local key
  key=$(plutil -extract API_KEY raw "$REPO/ios/Shiori/GoogleService-Info.plist" 2>/dev/null) || { echo unknown; return; }
  [ -n "$E2E_PASSWORD_IOS" ] || { echo unknown; return; }
  E2E_PASSWORD_IOS=$E2E_PASSWORD_IOS python3 -c '
import json, os
print(json.dumps({"email": "shiori.e2e.a+ios@gmail.com", "password": os.environ["E2E_PASSWORD_IOS"], "returnSecureToken": False}))' |
    curl -s --max-time 15 -X POST -H 'Content-Type: application/json' -H "X-Ios-Bundle-Identifier: $APP_ID" \
      --data-binary @- "https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=$key" |
    python3 -c '
import json, sys
try:
    answer = json.load(sys.stdin)
except ValueError:
    print("unknown"); sys.exit()
error = answer.get("error", {}).get("message", "")
print("yes" if "localId" in answer else "no" if error in ("EMAIL_NOT_FOUND", "INVALID_LOGIN_CREDENTIALS") else "unknown")'
}
survivor=$(reader_survived)
reset=$([ "$survivor" = no ] && echo 0 || echo 1)
log "iOS reader left by a previous night: $survivor ($([ $reset = 1 ] && echo 'reset played' || echo 'reset skipped'))"
log "Maestro: ${flows[*]}"
maestro --device "$udid" test "${flows[@]}" -e APP_ID=$APP_ID -e RESET=$reset \
  --format junit --output "$RUN/junit.xml" --test-output-dir "$RUN/artifacts" \
  >>"$RUN/maestro.log" 2>&1
status=$?
log "Maestro exit $status"
# A whole night ends with A's deletion, as on Android, whatever the journeys did.
if [ $showcase = 0 ] && [ $explicit_flows = 0 ]; then
  maestro --device "$udid" test "$REPO/ios/e2e/flows/end" -e APP_ID=$APP_ID -e RESET=1 \
    --format junit --output "$RUN/junit-end.xml" --test-output-dir "$RUN/artifacts" \
    >>"$RUN/maestro.log" 2>&1 || status=1
  log "A deleted: exit $status"
fi
crashes_after=$(ls ~/Library/Logs/DiagnosticReports/SpringBoard-*.ips 2>/dev/null | wc -l)
[ "$crashes_after" -gt "$crashes_before" ] && log "warning: SpringBoard crashed during the run"
xcrun simctl terminate "$udid" "$APP_ID" 2>/dev/null

mkdir -p "$E2E_DATA/screens"
find "$RUN/artifacts" -path '*screens/*.png' -exec cp {} "$E2E_DATA/screens/" \; 2>/dev/null

# 5. The report
{
  printf '# E2E iOS — %s\n\n' "$stamp"
  printf -- '- Build: `%s`%s\n- Simulator: %s\n- Verdict: **%s**\n\n' \
    "$(git -C "$REPO" rev-parse --short HEAD)" "$([ -n "$(git -C "$REPO" status --porcelain -- ios server)" ] && echo ' (uncommitted changes)')" \
    "$udid" "$([ $status -eq 0 ] && echo 'all green' || echo 'FAILED')"
  printf '| Flow | Result | Time |\n|---|---|---|\n'
  [ -f "$RUN/junit.xml" ] && python3 - "$RUN"/junit*.xml <<'PY'
import sys, xml.etree.ElementTree as ET
for case in (c for path in sys.argv[1:] for c in ET.parse(path).iter('testcase')):
    failure = case.find('failure') if case.find('failure') is not None else case.find('error')
    result = 'pass' if failure is None else 'FAIL: ' + (failure.get('message') or failure.text or '').strip().splitlines()[0][:160].replace('|', '/')
    print(f"| {case.get('name')} | {result} | {float(case.get('time') or 0):.0f} s |")
PY
  total=$(($(date +%s) - run_start))
  printf '\nTime: %dmin %02ds. Screens: %s\n' $((total / 60)) $((total % 60)) "$E2E_DATA/screens"
  shots=$(find "$RUN/artifacts" -name '*.png' -not -path '*/takeScreenshot/*' 2>/dev/null | sort)
  [ -n "$shots" ] && { printf '\nFailure screenshots:\n'; sed 's/^/- /' <<<"$shots"; }
} >"$RUN/report.md"
cat "$RUN/report.md"

# Fourteen runs kept (BSD head has no negative count).
ls -1d "$E2E_DATA"/runs/20* 2>/dev/null | sort -r | tail -n +15 | xargs rm -rf 2>/dev/null
[ $status -eq 0 ] && exit 0 || exit 1
