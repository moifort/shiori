#!/bin/bash
# The nightly end-to-end run of Shiori on the test Pixel, against production.
#
# Runs in the holyclaude container on pi6 (taches/shiori-e2e-android), the Pixel on USB. It
# installs the e2e build of main (application id com.polyforms.shiori.app.e2e, beside the owner's
# own Shiori, which it never opens), wakes the phone, runs every Maestro flow of e2e/android/flows
# with the test account, puts the phone back to sleep and writes a report. No Claude in the loop:
# the routine only reads the report and analyses a failure.
#
# Usage: e2e/android/run.sh [--no-install] [flow.yaml ...]
# Exit: 0 all green, 1 a flow failed, 2 the run could not start (phone, APK, tools).
# Output: $E2E_DATA/runs/<stamp>/ with report.md, junit.xml, maestro.log and the screenshots of
# every failed step; $E2E_DATA/runs/latest points at it.
set -uo pipefail

REPO=$(cd "$(dirname "$0")/../.." && pwd)
APP_ID=com.polyforms.shiori.app.e2e
OWNER_APP=com.polyforms.shiori.app
E2E_DATA=${E2E_DATA:-$HOME/.claude/taches-donnees/shiori-e2e-android}
CATCH_UP_DONE=${CATCH_UP_DONE:-$HOME/.claude/taches-donnees/shiori-android-catch-up/done}
SERIAL=${ANDROID_SERIAL:-48191FDJH0013W}
GH_REPO=moifort/shiori
TOOLS=/opt/outils

export JAVA_HOME=${JAVA_HOME:-$TOOLS/jre21}
export PATH=$TOOLS/android/bin:$TOOLS/maestro/bin:$JAVA_HOME/bin:$PATH
export ANDROID_SERIAL=$SERIAL
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true

