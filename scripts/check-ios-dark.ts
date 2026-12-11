#!/usr/bin/env bun
/**
 * Keeps light mode from breaking silently, as docs/ios-guide.md asks: most
 * readers use it, and a screen forced dark is never seen in light by anyone
 * who works on it.
 *
 * Every view the app ships that forces dark — `.environment(\.colorScheme,
 * .dark)`, `.preferredColorScheme(.dark)`, `.toolbarColorScheme(.dark…)` —
 * says why in a comment just above it, starting with
 * `// Dark in both schemes:` (on a cover, the camera on black, an immersive
 * wall…). A forcing without one fails the run: either the view follows the
 * scheme, or the reason is written down where the next reader sees it.
 * `#Preview` blocks are not checked; they ship nothing.
 *
 *   bun scripts/check-ios-dark.ts
 */
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { Glob } from 'bun'

const root = join(import.meta.dir, '../ios/Shiori')
const forcesDark =
  /\.environment\(\\\.colorScheme, \.dark\)|preferredColorScheme\(\.dark\)|toolbarColorScheme\(\.dark/
const reason = /\/\/ Dark in both schemes: \S/
const declaration =
  /^(#Preview|(private |fileprivate |public )?(struct|extension|enum|final class|class|func|var|let) )/

const failures: string[] = []
for await (const path of new Glob('**/*.swift').scan(root)) {
  const lines = (await readFile(join(root, path), 'utf8')).split('\n')
  let inPreview = false
  lines.forEach((line, index) => {
    if (declaration.test(line)) inPreview = line.startsWith('#Preview')
    if (inPreview || !forcesDark.test(line) || line.trim().startsWith('//')) return
    const above = lines.slice(Math.max(0, index - 3), index)
    // A pair of forcings (the content, then its bar) shares one reason.
    if (forcesDark.test(lines[index - 1] ?? '') || above.some((l) => reason.test(l))) return
    failures.push(`${relative(process.cwd(), join(root, path))}:${index + 1}`)
  })
}

if (failures.length > 0) {
  console.error('Forced dark with no reason above it (`// Dark in both schemes: …`):')
  for (const failure of failures.sort()) console.error(`  ${failure}`)
  console.error('Let the view follow the scheme, or write why it stays dark.')
  process.exit(1)
}
console.log('✓ Every forced dark says why')
