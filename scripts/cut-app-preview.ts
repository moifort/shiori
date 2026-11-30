#!/usr/bin/env bun
/**
 * Cuts the App Store preview out of the films scripts/app-preview.sh shot: one
 * film per shot of the tour, sped up where the test is slower than a hand,
 * the app framed under a caption on black, dissolves between the shots, and a
 * closing card that says the subscription is optional, as Apple asks.
 *
 * The result follows Apple's App Preview specification for iPhone (6.9"):
 * 886x1920 portrait, 30 fps, H.264, a stereo AAC track (silent), 15 to 30 s.
 *
 *   bun scripts/cut-app-preview.ts              # screenshots/preview/fr/preview.mp4
 *   bun scripts/cut-app-preview.ts --language en
 */
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { $ } from 'bun'

const argv = process.argv.slice(2)
const LANGUAGE = argv.includes('--language') ? argv[argv.indexOf('--language') + 1] : 'fr'
if (LANGUAGE !== 'fr' && LANGUAGE !== 'en') throw new Error(`No preview in ${LANGUAGE}: fr or en`)
const say = (french: string, english: string) => (LANGUAGE === 'en' ? english : french)

const repoRoot = join(import.meta.dir, '..')
const filmDir = join(repoRoot, 'screenshots/preview', LANGUAGE)
const output = join(filmDir, 'preview.mp4')
const titleScript = join(import.meta.dir, 'app-preview-title.swift')
const icon = join(repoRoot, 'ios/Shiori/Assets.xcassets/AppIcon.appiconset/AppIcon.png')

const WIDTH = 886
const HEIGHT = 1920
const FPS = 30
/** The app's frame: the phone's screen, narrowed to leave the caption room. */
const APP_WIDTH = 740
const APP_HEIGHT = Math.round((APP_WIDTH * 2622) / 1206 / 2) * 2
const APP_Y = HEIGHT - APP_HEIGHT - 56
const CAPTION_HEIGHT = APP_Y
const FADE = 0.35

/**
 * A shot: the film of that name scripts/app-preview.sh shot, from `from`
 * seconds in to `tail` seconds before its end (or `length` seconds of it),
 * played `speed` times faster.
 */
type Shot = {
  name: string
  from?: number
  fromEnd?: number
  tail?: number
  length?: number
  speed: number
  title: string
}

const SHOTS: Shot[] = [
  { name: 'home', speed: 1.8, title: say('Toutes vos lectures', 'All your reading') },
  { name: 'book', speed: 2, title: say('Notez d’un geste', 'Rate in a tap') },
  { name: 'note', speed: 2.6, title: say('Gardez vos impressions', 'Keep your thoughts') },
  {
    name: 'recommend',
    speed: 2.2,
    title: say('Conseillez-le à vos amis', 'Recommend it to friends'),
  },
  { name: 'series', speed: 1.8, title: say('Suivez vos séries', 'Follow your series') },
  {
    name: 'news',
    speed: 2.6,
    length: 9,
    title: say('Ne ratez aucune sortie', 'Never miss a release'),
  },
  {
    name: 'friends',
    fromEnd: 4.4,
    speed: 1,
    length: 3.8,
    title: say('Lisez avec vos amis', 'Read with friends'),
  },
  {
    name: 'player',
    from: 0.5,
    speed: 1.5,
    title: say('Écoutez vos livres audio', 'Listen to your audiobooks'),
  },
]
const END_CARD = 2.6

const work = await mkdtemp(join(tmpdir(), 'shiori-preview-'))

const title = async (name: string, text: string, subtitle = '', withIcon = false) => {
  const path = join(work, `${name}.png`)
  const height = withIcon ? HEIGHT : CAPTION_HEIGHT
  await $`swift ${titleScript} ${path} ${WIDTH} ${height} ${text} ${subtitle} ${withIcon ? icon : ''}`.quiet()
  // Drawn at the Mac's backing scale: brought back to the film's pixels.
  await $`sips -z ${height} ${WIDTH} ${path}`.quiet()
  return path
}

// The rounded corners of the app's frame, as a mask.
const mask = join(work, 'mask.png')
const radius = 56
await $`ffmpeg -loglevel error -y -f lavfi -i color=white:s=${APP_WIDTH}x${APP_HEIGHT} -vf ${`format=gray,geq=lum='if(gt(abs(X-${APP_WIDTH}/2),${APP_WIDTH}/2-${radius})*gt(abs(Y-${APP_HEIGHT}/2),${APP_HEIGHT}/2-${radius}),if(lte(hypot(abs(X-${APP_WIDTH}/2)-(${APP_WIDTH}/2-${radius}),abs(Y-${APP_HEIGHT}/2)-(${APP_HEIGHT}/2-${radius})),${radius}),255,0),255)'`} -frames:v 1 ${mask}`

