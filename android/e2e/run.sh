#!/bin/bash
# The nightly end-to-end run of Shiori on the test Pixel, against production.
#
# Runs in the holyclaude container on pi6 (taches/shiori-e2e-android), the Pixel on USB. It
# installs the e2e build of main (application id com.polyforms.shiori.app.e2e, beside the owner's
# own Shiori, which it never opens), wakes the phone, runs every Maestro flow of android/e2e/flows
# with the test account, puts the phone back to sleep and writes a report. No Claude in the loop:
# the routine only reads the report and analyses a failure.
#
# Usage: android/e2e/run.sh [--no-install] [flow.yaml ...]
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
full_run=$([ $# -eq 0 ] && echo 1 || echo 0)
[ ${#flows[@]} -eq 0 ] && flows=("$REPO/android/e2e/flows")

stamp=$(date '+%Y-%m-%d_%H%M')
# A whole night goes to runs/ and is what runs/latest points at; a run of chosen flows (a retry,
# a flow being written) goes to runs/partial/, so it never pushes a night out of the fourteen kept
# nor moves runs/latest.
if [ "$full_run" = 1 ]; then
  RUN=$E2E_DATA/runs/$stamp
  mkdir -p "$RUN"
  ln -sfn "$RUN" "$E2E_DATA/runs/latest"
else
  RUN=$E2E_DATA/runs/partial/$stamp
  mkdir -p "$RUN"
fi
log() { printf '%s %s\n' "$(date '+%H:%M:%S')" "$*" | tee -a "$RUN/run.log"; }
# Where the night's time goes: each phase's length, for the report.
run_start=$(date +%s)
phase_start=$run_start
phases=()
phase_done() { # <label>: the time since the previous phase ended, kept for the report
  local now; now=$(date +%s)
  phases+=("$1|$((now - phase_start))")
  phase_start=$now
}
duration() { printf '%dmin %02ds' $(($1 / 60)) $(($1 % 60)); }
abort() {
  log "ABORT: $*"
  printf '# E2E Android — %s\n\n**Not run**: %s\n' "$stamp" "$*" >"$RUN/report.md"
  exit 2
}

# 0. The phone to this run alone. A Mac session may hold it through remote-adb.sh (its relay takes
# the same lock); wait for it a quarter of an hour, then take the phone back from a session left
# open for two hours or more, else skip the night. The lock is fd 9: every adb and Maestro call
# closes it, so an adb server this run starts never inherits it and holds the phone forever.
LOCK=$E2E_DATA/phone.lock
HOLDER=$E2E_DATA/phone.holder
adb() { command adb "$@" 9>&-; }
exec 9>>"$LOCK"
if ! flock -n 9; then
  held=$(cat "$HOLDER" 2>/dev/null)
  log "phone held by a Mac session ($held): waiting 15 min at most"
  if ! flock -w 900 9; then
    held=$(cat "$HOLDER" 2>/dev/null)
    since=$(sed -n 's/.*since=\([0-9]*\).*/\1/p' <<<"$held")
    pid=$(sed -n 's/.*pid=\([0-9]*\).*/\1/p' <<<"$held")
    if [ -n "$since" ] && [ $(($(date +%s) - since)) -ge 7200 ] && [ -n "$pid" ] && kill "$pid" 2>/dev/null && flock -w 30 9; then
      log "phone taken back from a Mac session left open ($held)"
    else
      abort "the phone is in use by a Mac session ($held): run again once it is given back (remote-adb.sh down)"
    fi
  fi
fi
printf 'who=night-run since=%s pid=%s\n' "$(date +%s)" $$ >"$HOLDER"

# adb's key lives in the persistent volume: the phone trusts it once, across container rebuilds.
if [ ! -L "$HOME/.android" ]; then
  mkdir -p "$E2E_DATA/android-home"
  rm -rf "$HOME/.android"
  ln -s "$E2E_DATA/android-home" "$HOME/.android"
fi

# 1. The phone
adb start-server >/dev/null 2>&1
state=$(timeout 60 sh -c 'until s=$(adb get-state 2>/dev/null) && [ "$s" = device ]; do sleep 2; done; echo device' 9>&- || adb get-state 2>&1)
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
phase_done "Phone and install"
# The release-alert permission dialog would cover the first screen.
adb shell pm grant $APP_ID android.permission.POST_NOTIFICATIONS 2>/dev/null

# The video: one recording of a whole night, from A's sign-up to its deletion, so a session can
# watch the journey as a reader lives it and look for what the assertions do not see (layout,
# wording, a spinner that lingers). The phone records itself (screenrecord, no limit since
# Android 14), at half its resolution and 1 Mbit/s: an hour weighs 450 MB at most, far less
# when the screen rests. Stopped by SIGINT, which writes the file's index; a killed recorder
# leaves a file no player opens. Kept as journey.mp4 beside the report, for the last
# $VIDEO_NIGHTS nights only: pi6's card has little room.
VIDEO_ON_PHONE=/sdcard/e2e-journey.mp4
VIDEO_NIGHTS=3
video_start=''
#
# Only the e2e app may show in it: the owner's notifications never. For the run, Do Not Disturb
# silences everything (no heads-up over the app), the status bar shows no notification icon and
# its shade cannot be pulled down (a Maestro swipe or a monkey gesture from the top edge would
# otherwise open it on whatever the phone received); all three are put back on exit, whatever
# happened. When the phone refuses any of them, nothing is filmed.
zen_before=''
privacy_on() {
  zen_before=$(adb shell settings get global zen_mode | tr -d '\r')
  adb shell cmd notification set_dnd none >/dev/null 2>&1 &&
    adb shell cmd statusbar send-disable-flag statusbar-expansion notification-icons notification-peek >/dev/null 2>&1 &&
    [ "$(adb shell settings get global zen_mode | tr -d '\r')" = 2 ]
}
privacy_off() {
  [ -n "$zen_before" ] || return 0
  adb shell cmd statusbar send-disable-flag none >/dev/null 2>&1
  case $zen_before in
    1) adb shell cmd notification set_dnd priority ;;
    2) adb shell cmd notification set_dnd none ;;
    3) adb shell cmd notification set_dnd alarms ;;
    *) adb shell cmd notification set_dnd off ;;
  esac >/dev/null 2>&1
  zen_before=''
}
record_start() {
  if ! privacy_on; then
    log "warning: Do Not Disturb or the status bar lock refused, no video tonight (the owner's notifications could show)"
    privacy_off
    return 0
  fi
  # The launcher, not whatever app was left in front: clearing the e2e app (an account switch)
  # would otherwise uncover that app in the film.
  adb shell input keyevent KEYCODE_HOME
  adb shell rm -f "$VIDEO_ON_PHONE"
  adb shell "nohup screenrecord --time-limit 0 --size 540x1200 --bit-rate 1M $VIDEO_ON_PHONE >/dev/null 2>&1 &"
  # The host's clock, which Maestro's command timestamps use too: chapters are placed with it.
  video_start=$(date +%s.%N)
  sleep 1
  if adb shell pidof screenrecord >/dev/null; then
    log "recording the journey"
    # Which window has the focus, about every half second, for as long as it films: whatever is
    # not the e2e app (the launcher, a system picker, the shade, the share sheet) is blacked out
    # before the film is kept (video-masks.py).
    touch "$RUN/.filming"
    ( while [ -e "$RUN/.filming" ]; do
        focus=$(adb shell dumpsys window 2>/dev/null | grep -m1 mCurrentFocus | tr -d '\r')
        printf '%s %s\n' "$(date +%s.%N)" "${focus##* }"
        sleep 0.2
      done >"$RUN/focus.log" ) &
    focus_pid=$!
  else
    log "warning: screenrecord did not start, no video tonight"
    video_start=''
    privacy_off
  fi
}
record_stop() {
  [ -n "$video_start" ] || return 0
  adb shell pkill -INT screenrecord
  rm -f "$RUN/.filming"
  [ -n "${focus_pid:-}" ] && wait "$focus_pid" 2>/dev/null
  local waited=0
  while adb shell pidof screenrecord >/dev/null && [ $waited -lt 30 ]; do sleep 1; waited=$((waited + 1)); done
  adb pull "$VIDEO_ON_PHONE" "$RUN/journey-raw.mp4" >/dev/null 2>&1 || log "warning: the video could not be pulled"
  adb shell rm -f "$VIDEO_ON_PHONE"
  recorded_from=$video_start
  video_start=''
  privacy_off
}