install=1
[ "${1:-}" = --no-install ] && { install=0; shift; }
flows=("$@")
[ ${#flows[@]} -eq 0 ] && flows=("$REPO/e2e/android/flows")

stamp=$(date '+%Y-%m-%d_%H%M')
RUN=$E2E_DATA/runs/$stamp
mkdir -p "$RUN"
ln -sfn "$RUN" "$E2E_DATA/runs/latest"
log() { printf '%s %s\n' "$(date '+%H:%M:%S')" "$*" | tee -a "$RUN/run.log"; }
abort() {
  log "ABORT: $*"
  printf '# E2E Android — %s\n\n**Not run**: %s\n' "$stamp" "$*" >"$RUN/report.md"
  exit 2
}

# adb's key lives in the persistent volume: the phone trusts it once, across container rebuilds.
if [ ! -L "$HOME/.android" ]; then
  mkdir -p "$E2E_DATA/android-home"
  rm -rf "$HOME/.android"
  ln -s "$E2E_DATA/android-home" "$HOME/.android"
fi

# 1. The phone
adb start-server >/dev/null 2>&1
state=$(timeout 60 sh -c 'until s=$(adb get-state 2>/dev/null) && [ "$s" = device ]; do sleep 2; done; echo device' || adb get-state 2>&1)
[ "$state" = device ] || abort "Pixel $SERIAL not reachable ($state): check the USB cable and the debugging authorisation"
battery=$(adb shell dumpsys battery | awk -F': ' '/  level/{print $2}' | tr -d '\r')
log "Pixel ready, battery ${battery}%"
[ "${battery:-0}" -ge 15 ] || abort "battery at ${battery}%: below 15 %, the run would not finish"

# 2. The build of main to test: the newest green Build Android run on main keeps it.
catch_up="not finished"
[ -f "$CATCH_UP_DONE" ] && [ "$(head -1 "$CATCH_UP_DONE")" = "$(date '+%Y-%m-%d')" ] && catch_up="finished: $(sed -n 2p "$CATCH_UP_DONE")"
if [ $install -eq 1 ]; then
  run_json=$(gh run list -R $GH_REPO --workflow build-android.yml --branch main --status success \
    --limit 10 --json databaseId,headSha,createdAt) || abort "gh cannot list the Build Android runs"
  apk_run='' apk_sha='' apk_at=''
  for id in $(jq -r '.[].databaseId' <<<"$run_json"); do
    if gh api "repos/$GH_REPO/actions/runs/$id/artifacts" --jq '.artifacts[] | select(.name=="shiori-e2e-apk" and (.expired|not)) | .id' | grep -q .; then
      apk_run=$id
      apk_sha=$(jq -r ".[] | select(.databaseId==$id) | .headSha" <<<"$run_json")
      apk_at=$(jq -r ".[] | select(.databaseId==$id) | .createdAt" <<<"$run_json")
      break
    fi
  done
  [ -n "$apk_run" ] || abort "no shiori-e2e-apk artifact on the last green Build Android runs of main"
  log "APK of main ${apk_sha:0:8} (run $apk_run, $apk_at)"
  if [ "$(cat "$E2E_DATA/installed-sha" 2>/dev/null)" != "$apk_sha" ] || ! adb shell pm path $APP_ID >/dev/null 2>&1; then
    rm -rf "$E2E_DATA/apk" && mkdir -p "$E2E_DATA/apk"
    gh run download "$apk_run" -R $GH_REPO -n shiori-e2e-apk -D "$E2E_DATA/apk" >/dev/null || abort "APK download failed"
    # -r keeps the test account's session; a signature change needs an uninstall, then a new sign-in.
    if ! out=$(adb install -r -d "$E2E_DATA/apk/app-e2e.apk" 2>&1); then
      grep -q INSTALL_FAILED_UPDATE_INCOMPATIBLE <<<"$out" || abort "install failed: $out"
      adb uninstall $APP_ID >/dev/null
      adb install "$E2E_DATA/apk/app-e2e.apk" >/dev/null || abort "install failed after uninstall"
    fi
    echo "$apk_sha" >"$E2E_DATA/installed-sha"
    log "installed"
  fi
else
  apk_sha=$(cat "$E2E_DATA/installed-sha" 2>/dev/null || echo unknown)
fi
adb shell pm path $APP_ID >/dev/null 2>&1 || abort "$APP_ID is not installed"
# The release-alert permission dialog would cover the first screen.
adb shell pm grant $APP_ID android.permission.POST_NOTIFICATIONS 2>/dev/null

# 3. The phone awake for the run only, animations off; everything put back on exit.
anim=$(for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings get global $k | tr -d '\r'; done | paste -sd' ')
restore() {
  set -- $anim
  for k in window_animation_scale transition_animation_scale animator_duration_scale; do
    [ "$1" = null ] && adb shell settings delete global $k >/dev/null || adb shell settings put global $k "$1"
    shift
  done
  adb shell am force-stop $APP_ID
  adb shell svc power stayon false
  adb shell input keyevent KEYCODE_SLEEP
}
trap restore EXIT
adb shell input keyevent KEYCODE_WAKEUP
adb shell svc power stayon usb
adb shell wm dismiss-keyguard
for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $k 0; done

# The cover the scan flow picks from the gallery: always the same bytes, so after the first
# night the server answers from its scan cache (no Gemini call, see e2e/android/README.md).
adb shell mkdir -p /sdcard/Pictures/ShioriE2E
adb push "$REPO/e2e/android/assets/cover.jpg" /sdcard/Pictures/ShioriE2E/cover.jpg >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/Pictures/ShioriE2E/cover.jpg >/dev/null

# 4. The flows
log "Maestro: ${flows[*]}"
maestro --device "$SERIAL" test "${flows[@]}" -e APP_ID=$APP_ID \
  --format junit --output "$RUN/junit.xml" --test-output-dir "$RUN/artifacts" \
  >"$RUN/maestro.log" 2>&1
status=$?
log "Maestro exit $status"

# 5. The report
{
  printf '# E2E Android — %s\n\n' "$stamp"
  printf -- '- APK: main `%s`\n- Android catch-up tonight: %s\n- Battery at start: %s%%\n- Verdict: **%s**\n\n' \
    "${apk_sha:0:8}" "$catch_up" "$battery" "$([ $status -eq 0 ] && echo 'all green' || echo 'FAILED')"
  printf '| Flow | Result | Time |\n|---|---|---|\n'
  if [ -f "$RUN/junit.xml" ]; then
    python3 - "$RUN/junit.xml" <<'PY'
import sys, xml.etree.ElementTree as ET
for case in ET.parse(sys.argv[1]).iter('testcase'):
    failure = case.find('failure') if case.find('failure') is not None else case.find('error')
    result = 'pass' if failure is None else 'FAIL: ' + (failure.get('message') or failure.text or '').strip().splitlines()[0][:160].replace('|', '/')
    print(f"| {case.get('name')} | {result} | {float(case.get('time') or 0):.0f} s |")
PY
  fi
  shots=$(find "$RUN/artifacts" -name '*.png' 2>/dev/null | sort)
  if [ -n "$shots" ]; then
    printf '\nScreenshots:\n'
    sed 's/^/- /' <<<"$shots"
  fi
} >"$RUN/report.md"
cat "$RUN/report.md"

# Fourteen nights kept.
ls -1d "$E2E_DATA"/runs/20* 2>/dev/null | head -n -14 | xargs -r rm -rf
[ $status -eq 0 ] && exit 0 || exit 1
