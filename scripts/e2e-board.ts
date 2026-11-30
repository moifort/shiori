// Prepares the "Captures E2E Android" section of the Shiori Board from the nightly Android E2E run.
//
//   bun scripts/e2e-board.ts            fetch the screens from pi6, stop if unchanged, else build
//   bun scripts/e2e-board.ts --force    build even if the screens did not change
//   bun scripts/e2e-board.ts --commit   record the last build as published (after the Artifact publish)
//
// Prints one status line: UNREACHABLE, UNCHANGED, CHANGED <publish.json> or COMMITTED.
// Publishing itself needs the Artifact tool, so it is done by Claude (the Mac scheduled task
// `shiori-e2e-board`) from publish.json: see docs/board.md, "Captures E2E Android".
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { $ } from 'bun'

// Always the main checkout's build/ (gitignored), even when run from a worktree, so the state
// survives worktrees and the publish root sits inside the scheduled task's working directory.
const commonDir = (await $`git -C ${import.meta.dir} rev-parse --git-common-dir`.text()).trim()
const home = join(dirname(resolve(import.meta.dir, commonDir)), 'build/e2e-board')
const root = join(home, 'root')
const imagesDir = join(root, 'project/e2e-android')
const artboard = 'E2E-Android.dc.html'
const statePath = join(home, 'state.json')
const pendingPath = join(home, 'pending.json')
const publishPath = join(home, 'publish.json')
const remote = '/home/claude/.claude/taches-donnees/shiori-e2e-android/screens'

// Layout on the board's page "App", under its lowest row (y 31043 on 2026-11-30).
const origin = { x: 0, y: 31800 }
const columns = 8
const cell = 402
const gap = 60
const pad = 80
const header = 160
const caption = 48
// The board holds at most 512 files and is nearly full: every screen goes into ONE sprite,
// cut into tiles by background-position, so a run adds or removes no file.
const tileWidth = 540
const tileHeight = 1200
const sprite = 'e2e-android/screens.jpg'

type State = { hash: string }

const readJson = <T>(path: string): T | undefined =>
  existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : undefined

if (process.argv.includes('--commit')) {
  const pending = readJson<State>(pendingPath)
  if (!pending) throw new Error('nothing to commit: no pending build')
  writeFileSync(statePath, JSON.stringify(pending, null, 2))
  rmSync(pendingPath)
  console.log('COMMITTED')
  process.exit(0)
}

mkdirSync(home, { recursive: true })
const download = join(home, 'download')
rmSync(download, { recursive: true, force: true })
mkdirSync(download)
const fetched =
  await $`ssh -o ConnectTimeout=10 -o BatchMode=yes pi6 ${`docker exec -u claude holyclaude sh -c "cd ${remote} && tar cf - ."`} | tar xf - -C ${download}`
    .quiet()
    .nothrow()
const screens = readdirSync(download)
  .filter((name) => name.endsWith('.png'))
  .sort()
if (fetched.exitCode !== 0 || screens.length === 0) {
  console.log('UNREACHABLE')
  process.exit(0)
}

const hash = createHash('sha256')
for (const name of screens) hash.update(name).update(readFileSync(join(download, name)))
const digest = hash.digest('hex')
const previous = readJson<State>(statePath)
if (previous?.hash === digest && !process.argv.includes('--force')) {
  console.log('UNCHANGED')
  process.exit(0)
}

const tilesDir = join(home, 'tiles')
rmSync(tilesDir, { recursive: true, force: true })
mkdirSync(tilesDir)
for (const [index, name] of screens.entries()) {
  const tile = join(tilesDir, `${String(index).padStart(3, '0')}.png`)
  await $`sips --resampleHeightWidth ${tileHeight} ${tileWidth} ${join(download, name)} --out ${tile}`.quiet()
}
const rows = Math.ceil(screens.length / columns)
rmSync(imagesDir, { recursive: true, force: true })
mkdirSync(imagesDir, { recursive: true })
await $`ffmpeg -loglevel error -y -framerate 1 -i ${join(tilesDir, '%03d.png')} -vf ${`tile=${columns}x${rows}`} -frames:v 1 -q:v 5 ${join(root, 'project', sprite)}`.quiet()

const scale = cell / tileWidth
const imageHeight = Math.round(tileHeight * scale)
const spriteSize = `${columns * cell}px ${+(rows * tileHeight * scale).toFixed(2)}px`
const width = pad * 2 + columns * cell + (columns - 1) * gap
const height = pad * 2 + header + rows * (imageHeight + caption) + (rows - 1) * gap
const runAt = new Date(Math.max(...screens.map((name) => statSync(join(download, name)).mtimeMs)))
const runLabel = runAt.toLocaleString('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
})

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const labels = screens.map((name) => escapeHtml(name.replace(/\.png$/, '')))
const tiles = labels
  .map(
    (label, index) =>
      `<figure class="tile"><div class="shot s${index}" role="img" aria-label="${label}"></div><figcaption>${label}</figcaption></figure>`,
  )
  .join('\n')
const positions = labels
  .map((_, index) => {
    const x = (index % columns) * cell
    const y = +(Math.floor(index / columns) * tileHeight * scale).toFixed(2)
    return `.s${index}{background-position:-${x}px -${y}px}`
  })
  .join('\n')

writeFileSync(
  join(root, 'project', artboard),
  `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>Captures E2E Android</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
<style>
body{margin:0;background:#000}
.e2e{font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;color:#fff}
.e2e h1{margin:0;font-size:56px;font-weight:700;letter-spacing:-.5px}
.e2e p{margin:12px 0 0;font-size:26px;color:#a1a1a6}
.grid{display:grid;grid-template-columns:repeat(${columns},${cell}px);gap:${gap}px;margin-top:${header - 104}px}
.tile{margin:0}
.shot{width:${cell}px;height:${imageHeight}px;border-radius:28px;background-color:#111;background-image:url(./${sprite});background-size:${spriteSize};background-repeat:no-repeat}
${positions}
.tile figcaption{height:${caption}px;line-height:${caption}px;font-size:22px;color:#d1d1d6;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style>
</helmet>
<div class="e2e" style="width: ${width}px; height: ${height}px; box-sizing: border-box; padding: ${pad}px; background: #1c1c1e; border-radius: 40px">
<h1>Captures E2E Android</h1>
<p>Pixel 8 · run du ${escapeHtml(runLabel)} · ${screens.length} écrans, remplacés à chaque run</p>
<div class="grid">
${tiles}
</div>
</div>
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${width},"height":${height}}}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
`,
)

const files = { [`project/${sprite}`]: `project/${sprite}` }

writeFileSync(pendingPath, JSON.stringify({ hash: digest }, null, 2))
writeFileSync(
  publishPath,
  JSON.stringify(
    {
      root,
      file_path: join(root, 'project', artboard),
      files,
      board: {
        [artboard]: { ...origin, w: width, h: height, radius: 40, title: 'Captures E2E Android' },
      },
      note: {
        'e2e-android': {
          kind: 'title1',
          text: 'Captures E2E Android',
          x: origin.x,
          y: origin.y - 300,
          w: 240,
          maxW: width,
        },
      },
      runAt: runAt.toISOString(),
      screens: screens.length,
    },
    null,
    2,
  ),
)
console.log(`CHANGED ${publishPath}`)
