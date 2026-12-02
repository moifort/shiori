// Audits the Shiori Board's file budget from a local copy of its files.
//
//   bun scripts/board-files.ts <dir>          report: count, free slots, duplicates, unreferenced
//   bun scripts/board-files.ts <dir> --json   the same as JSON
//
// <dir> holds the board's files at their published paths (index.html, project/…), as the
// Artifact tool's `read` with `paths` saves them. The board takes at most 512 files, counted, not
// weighed: a lighter image frees nothing, only a removed file does. The script warns under 50
// free slots. See docs/board.md, "File budget".
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const limit = 512
const warnUnder = 50
const inlineUnder = 15_000
const textExtensions = ['.html', '.css', '.js', '.json', '.md', '.svg']

const dir = process.argv[2]
if (!dir) throw new Error('usage: bun scripts/board-files.ts <dir> [--json]')

const walk = (root: string): string[] =>
  readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })

const files = walk(dir).map((path) => relative(dir, path).split('\\').join('/'))
const isText = (path: string) => textExtensions.some((extension) => path.endsWith(extension))
// The type's own files (artifact-type/, SKILL.md) never name the board's images.
const isOwn = (path: string) => !path.startsWith('artifact-type/') && path !== 'SKILL.md'
const sources = files
  .filter((path) => isOwn(path) && isText(path) && !path.endsWith('.svg'))
  .map((path) => ({ path, text: readFileSync(join(dir, path), 'utf8') }))
// Every support file an artboard can name: images, but also stray CSS or JS.
const assets = files.filter(
  (path) =>
    path.startsWith('project/') && !path.endsWith('.dc.html') && path !== 'project/canvas.json',
)

const audit = assets.map((path) => {
  // Artboards name an image relative to project/ ("covers/x.jpg", "./prod/y.jpg").
  const name = path.replace(/^project\//, '')
  const bytes = readFileSync(join(dir, path))
  const referencedBy = sources.filter(({ text }) => text.includes(name)).map(({ path }) => path)
  return {
    path,
    size: statSync(join(dir, path)).size,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    referencedBy,
  }
})

const byHash = Map.groupBy(audit, ({ sha256 }) => sha256)
const duplicates = [...byHash.values()]
  .filter((group) => group.length > 1)
  .map((group) => group.map(({ path }) => path))
const unreferenced = audit.filter(({ referencedBy }) => referencedBy.length === 0)
const inlinable = audit.filter(
  ({ size, referencedBy }) =>
    size < inlineUnder && referencedBy.filter((path) => path.endsWith('.dc.html')).length === 1,
)
const free = limit - files.length

const report = {
  files: files.length,
  limit,
  free,
  duplicates,
  unreferenced: unreferenced.map(({ path, size }) => ({ path, size })),
  inlinable: inlinable.map(({ path, size, referencedBy }) => ({
    path,
    size,
    artboard: referencedBy[0],
  })),
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2))
} else {
  const kb = (size: number) => `${Math.round(size / 1024)} Ko`
  console.log(`${report.files} files of ${limit}: ${free} free`)
  console.log(
    `\nDuplicates (${duplicates.length} groups, ${duplicates.flat().length - duplicates.length} removable)`,
  )
  for (const group of duplicates) console.log(`  ${group.join(' = ')}`)
  console.log(`\nUnreferenced (${unreferenced.length})`)
  for (const { path, size } of unreferenced) console.log(`  ${path}  ${kb(size)}`)
  console.log(`\nSmall images used by one artboard, inlinable (${inlinable.length})`)
  for (const { path, size, referencedBy } of inlinable)
    console.log(`  ${path}  ${kb(size)}  ${referencedBy[0]}`)
  if (free < warnUnder)
    console.log(
      `\nWARNING: ${free} free slots, under ${warnUnder}. Free some before the next publish.`,
    )
}
