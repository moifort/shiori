#!/usr/bin/env bash
# Pulls the compiler errors out of an xcodebuild log, so a failed build says what broke in a
# few lines instead of burying it under thousands.
#
#   scripts/xcode-errors.sh <log>              file:line:col: error: message, then the
#                                              "build commands failed" block
#   scripts/xcode-errors.sh <log> --annotate   the same as GitHub Actions ::error annotations,
#                                              shown at the top of the failed run
#
# GitHub shows ten annotations per step: in --annotate mode the first nine errors, then the
# failed commands with the count of the errors left out.
# Each error is printed once (Swift repeats it in its source excerpt and per architecture).
# Reads a raw log as well as one downloaded from GitHub (timestamped, coloured), so the
# extraction can be tried locally on a real failed run:
#   curl -sL -H "Authorization: Bearer $(gh auth token)" \
#     https://api.github.com/repos/<owner>/<repo>/actions/jobs/<job id>/logs > job.log
set -uo pipefail

log="${1:?usage: xcode-errors.sh <log> [--annotate]}"
mode="${2:-plain}"
[ -f "$log" ] || { echo "xcode-errors: no log at $log" >&2; exit 2; }
root="${GITHUB_WORKSPACE:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"

# Colours and the timestamp GitHub prefixes each line with in a downloaded log go first.
sed -E 's/\x1b\[[0-9;]*m//g; s/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z //' "$log" |
  awk -v mode="$mode" -v root="$root/" -v cap=9 '
    function esc(s) { gsub(/%/, "%25", s); gsub(/\r/, "%0D", s); gsub(/\n/, "%0A", s); return s }
    function prop(s) { s = esc(s); gsub(/:/, "%3A", s); gsub(/,/, "%2C", s); return s }
    # path:line:col: error: message (compiler, linker with a location)
    match($0, /^[^ :][^:]*:[0-9]+:[0-9]+: error: /) {
      head = substr($0, 1, RLENGTH); msg = substr($0, RLENGTH + 1)
      split(head, part, ":"); file = part[1]; line = part[2]; col = part[3]
      key = file ":" line ":" col ":" msg
      if (seen[key]++) next
      errors++
      if (mode == "--annotate" && errors > cap) next
      if (mode == "--annotate") {
        rel = file; if (index(rel, root) == 1) rel = substr(rel, length(root) + 1)
        printf "::error file=%s,line=%s,col=%s,title=%s::%s\n", prop(rel), line, col, prop("Compile error"), esc(msg)
      } else print file ":" line ":" col ": error: " msg
      next
    }
    # error: message with no location (signing, missing file, linker)
    /^(xcodebuild: )?error: / {
      if (seen[$0]++) next
      errors++
      if (mode == "--annotate" && errors > cap) next
      msg = $0; sub(/^(xcodebuild: )?error: /, "", msg)
      if (mode == "--annotate") printf "::error title=%s::%s\n", prop("Build error"), esc(msg)
      else print $0
      next
    }
    /^The following build commands failed:/ { failed = $0; collecting = 1; next }
    # A SwiftCompile line names every file of the batch: cut to what says which step failed.
    collecting {
      cmd = $0; if (length(cmd) > 160) cmd = substr(cmd, 1, 157) "..."
      failed = failed "\n" cmd
      if ($0 ~ /^\([0-9]+ failures?\)/) collecting = 0
      next
    }
    END {
      if (mode == "--annotate" && errors > cap) failed = failed "\n" (errors - cap) " more errors in the log"
      if (failed != "") {
        if (mode == "--annotate") printf "::error title=%s::%s\n", prop("Build commands failed"), esc(failed)
        else print failed
      }
      if (errors == 0 && failed == "" && mode != "--annotate") print "no error line found in the log"
    }
  '