# 3. The phone awake for the run only, animations off; everything put back on exit.
anim=$(for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings get global $k | tr -d '\r'; done | paste -sd' ')
# Held upright: the phone lies on a desk with auto-rotate on, and on 2026-12-12 it turned to
# landscape mid-run and failed the offline flow.
rotation=$(adb shell settings get system accelerometer_rotation | tr -d '\r')
restore() {
  record_stop
  privacy_off
  set -- $anim
  for k in window_animation_scale transition_animation_scale animator_duration_scale; do
    [ "$1" = null ] && adb shell settings delete global $k >/dev/null || adb shell settings put global $k "$1"
    shift
  done
  adb shell settings put system accelerometer_rotation "${rotation:-1}"
  # The offline flow's airplane mode, whatever became of the flow: never a phone offline all night.
  adb shell cmd connectivity airplane-mode disable
  adb shell svc wifi enable
  adb shell am force-stop $APP_ID
  adb shell svc power stayon false
  adb shell input keyevent KEYCODE_SLEEP
}
trap restore EXIT
# A night that died in the offline flow may have left airplane mode on.
adb shell cmd connectivity airplane-mode disable
adb shell svc wifi enable
adb shell input keyevent KEYCODE_WAKEUP
adb shell svc power stayon usb
adb shell wm dismiss-keyguard
for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $k 0; done
adb shell settings put system accelerometer_rotation 0
adb shell settings put system user_rotation 0

