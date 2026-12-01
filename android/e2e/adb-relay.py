# The phone side of remote-adb.sh: runs in the holyclaude container on pi6 for as long as a Mac
# session uses the test Pixel, sent by remote-adb.sh itself (base64 on the command line), so the
# pi6 checkout's version never matters.
#
# It takes the phone lock the nightly run.sh takes (flock on $E2E_DATA/phone.lock, non-blocking:
# a busy phone is refused, never waited for), writes who holds it in phone.holder, and relays the
# container's adb server (127.0.0.1:5037, never restarted) on the docker bridge address, where
# only pi6 itself reaches it: the Mac comes in through an SSH tunnel, nothing is published on the
# network. It stops, releasing the lock, when its stdin closes (the SSH session ended), on
# SIGTERM, or after --hours at most, so a forgotten session never holds the phone for long.
import argparse
import fcntl
import os
import select
import signal
import socket
import subprocess
import sys
import threading
import time

parser = argparse.ArgumentParser()
parser.add_argument('marker')  # e2e-adb-relay: what `pkill -f` finds
parser.add_argument('--label', required=True)
parser.add_argument('--bind', required=True)
parser.add_argument('--port', type=int, default=15037)
parser.add_argument('--hours', type=float, default=4)
args = parser.parse_args()

data = os.environ.get('E2E_DATA', '/home/claude/.claude/taches-donnees/shiori-e2e-android')
adb = '/opt/outils/android/bin/adb'
os.makedirs(data, exist_ok=True)
lock = open(os.path.join(data, 'phone.lock'), 'a')
holder_path = os.path.join(data, 'phone.holder')
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    try:
        holder = open(holder_path).read().strip()
    except OSError:
        holder = 'unknown'
    print(f'busy {holder}', flush=True)
    sys.exit(75)
night_run = r'^(/bin/)?(ba)?sh \S*e2e/(android/)?run\.sh'
if subprocess.run(['pgrep', '-f', night_run], capture_output=True).returncode == 0:
    # A run.sh older than the lock (an origin/main without it) holds the phone all the same. The
    # pattern wants the shell running the script: the nightly Claude session's own command line
    # quotes the script's path in its prompt.
    print('busy who=night-run (no lock) since=? pid=?', flush=True)
    sys.exit(75)
with open(holder_path, 'w') as f:
    f.write(f'who={args.label} since={int(time.time())} pid={os.getpid()}\n')

subprocess.run([adb, 'start-server'], capture_output=True)
server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
server.bind((args.bind, args.port))
server.listen(16)


def pump(source, target):
    try:
        while chunk := source.recv(65536):
            target.sendall(chunk)
    except OSError:
        pass
    for s in (source, target):
        try:
            s.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


def accept():
    while True:
        client, _ = server.accept()
        try:
            upstream = socket.create_connection(('127.0.0.1', 5037))
        except OSError:
            client.close()
            continue
        for a, b in ((client, upstream), (upstream, client)):
            threading.Thread(target=pump, args=(a, b), daemon=True).start()


def stop(*_):
    try:
        os.remove(holder_path)
    except OSError:
        pass
    os._exit(0)


signal.signal(signal.SIGTERM, stop)
signal.signal(signal.SIGHUP, stop)
threading.Thread(target=accept, daemon=True).start()
print(f'ready {args.bind}:{args.port}', flush=True)

deadline = time.time() + args.hours * 3600
while (left := deadline - time.time()) > 0:
    readable, _, _ = select.select([sys.stdin], [], [], min(left, 60))
    if readable and not os.read(sys.stdin.fileno(), 4096):
        break  # the SSH session is gone
stop()
