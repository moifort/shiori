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
// One artboard per sheet: the canvas clips an artboard past 8000 px a side, and the 119 screens of
// one grid stood 15275 px tall on 2026-12-02, their bottom half cut. A sheet's 40 screens in 8
// columns stand 5265 px. The first keeps the original name, so its place and threads stay.
const artboardOf = (part: number) =>
  part === 0 ? 'E2E-Android.dc.html' : `E2E-Android-${part + 1}.dc.html`
const statePath = join(home, 'state.json')
const pendingPath = join(home, 'pending.json')
const publishPath = join(home, 'publish.json')
const remote = '/home/claude/.claude/taches-donnees/shiori-e2e-android/screens'

// Layout on the board's page "App", under its lowest row (y 31043 on 2026-11-30); the parts stand
// side by side, 80 px apart, from the first one's place.
const origin = { x: 0, y: 31800 }
const boardGap = 80
const columns = 8
const cell = 402
const gap = 60
const pad = 80
const header = 160
const caption = 48
// The board holds at most 512 files and is nearly full, so the screens travel as a FIXED number
// of sheets, cut into tiles by background-position: a run adds or removes no file. One sprite of
// every screen grew to 4320 x 18000 px on 2026-12-02, past the 16384 px browsers decode, and every
// tile showed black. Each sheet stays within 4096 px a side (about 14 Mpx); tiles are drawn at
// display size, so a sheet's pixels are its CSS pixels. An unused sheet is a tiny placeholder.
const tileWidth = cell
const tileHeight = 893
const sheetColumns = 10
const sheetRows = 4
const perSheet = sheetColumns * sheetRows
const sheetCount = 4
const sheetPath = (sheet: number) => `e2e-android/screens-${sheet + 1}.jpg`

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

if (screens.length > sheetCount * perSheet)
  throw new Error(
    `${screens.length} screens exceed ${sheetCount} sheets of ${perSheet}: raise sheetCount (one more board file each)`,
  )

const tilesDir = join(home, 'tiles')
rmSync(tilesDir, { recursive: true, force: true })
rmSync(imagesDir, { recursive: true, force: true })
mkdirSync(imagesDir, { recursive: true })
const sheetRowsUsed: number[] = []
for (let sheet = 0; sheet < sheetCount; sheet++) {
  const out = join(root, 'project', sheetPath(sheet))
  const names = screens.slice(sheet * perSheet, (sheet + 1) * perSheet)
  if (names.length === 0) {
    await $`ffmpeg -loglevel error -y -f lavfi -i color=c=0x111111:s=8x8 -frames:v 1 ${out}`.quiet()
    sheetRowsUsed.push(0)
    continue
  }
  const sheetDir = join(tilesDir, String(sheet))
  mkdirSync(sheetDir, { recursive: true })
  for (const [index, name] of names.entries()) {
    const tile = join(sheetDir, `${String(index).padStart(3, '0')}.png`)
    await $`sips --resampleHeightWidth ${tileHeight} ${tileWidth} ${join(download, name)} --out ${tile}`.quiet()
  }
  const rowsUsed = Math.ceil(names.length / sheetColumns)
  sheetRowsUsed.push(rowsUsed)
  await $`ffmpeg -loglevel error -y -framerate 1 -i ${join(sheetDir, '%03d.png')} -vf ${`tile=${sheetColumns}x${rowsUsed}`} -frames:v 1 -q:v 5 ${out}`.quiet()
}

const runAt = new Date(Math.max(...screens.map((name) => statSync(join(download, name)).mtimeMs)))
const runLabel = runAt.toLocaleString('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
})
const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const parts = sheetRowsUsed.flatMap((rowsUsed, sheet) => (rowsUsed === 0 ? [] : [sheet]))
const width = pad * 2 + columns * cell + (columns - 1) * gap
const heightOf = (count: number) => {
  const rows = Math.ceil(count / columns)
  return pad * 2 + header + rows * (tileHeight + caption) + (rows - 1) * gap
}

const board: Record<string, { x: number; y: number; w: number; h: number; title: string }> = {}
for (const sheet of parts) {
  const names = screens.slice(sheet * perSheet, (sheet + 1) * perSheet)
  const height = heightOf(names.length)
  const first = sheet * perSheet + 1
  const range = `${first}–${first + names.length - 1}`
  const tiles = names
    .map((name, index) => {
      const label = escapeHtml(name.replace(/\.png$/, ''))
      return `<figure class="tile"><div class="shot s${index}" role="img" aria-label="${label}"></div><figcaption>${label}</figcaption></figure>`
    })
    .join('\n')
  const positions = names
    .map((_, index) => {
      const x = (index % sheetColumns) * tileWidth
      const y = Math.floor(index / sheetColumns) * tileHeight
      return `.s${index}{background-position:-${x}px -${y}px}`
    })
    .join('\n')
  const title = `Captures E2E Android · ${parts.indexOf(sheet) + 1}/${parts.length}`
  writeFileSync(
    join(root, 'project', artboardOf(sheet)),
    `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<title>${title}</title>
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
.shot{width:${cell}px;height:${tileHeight}px;border-radius:28px;background-color:#111;background-repeat:no-repeat;background-image:url(./${sheetPath(sheet)});background-size:${sheetColumns * tileWidth}px ${sheetRowsUsed[sheet] * tileHeight}px}
${positions}
.tile figcaption{height:${caption}px;line-height:${caption}px;font-size:22px;color:#d1d1d6;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style>
</helmet>
<div class="e2e" style="width: ${width}px; height: ${height}px; box-sizing: border-box; padding: ${pad}px; background: #000">
<h1>${title}</h1>
<p>Pixel 8 · run du ${escapeHtml(runLabel)} · écrans ${range} sur ${screens.length}, remplacés à chaque run</p>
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
  const slot = parts.indexOf(sheet)
  board[artboardOf(sheet)] = {
    x: origin.x + slot * (width + boardGap),
    y: origin.y,
    w: width,
    h: height,
    title,
  }
}
// A part with no screen tonight is taken off the board (its file and its index entry).
const removed = Array.from({ length: sheetCount }, (_, sheet) => sheet)
  .filter((sheet) => !parts.includes(sheet))
  .map(artboardOf)
for (const name of removed) rmSync(join(root, 'project', name), { force: true })

const files: Record<string, string | null> = Object.fromEntries(
  Array.from({ length: sheetCount }, (_, sheet) => [
    `project/${sheetPath(sheet)}`,
    `project/${sheetPath(sheet)}`,
  ]),
)
for (const sheet of parts.slice(1)) {
  files[`project/${artboardOf(sheet)}`] = `project/${artboardOf(sheet)}`
}
for (const name of removed) files[`project/${name}`] = null
const totalWidth = parts.length * width + (parts.length - 1) * boardGap

writeFileSync(pendingPath, JSON.stringify({ hash: digest }, null, 2))
writeFileSync(
  publishPath,
  JSON.stringify(
    {
      root,
      file_path: join(root, 'project', artboardOf(0)),
      files,
      board,
      removed,
      note: {
        'e2e-android': {
          kind: 'title1',
          text: 'Captures E2E Android',
          x: origin.x,
          y: origin.y - 300,
          w: 240,
          maxW: totalWidth,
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