# The cover the scan flow picks from the gallery: always the same bytes, so after the first
# night the server answers from its scan cache (no Gemini call, see android/e2e/README.md).
# The picker shows the newest photo first, by date taken or else by date modified; the cover
# has no date taken and `adb push` keeps the file's own date, so it is touched to now. A
# checkout older than any picture on the phone (a monkey screenshot of 2026-12-01) made the
# picker hand that screenshot to the scan, a paid call, on 2026-12-02.
adb shell mkdir -p /sdcard/Pictures/ShioriE2E
adb push "$REPO/android/e2e/assets/cover.jpg" /sdcard/Pictures/ShioriE2E/cover.jpg >/dev/null
adb shell touch /sdcard/Pictures/ShioriE2E/cover.jpg
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/Pictures/ShioriE2E/cover.jpg >/dev/null
# The Goodreads export the import flow picks (150 lines, reviews and notes emptied), kept on
# pi6 only: the repository is public.
[ -f "$E2E_DATA/goodreads-e2e.csv" ] || abort "missing $E2E_DATA/goodreads-e2e.csv"
adb push "$E2E_DATA/goodreads-e2e.csv" /sdcard/Download/goodreads-e2e.csv >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE \
  -d file:///sdcard/Download/goodreads-e2e.csv >/dev/null

run_maestro() { # <junit> <flows...>
  local junit=$1; shift
  maestro --device "$SERIAL" test "$@" -e APP_ID=$APP_ID \
    --format junit --output "$RUN/$junit" --test-output-dir "$RUN/artifacts" \
    >>"$RUN/maestro.log" 2>&1 9>&-
}

# A flow of flows/links/ starts from a link the app is handed, as a tapped invitation would be:
# its "# link:" line is sent by adb to the e2e app alone (the owner's Shiori answers the same
# links, so the package is always named), then the flow plays.
run_link_flow() { # <flow.yaml>
  local flow=$1 link
  link=$(sed -n 's/^# link: //p' "$flow" | head -1)
  [ -n "$link" ] || { log "no '# link:' line in $flow"; return 1; }
  log "link: $link → $APP_ID, then $(basename "$flow")"
  adb shell am start -W -a android.intent.action.VIEW -d "'$link'" $APP_ID >>"$RUN/maestro.log" 2>&1
  run_maestro "junit-link-$(basename "$flow" .yaml).xml" "$flow"
}

