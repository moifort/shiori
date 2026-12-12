# Where the night's video shows something other than the app: the phone's system pickers (the
# photo picker, the file picker, Google's account chooser), which list the phone's own photos,
# files and accounts, the launcher before the first flow, and the monkey, which can open any of
# them. Those stretches are blacked out before the video is kept.
#
# Reads Maestro's commands.json of every flow of a run (each command's timestamp, on this host's
# clock) and prints one ffmpeg drawbox "enable" expression, or nothing when nothing is masked, and
# writes masks.txt beside it: one "start end what" line per stretch, in seconds of the video.
#
# The first and surest source is focus.log, written by run.sh while it films: the window that had
# the focus, about every half second. Every stretch where it is not the e2e app's is masked, from
# the last sample that was the app's. Maestro's timestamps (the pickers below) add to it, and
# alone stand in for a night filmed without the log.
#
#   python3 video-masks.py <run dir> <recording start, epoch s> <monkey start, epoch s or ''> <app id>
import glob, json, os, re, sys

run, start, monkey = sys.argv[1], float(sys.argv[2]), sys.argv[3]
app = sys.argv[4] if len(sys.argv) > 4 else "com.polyforms.shiori.app.e2e"
MARGIN = 2.0

# A picker opens on the first tap and closes on the second; the command after the second (the
# app's own screen waited for) bounds the stretch. A flow that fails in between is masked to its end.
PICKERS = [
    ('photo picker', r'^Choisir une photo$', r'^OK$'),
    ('file picker', r'^Importer ma bibliothèque$', r'^goodreads-e2e\.csv$'),
    ('Google account chooser', r'^Continuer avec Google$', None),
]


def selector_text(command):
    tap = command.get('command', {}).get('tapOnElement') or {}
    return (tap.get('selector') or {}).get('textRegex')


def ends(command):
    meta = command['metadata']
    return (meta['timestamp'] + (meta.get('duration') or 0)) / 1000


masks = []
first_flow = None
for path in glob.glob(os.path.join(run, 'artifacts', '*', '*', 'commands.json')):
    commands = [c for c in json.load(open(path)) if c.get('metadata', {}).get('timestamp')]
    commands.sort(key=lambda c: c['metadata']['timestamp'])
    if not commands:
        continue
    flow_start = commands[0]['metadata']['timestamp'] / 1000
    first_flow = flow_start if first_flow is None else min(first_flow, flow_start)
    for what, opener, closer in PICKERS:
        for i, command in enumerate(commands):
            text = selector_text(command)
            if not text or not re.search(opener, text):
                continue
            later = commands[i + 1:]
            taps = [j for j, c in enumerate(later) if 'tapOnElement' in c.get('command', {})]
            if closer:
                taps = [j for j in taps if re.search(closer, selector_text(later[j]) or '')]
            if taps:
                after = later[taps[0] + 1:taps[0] + 2] or later[taps[0]:taps[0] + 1]
                until = ends(after[0])
            else:
                until = ends(commands[-1])
            masks.append((command['metadata']['timestamp'] / 1000, until, what))

# focus.log: "<epoch s> <window>}", the window "com.example/.Activity}", "NotificationShade}",
# "PopupWindow:1a2b}" or "null}". A popup or no focus (a transition) keeps the state before it.
focus_path = os.path.join(run, 'focus.log')
if os.path.exists(focus_path):
    samples = []
    for line in open(focus_path):
        parts = line.split(' ', 1)
        if len(parts) == 2:
            try:
                samples.append((float(parts[0]), parts[1].strip().rstrip('}')))
            except ValueError:
                pass
    foreign, since, last_app, what = False, None, start, ''
    for t, window in samples:
        if window.startswith(app):
            if foreign:
                masks.append((since, t, 'not the app: ' + what))
                foreign = False
            last_app = t
        elif window in ('', 'null') or window.startswith('PopupWindow'):
            continue
        elif not foreign:
            foreign, since, what = True, last_app, window.split('/')[0]
    if foreign:
        masks.append((since, float('inf'), 'not the app: ' + what))

if first_flow is not None:
    masks.append((start, first_flow, 'launcher'))
if monkey:
    masks.append((float(monkey), float('inf'), 'monkey'))

spans = sorted((max(0.0, a - start - MARGIN), b - start + MARGIN, what) for a, b, what in masks)
merged = []
for a, b, what in spans:
    if merged and a <= merged[-1][1]:
        merged[-1] = (merged[-1][0], max(merged[-1][1], b), merged[-1][2] + ', ' + what)
    else:
        merged.append((a, b, what))

with open(os.path.join(run, 'masks.txt'), 'w') as out:
    for a, b, what in merged:
        out.write(f'{a:.1f} {"end" if b == float("inf") else f"{b:.1f}"} {what}\n')
if merged:
    print('+'.join(f'between(t\\,{a:.1f}\\,{"1e9" if b == float("inf") else f"{b:.1f}"})' for a, b, _ in merged))