const clips: { path: string; duration: number }[] = []
for (const [index, shot] of SHOTS.entries()) {
  const film = join(filmDir, 'shots', `${shot.name}.mov`)
  // The simulator films only when the screen changes: brought to a steady
  // frame rate first, so a cut never starts on a frame not there yet.
  const steady = join(work, `steady-${index}.mp4`)
  await $`ffmpeg -loglevel error -y -i ${film} -vf fps=${FPS} -c:v libx264 -preset veryfast -crf 12 ${steady}`
  const length = Number(
    (await $`ffprobe -v error -show_entries format=duration -of csv=p=0 ${steady}`.text()).trim(),
  )
  // The camera rolls before the tour moves: the shot starts just before the
  // screen first changes.
  const times = (
    await $`ffprobe -v error -select_streams v -show_entries frame=pts_time -of csv=p=0 ${film}`.text()
  )
    .split('\n')
    .map((line) => Number.parseFloat(line))
    .filter((time) => !Number.isNaN(time))
  // A shot whose tab takes a while to open counts back from its end.
  const begin = shot.fromEnd
    ? length - shot.fromEnd
    : (shot.from ?? Math.max(0, (times[1] ?? 0.4) - 0.4))
  const end = Math.min(
    length - (shot.tail ?? 0.3),
    shot.length ? begin + shot.length : Number.POSITIVE_INFINITY,
  )
  const duration = (end - begin) / shot.speed
  const caption = await title(`title-${index}`, shot.title)
  const clip = join(work, `shot-${index}.mp4`)
  await $`ffmpeg -loglevel error -y -ss ${begin} -t ${end - begin} -i ${steady} -loop 1 -i ${mask} -loop 1 -i ${caption} -filter_complex ${[
    `[0:v]setpts=PTS/${shot.speed},fps=${FPS},scale=${APP_WIDTH}:${APP_HEIGHT},format=rgba[app]`,
    `[1:v]format=gray[m]`,
    `[app][m]alphamerge[framed]`,
    `color=black:s=${WIDTH}x${HEIGHT}:r=${FPS}[bg]`,
    `[bg][framed]overlay=${(WIDTH - APP_WIDTH) / 2}:${APP_Y}:shortest=1[withapp]`,
    `[withapp][2:v]overlay=0:0:shortest=1,format=yuv420p[v]`,
  ].join(';')} -map [v] -t ${duration} -r ${FPS} -c:v libx264 -preset slow -crf 16 ${clip}`
  clips.push({ path: clip, duration })
  console.log(`  ${shot.name}: ${duration.toFixed(1)} s`)
}

const endCard = await title(
  'end',
  'Shiori',
  say('Abonnement Premium en option', 'Optional Premium subscription'),
  true,
)
const endClip = join(work, 'end.mp4')
await $`ffmpeg -loglevel error -y -loop 1 -i ${endCard} -t ${END_CARD} -r ${FPS} -vf format=yuv420p -c:v libx264 -crf 16 ${endClip}`
clips.push({ path: endClip, duration: END_CARD })

// Dissolves between the shots.
const inputs = clips.flatMap((clip) => ['-i', clip.path])
const filters: string[] = []
let offset = 0
let previous = '[0:v]'
for (let index = 1; index < clips.length; index += 1) {
  offset += clips[index - 1].duration - FADE
  const label = `[x${index}]`
  filters.push(
    `${previous}[${index}:v]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(3)}${label}`,
  )
  previous = label
}
const total = offset + clips[clips.length - 1].duration
console.log(`Total: ${total.toFixed(1)} s`)
if (total < 15 || total > 30)
  throw new Error(`The preview lasts ${total.toFixed(1)} s: Apple takes 15 to 30 s`)

await $`ffmpeg -loglevel error -y ${inputs} -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 -filter_complex ${filters.join(';')} -map ${previous} -map ${clips.length}:a -t ${total} -r ${FPS} -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p -b:v 11M -maxrate 12M -bufsize 24M -c:a aac -b:a 256k -ar 48000 -movflags +faststart ${output}`
console.log(output)
