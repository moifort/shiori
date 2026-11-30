#!/bin/sh
# Development helper: copy e2e/android to the holyclaude container on pi6 (/tmp/e2e-dev) and run
# the flows given, with the dev runner (no install, no report). Usage: sync.sh [flow.yaml ...]
set -e
cd "$(dirname "$0")"
COPYFILE_DISABLE=1 tar czf - flows assets | ssh pi6 'docker exec -i -u claude holyclaude sh -c "rm -rf /tmp/e2e-dev && mkdir -p /tmp/e2e-dev && tar xzf - -C /tmp/e2e-dev"'
for f in "$@"; do
  ssh pi6 "docker exec -u claude holyclaude /home/claude/bin/mt /tmp/e2e-dev/flows/$f"
done
