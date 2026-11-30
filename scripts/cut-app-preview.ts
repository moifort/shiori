#!/usr/bin/env bun
/**
 * Cuts the App Store preview out of the scenes scripts/film-app-preview.ts
 * filmed. Each scene played itself to a set script (app-preview-scenes.json),
 * so nothing is guessed: each scene is taken from its magenta start frame, in
 * the one film of them all, for the scene's length, and scripts/compose-app-preview.swift stages it — the
 * app on the icon's midnight blue, the camera closing in where the script
 * says, every touch drawn, the captions rising in, the shots dissolving.
 *
 * The result follows Apple's App Preview specification for iPhone (6.9"):
 * 886x1920 portrait, 30 fps, H.264, a stereo AAC track (silent), 15 to 30 s.
 *
 *   bun scripts/cut-app-preview.ts              # screenshots/preview/fr/preview-<n>.mp4
 *   bun scripts/cut-app-preview.ts --language en
 *   bun scripts/cut-app-preview.ts --smooth     # simulator films: interpolate stalls
 */
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'

const argv = process.argv.slice(2)
const LANGUAGE = argv.includes('--language') ? argv[argv.indexOf('--language') + 1] : 'fr'
if (LANGUAGE !== 'fr' && LANGUAGE !== 'en') throw new Error(`No preview in ${LANGUAGE}: fr or en`)
const SMOOTH = argv.includes('--smooth')
const say = (french: string, english: string) => (LANGUAGE === 'en' ? english : french)

const repoRoot = join(import.meta.dir, '..')
const filmDir = join(repoRoot, 'screenshots/preview', LANGUAGE)
const shotsDir = join(filmDir, 'shots')
const compose = join(import.meta.dir, 'compose-app-preview.swift')
const icon = join(repoRoot, 'ios/Shiori/Assets.xcassets/AppIcon.appiconset/AppIcon.png')

const FPS = 30
const FADE = 0.4
const END_CARD = 2.2
const LIMIT = 29.6

type Point = { at: number; x?: number; y?: number; zoom?: number; rect?: number[] }
type Scene = {
  name: string
  /** Which of the App Store's previews the scene belongs to. */
  video: number
  title: Record<string, string>
  length: number
  steps: { action: string; target?: string }[]
  taps: Point[]
  camera: Point[]
}
const { scenes } = (await Bun.file(join(import.meta.dir, 'app-preview-scenes.json')).json()) as {
  scenes: Scene[]
}

const work = await mkdtemp(join(tmpdir(), 'shiori-preview-'))

/**
 * The film of every scene, its last frame held a little. Simulator films can
 * have their stalls interpolated (--smooth); the iPhone's need none.
 */
const film = join(work, 'all.mov')
const glide = SMOOTH
  ? 'scale=1000:-2,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1:scd=none,'
  : ''
await $`ffmpeg -loglevel error -y -i ${join(shotsDir, 'all.mov')} -vf ${`${glide}tpad=stop_mode=clone:stop_duration=3`} -fps_mode passthrough -pix_fmt yuv420p -c:v libx264 -preset veryfast -crf 12 ${film}`

/**
 * When each scene starts: the end of each magenta frame, the one colour no
 * screen of the app shows.
 */
const probe = (
  await $`ffmpeg -hide_banner -i ${film} -vf fps=${FPS},scale=64:-2,signalstats,metadata=print:file=- -f null -`
    .quiet()
    .nothrow()
).stdout.toString()
const starts: number[] = []
let inMagenta = false
for (const frame of probe.split('frame:').slice(1)) {
  const time = Number(frame.match(/pts_time:([\d.]+)/)?.[1])
  const u = Number(frame.match(/signalstats\.UAVG=([\d.]+)/)?.[1])
  const v = Number(frame.match(/signalstats\.VAVG=([\d.]+)/)?.[1])
  const magenta = u > 180 && v > 190
  if (inMagenta && !magenta) starts.push(time)
  inMagenta = magenta
}
if (starts.length !== scenes.length)
  throw new Error(`${starts.length} magenta start frames for ${scenes.length} scenes: film again`)

const planned = scenes.map((scene, index) => {
  const events = [
    ...scene.taps.map((tap) => ({ kind: 'tap', t: tap.at, x: tap.x, y: tap.y })),
    ...scene.camera.map((move) =>
      move.rect || move.zoom
        ? { kind: 'focus', t: move.at, x: move.x, y: move.y, zoom: move.zoom, rect: move.rect }
        : { kind: 'unfocus', t: move.at },
    ),
  ].sort((left, right) => left.t - right.t)
  return { scene, film, start: starts[index], events }
})

// One preview per `video`: the App Store takes up to three a language, the
// first playing by itself on the product page.
for (const video of [...new Set(scenes.map((scene) => scene.video))].sort()) {
  const shots = planned.filter(({ scene }) => scene.video === video)
  const output = join(filmDir, `preview-${video}.mp4`)
  const natural =
    shots.reduce((sum, { scene }) => sum + scene.length, 0) -
    FADE * (shots.length - 1) +
    END_CARD -
    FADE
  // The scenes are written to fit; if they do not, all of them quicken a touch.
  const rate = Math.max(1, natural / LIMIT)
  console.log(
    `Preview ${video}: ${natural.toFixed(1)} s${rate > 1 ? `, played ${rate.toFixed(2)}x to fit 30 s` : ''}`,
  )

  const planPath = join(work, `plan-${video}.json`)
  await Bun.write(
    planPath,
    JSON.stringify({
      width: 886,
      height: 1920,
      fps: FPS,
      fade: FADE,
      icon,
      endTitle: 'Shiori',
      endSubtitle: say(
        '1 mois d’essai gratuit, puis abonnement',
        '1-month free trial, then subscription',
      ),
      endDuration: END_CARD,
      shots: shots.map(({ scene, film, start, events }) => ({
        film,
        title: scene.title[LANGUAGE],
        pieces: [{ from: start, to: start + scene.length, rate }],
        events: events.map((event) => ({ ...event, t: event.t / rate })),
      })),
    }),
  )
  const staged = join(work, `staged-${video}.mov`)
  const total = Number(
    (await $`swift ${compose} ${planPath} ${staged}`.quiet().text()).trim().split('\n').at(-1),
  )
  console.log(`  ${total.toFixed(1)} s`)
  if (total < 15 || total > 30)
    throw new Error(`Preview ${video} lasts ${total.toFixed(1)} s: Apple takes 15 to 30 s`)

  await $`ffmpeg -loglevel error -y -i ${staged} -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 -map 0:v -map 1:a -t ${total} -r ${FPS} -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p -b:v 11M -maxrate 12M -bufsize 24M -c:a aac -b:a 256k -ar 48000 -movflags +faststart ${output}`
  console.log(`  ${output}`)
}
