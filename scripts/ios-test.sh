#!/usr/bin/env bash
# Runs the unit tests. Compiles once (build-for-testing, incremental), then runs what is asked
# without building again: a second run, or another suite, costs the tests alone.
#
#   scripts/ios-test.sh                       every unit test, on the iPhone when it answers,
#                                             else on the simulator
#   scripts/ios-test.sh HomeViewModelTests    one suite, or Suite/test for one test (several allowed)
#   scripts/ios-test.sh --sim […]             on the simulator
#   scripts/ios-test.sh --device […]          on the iPhone, an error when it does not answer
#   scripts/ios-test.sh --rerun […]           the build already made: no compile at all
#
# The compile takes the Mac's build slot, the run on the iPhone its lock (build/ios-device.lock);
# both are released the moment their step ends. The result bundle is build/ios-test.xcresult.
set -uo pipefail

cd "$(dirname "$0")/.."
. scripts/ios-lib.sh
ios_lib_init

where=""
rerun=0
only=()
for argument in "$@"; do
  case "$argument" in
    --sim) where=sim ;;
    --device) where=device ;;
    --rerun) rerun=1 ;;
    -*) sed -n '2,13p' "$0" >&2; exit 2 ;;
    *) only+=("-only-testing:ShioriTests/$argument") ;;
  esac
done
[ ${#only[@]} -eq 0 ] && only=(-only-testing:ShioriTests)

device=""
[ "$where" != sim ] && device=$(ios_device_udid)
if [ "$where" = device ] && [ -z "$device" ]; then
  echo "error: the iPhone does not answer (plugged in, unlocked, trusted?)" >&2
  exit 1
fi
if [ -n "$device" ]; then
  where=device
  build_destination='generic/platform=iOS'
  run_destination="id=$device"
  signing=(-allowProvisioningUpdates)
else
  where=sim
  simulator=$(ios_simulator_id) || { echo "error: no simulator named ${SHIORI_SIMULATOR:-iPhone 17}" >&2; exit 2; }
  build_destination="id=$simulator"
  run_destination="id=$simulator"
  signing=()
fi

log="$WORKTREE/build/ios-test.log"
start=$SECONDS
waited=0
if [ "$rerun" -eq 0 ]; then
  ios_copy_untracked
  ios_generate_graphql || exit 1
  if ! ios_xcodebuild "$log" build-for-testing -destination "$build_destination" \
    ${signing[@]+"${signing[@]}"}; then
    scripts/xcode-errors.sh "$log"
    echo "✗ the tests do not compile ($((SECONDS - start - IOS_SLOT_WAITED)) s, full log: $log)"
    exit 1
  fi
  waited=$IOS_SLOT_WAITED
  echo "    compiled for the $where in $((SECONDS - start - waited)) s" >&2
fi

# The iPhone runs one thing at a time: the lock device-capture.sh takes.
if [ "$where" = device ]; then
  LOCK="$MAIN_CHECKOUT/build/ios-device.lock"
  until mkdir "$LOCK" 2>/dev/null; do
    owner=$(sed -n 's/^pid=//p' "$LOCK/owner" 2>/dev/null)
    age=$(($(date +%s) - $(stat -f %m "$LOCK" 2>/dev/null || date +%s)))
    if { [ -n "$owner" ] && ! kill -0 "$owner" 2>/dev/null; } || { [ -z "$owner" ] && [ "$age" -gt 30 ]; }; then
      rm -rf "$LOCK"
      continue
    fi
    sleep 5
  done
  printf 'pid=%s\nworktree=%s\nstarted=%s\nscreen=unit tests\n' \
    "$$" "$WORKTREE" "$(date '+%Y-%m-%d %H:%M:%S')" >"$LOCK/owner"
  trap 'rm -rf "$LOCK"' EXIT
fi

bundle="$WORKTREE/build/ios-test.xcresult"
rm -rf "$bundle"
run_start=$SECONDS
xcodebuild test-without-building -project "$IOS_PROJECT" -scheme "$IOS_SCHEME" \
  ${IOS_LOCATION[@]+"${IOS_LOCATION[@]}"} -destination "$run_destination" \
  "${only[@]}" -resultBundlePath "$bundle" "${IOS_SETTINGS[@]}" >>"$log" 2>&1
status=$?

xcrun xcresulttool get test-results summary --path "$bundle" 2>/dev/null | python3 -c '
import json, sys
try:
    summary = json.load(sys.stdin)
except Exception:
    sys.exit(0)
print("    %s passed, %s failed, %s skipped" % (summary.get("passedTests"), summary.get("failedTests"), summary.get("skippedTests")))
for failure in summary.get("testFailures", [])[:20]:
    print("    ✗ %s: %s" % (failure.get("testName"), (failure.get("failureText") or "").splitlines()[0][:200]))
'
if [ "$status" -ne 0 ]; then
  echo "✗ tests failed on the $where (run $((SECONDS - run_start)) s, log: $log, results: $bundle)"
  exit 1
fi
echo "✓ tests pass on the $where (run $((SECONDS - run_start)) s, $((SECONDS - start - waited)) s in all, ${waited} s waiting for the slot)"