# 4. The journeys (flows/, ordered by flows/config.yaml; flows/links/ after them, A still
# signed in), the monkey on A, then A's deletion.
status=0
[ "$full_run" = 1 ] && record_start
plain=()
for flow in "${flows[@]}"; do
  if [[ $flow == */links/*.yaml ]]; then
    run_link_flow "$flow" || status=1
  else
    plain+=("$flow")
  fi
done
if [ ${#plain[@]} -gt 0 ]; then
  log "Maestro: ${plain[*]}"
  run_maestro junit.xml "${plain[@]}"
  status=$(( status || $? ))
fi
if [ "$full_run" = 1 ]; then
  for flow in "$REPO"/android/e2e/flows/links/*.yaml; do
    [ -e "$flow" ] && { run_link_flow "$flow" || status=1; }
  done
fi
log "Maestro exit $status"
phase_done "Journeys"

monkey_status=0
if [ "$full_run" = 1 ]; then
  # Random taps, swipes and back presses inside the e2e app only, system keys off, camera
  # revoked (no paid scan by accident); the seed is the date, so a crash replays.
  seed=$(date +%Y%m%d)
  adb shell pm revoke $APP_ID android.permission.CAMERA 2>/dev/null
  adb logcat -c
  log "monkey: 3000 events, seed $seed"
  monkey_from=$(date +%s.%N)
  adb shell touch /sdcard/Download/.e2e-monkey-start
  adb shell monkey -p $APP_ID -s "$seed" --throttle 150 --pct-syskeys 0 --pct-appswitch 0 \
    -v 3000 >"$RUN/monkey.log" 2>&1
  # A random gesture can take a system screenshot: it would become the gallery's newest photo,
  # which the scan flow picks, and the next night would pay to read it. Every picture the monkey
  # left is deleted.
  for f in $(adb shell "find /sdcard/Pictures /sdcard/DCIM -type f -newer /sdcard/Download/.e2e-monkey-start 2>/dev/null" | tr -d '\r'); do
    log "monkey left $f: deleted"
    adb shell rm -f "$f"
    adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d "file://$f" >/dev/null
  done
  if grep -qE "// CRASH|// NOT RESPONDING|ANR in" "$RUN/monkey.log"; then
    monkey_status=1
    adb logcat -d -b crash >"$RUN/monkey-crash.log" 2>&1
    adb exec-out screencap -p >"$RUN/monkey-crash.png"
  fi
  log "monkey exit $monkey_status"
  phase_done "Monkey"
  # A's deletion needs the network: online again, whatever the offline flow left.
  adb shell cmd connectivity airplane-mode disable
  adb shell svc wifi enable
  run_maestro junit-end.xml "$REPO/android/e2e/flows/end"
  end_status=$?
  record_stop
  phase_done "Deletion of A"
  [ $end_status -ne 0 ] && status=1
  [ $monkey_status -ne 0 ] && status=1
fi

# The video's chapters: where each flow starts in it (Maestro's own timestamp of the flow's first
# command, on this host's clock), written into the file for a player's chapter menu and into the
# report for a session that jumps to a flow.
video_report=''
if [ -s "$RUN/journey-raw.mp4" ]; then
  length=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$RUN/journey-raw.mp4" 2>/dev/null)
  video_report=$(python3 - "$RUN" "$recorded_from" "${monkey_from:-}" "${length:-0}" <<'PY'
import glob, json, os, sys
run, start, monkey, length = sys.argv[1], float(sys.argv[2]), sys.argv[3], float(sys.argv[4] or 0)
chapters = []
for path in glob.glob(os.path.join(run, 'artifacts', '*', '*', 'commands.json')):
    stamps = [c['metadata']['timestamp'] for c in json.load(open(path)) if c.get('metadata', {}).get('timestamp')]
    if stamps:
        chapters.append((min(stamps) / 1000 - start, os.path.basename(os.path.dirname(path))))
if monkey:
    chapters.append((float(monkey) - start, 'Monkey'))
chapters = sorted((max(0, t), name) for t, name in chapters)
with open(os.path.join(run, 'chapters.txt'), 'w') as meta:
    meta.write(';FFMETADATA1\n')
    for i, (t, name) in enumerate(chapters):
        # The last chapter ends with the video: a later end would lengthen the file.
        end = chapters[i + 1][0] if i + 1 < len(chapters) else max(length, t + 1)
        meta.write(f'[CHAPTER]\nTIMEBASE=1/1000\nSTART={int(t * 1000)}\nEND={int(end * 1000)}\ntitle={name}\n')
for t, name in chapters:
    print(f'| {int(t // 3600)}:{int(t % 3600 // 60):02d}:{int(t % 60):02d} | {name} |')
PY
)
  # The system pickers, the launcher and the monkey are blacked out (video-masks.py): they show
  # the phone's own photos, files and accounts. That re-encodes the film, about half an hour on
  # the Pi, after the phone is released. A film that cannot be masked is not kept: only the
  # masked copy ever has a path.
  masks=$(python3 "$REPO/android/e2e/video-masks.py" "$RUN" "$recorded_from" "${monkey_from:-}" "$APP_ID")
  log "video: masking $(wc -l <"$RUN/masks.txt" 2>/dev/null || echo 0) stretches"
  if [ -n "$masks" ] && command -v ffmpeg >/dev/null && nice ffmpeg -v error -y \
      -i "$RUN/journey-raw.mp4" -i "$RUN/chapters.txt" -map 0:v -map_chapters 1 \
      -vf "drawbox=enable='$masks':x=0:y=0:w=iw:h=ih:color=black:t=fill" -fps_mode passthrough \
      -c:v libx264 -preset superfast -crf 32 -movflags +faststart "$RUN/journey.mp4" 2>>"$RUN/run.log"; then
    log "video: masked"
  else
    log "warning: the video could not be masked, so it is not kept"
    rm -f "$RUN/journey.mp4"
  fi
  rm -f "$RUN/journey-raw.mp4"
fi

# The screenshot library: every screen the journeys captured, one file per screen, replaced
# each night (never piled up night after night). A partial run only refreshes the screens it took.
[ "$full_run" = 1 ] && rm -rf "$E2E_DATA/screens"
mkdir -p "$E2E_DATA/screens"
find "$RUN/artifacts" -path '*/takeScreenshot/screens/*.png' -exec cp {} "$E2E_DATA/screens/" \;

# 5. The report
{
  printf '# E2E Android — %s\n\n' "$stamp"
  printf -- '- APK: main `%s`\n- Android catch-up tonight: %s\n- Battery at start: %s%%\n- Verdict: **%s**\n\n' \
    "${apk_sha:0:8}" "$catch_up" "$battery" "$([ $status -eq 0 ] && echo 'all green' || echo 'FAILED')"
  printf '| Flow | Result | Time |\n|---|---|---|\n'
  junits=$(ls "$RUN"/junit.xml "$RUN"/junit-link-*.xml "$RUN"/junit-end.xml 2>/dev/null)
  if [ -n "$junits" ]; then
    # shellcheck disable=SC2086 # one path per line, none with a space
    python3 - $junits <<'PY'
import sys, xml.etree.ElementTree as ET
for case in (c for path in sys.argv[1:] for c in ET.parse(path).iter('testcase')):
    failure = case.find('failure') if case.find('failure') is not None else case.find('error')
    result = 'pass' if failure is None else 'FAIL: ' + (failure.get('message') or failure.text or '').strip().splitlines()[0][:160].replace('|', '/')
    print(f"| {case.get('name')} | {result} | {float(case.get('time') or 0):.0f} s |")
PY
  fi
  if [ "$full_run" = 1 ]; then
    printf '| Monkey (3000 events, seed %s) | %s | |\n' "$seed" "$([ $monkey_status -eq 0 ] && echo pass || echo 'FAIL: crash or ANR, see monkey-crash.log')"
  fi
  total=$(( $(date +%s) - run_start ))
  printf '\n## Time\n\n- Started %s, ended %s: **%s** in all\n' \
    "$(date -d "@$run_start" '+%H:%M' 2>/dev/null || date -r "$run_start" '+%H:%M')" "$(date '+%H:%M')" "$(duration $total)"
  for p in "${phases[@]}"; do printf -- '- %s: %s\n' "${p%%|*}" "$(duration "${p##*|}")"; done
  if [ -f "$RUN/journey.mp4" ]; then
    printf '\n## Video\n\n`%s` (%s MB, %s), from the first flow to A'"'"'s deletion. Each flow starts at:\n\n| At | Flow |\n|---|---|\n%s\n' \
      "$RUN/journey.mp4" "$(( $(wc -c <"$RUN/journey.mp4") / 1000000 ))" \
      "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$RUN/journey.mp4" 2>/dev/null | awk '{printf "%dmin %02ds", $1/60, $1%60}')" \
      "$video_report"
    printf '\nBlacked out (seconds of the video: the phone'"'"'s own pickers, launcher and monkey):\n\n```\n%s\n```\n' \
      "$(cat "$RUN/masks.txt")"
  fi
  printf '\nScreens captured: %s (in %s)\n' "$(ls "$E2E_DATA/screens" | wc -l)" "$E2E_DATA/screens"
  # The failures' own screenshots, taken by Maestro where a step failed.
  shots=$(find "$RUN/artifacts" -name '*.png' -not -path '*/takeScreenshot/*' 2>/dev/null | sort)
  if [ -n "$shots" ]; then
    printf '\nFailure screenshots:\n'
    sed 's/^/- /' <<<"$shots"
  fi
} >"$RUN/report.md"
cat "$RUN/report.md"

# Fourteen nights kept, and the partial runs of the last three days; the videos of the last
# $VIDEO_NIGHTS nights only.
ls -1d "$E2E_DATA"/runs/20* 2>/dev/null | head -n -$VIDEO_NIGHTS | while read -r night; do rm -f "$night/journey.mp4"; done
ls -1d "$E2E_DATA"/runs/20* 2>/dev/null | head -n -14 | xargs -r rm -rf
find "$E2E_DATA/runs/partial" -mindepth 1 -maxdepth 1 -type d -mtime +3 -exec rm -rf {} + 2>/dev/null
[ $status -eq 0 ] && exit 0 || exit 1
