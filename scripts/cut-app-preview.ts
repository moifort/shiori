#!/usr/bin/env bun
/**
 * Cuts the App Store preview out of the shots scripts/app-preview.sh filmed,
 * as a product demo: every gesture plays at the speed a hand makes it, only
 * the waits between them are shortened, and scripts/compose-app-preview.swift
 * stages the app on the icon's midnight blue, the camera closing in on what
 * each shot is about, its touches drawn, its caption rising in.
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
const shotsDir = join(filmDir, 'shots')
const output = join(filmDir, 'preview.mp4')
const compose = join(import.meta.dir, 'compose-app-preview.swift')
const icon = join(repoRoot, 'ios/Shiori/Assets.xcassets/AppIcon.appiconset/AppIcon.png')

const FPS = 30
const FADE = 0.4
/** A wait longer than this between two changes of the screen is cut down to it. */
const HOLD = 0.45
/** A wait the camera moves in keeps this long, so the move is seen to its end. */
const CAMERA_HOLD = 1.2
const END_CARD = 2.4
const LIMIT = 29.5

/** A shot of the tour, its caption, and how fast it plays (1: as filmed). */
type Shot = { name: string; title: string; rate?: number }

const SHOTS: Shot[] = [
  { name: 'home', title: say('Toutes vos lectures', 'All your reading') },
  { name: 'book', title: say('Notez d’un geste', 'Rate in a tap') },
  { name: 'note', title: say('Gardez vos impressions', 'Keep your thoughts') },
  { name: 'recommend', title: say('Conseillez vos coups de cœur', 'Recommend your favorites') },
  { name: 'series', title: say('Suivez vos séries', 'Follow your series') },
  { name: 'news', title: say('Ne ratez aucune sortie', 'Never miss a release') },
  { name: 'friends', title: say('Lisez avec vos amis', 'Read with friends') },
  { name: 'player', title: say('Écoutez vos livres audio', 'Listen to your audiobooks') },
]

type Event = { kind: string; t: number; x?: number; y?: number; zoom?: number }
type Piece = { from: number; to: number; rate: number }

const frameTimes = async (film: string) =>
  (
    await $`ffprobe -v error -select_streams v -show_entries frame=pts_time -of csv=p=0 ${film}`.text()
  )
    .split('\n')
    .map((line) => Number.parseFloat(line))
    .filter((time) => !Number.isNaN(time))

/** One shot planned: the pieces of its film kept, its events in its own output time. */
const work = await mkdtemp(join(tmpdir(), 'shiori-preview-'))

/**
 * The film, its last frame held a few seconds more: the simulator stops
 * filming a still screen, so a film ends on its last change, before the
 * camera has finished looking at it.
 */
const held = async (name: string) => {
  const film = join(work, `${name}.mov`)
  if (!(await Bun.file(film).exists()))
    await $`ffmpeg -loglevel error -y -i ${join(shotsDir, `${name}.mov`)} -vf tpad=stop_mode=clone:stop_duration=4 -fps_mode passthrough -c:v libx264 -preset veryfast -crf 12 ${film}`
  return film
}

const planShot = async (shot: Shot, pace: number) => {
  const film = await held(shot.name)
  const events = (await Bun.file(join(shotsDir, `${shot.name}.json`)).json()) as Event[]
  const times = await frameTimes(film)
  const length = Number(
    (await $`ffprobe -v error -show_entries format=duration -of csv=p=0 ${film}`.text()).trim(),
  )
  // The camera rolled before the tour moved: the film's first change is the
  // first gesture, which sets the film's clock against the tour's.
  const firstMove = times.find((time) => time > 0.05) ?? 0
  const firstGesture = events.find((event) => event.kind === 'tap' || event.kind === 'swipe')
  const lead = Math.max(0, firstMove - (firstGesture?.t ?? 0) - 0.12)
  const mapped = (t: number) => t + lead
  // The tour notes a time before its queries resolve, which lags what the
  // screen does by up to two seconds: each touch is set on the change it
  // caused, each camera move just after the touch that led to it.
  const changes = times.filter((time, index) => index > 0 && time - times[index - 1] > 0.25)
  const snapTap = (t: number) =>
    changes.find((change) => change >= t - 0.3 && change <= t + 2.2) ?? t
  const timed: Event[] = []
  let lastTap: number | undefined
  for (const event of events) {
    const time = mapped(event.t)
    if (event.kind === 'tap' || event.kind === 'swipe') {
      lastTap = snapTap(time)
      timed.push({ ...event, t: lastTap })
    } else if (event.kind === 'focus') {
      const after = lastTap === undefined ? time : Math.min(time, lastTap + 0.45)
      timed.push({ ...event, t: after })
    } else {
      const focus = timed.findLast((entry) => entry.kind === 'focus')
      timed.push({ ...event, t: Math.max(time, (focus?.t ?? 0) + 1.3) })
    }
  }
  const source = (t: number) => t
  // A camera move before the first gesture opens the shot.
  const begin = Math.max(0, Math.min(firstMove, ...timed.map((event) => event.t)) - 0.45)
  // Up to the held frame's end.
  const end = length - 0.1

  // The waits: the spans where the screen stands still, found by eye rather
  // than by missing frames, since a blinking cursor films without a pause.
  const detection = (
    await $`ffmpeg -hide_banner -i ${film} -vf fps=30,scale=400:-1,freezedetect=n=-50dB:d=0.35 -f null -`
      .quiet()
      .nothrow()
  ).stderr.toString()
  const starts = [...detection.matchAll(/freeze_start: ([\d.]+)/g)].map((match) => Number(match[1]))
  const ends = [...detection.matchAll(/freeze_end: ([\d.]+)/g)].map((match) => Number(match[1]))
  // A freeze still running when the film ends has no end of its own.
  const freezes = starts.map((from, index) => ({ from, to: ends[index] ?? length }))
  // Typing is kept whole, played fast: a still screen to the eye, a line
  // growing word by word all the same.
  const typingFrom = timed.find((event) => event.kind === 'typing')?.t
  const typingTo = timed.find((event) => event.kind === 'typed')?.t
  const typing =
    typingFrom !== undefined && typingTo !== undefined
      ? { from: typingFrom, to: typingTo + 0.3 }
      : undefined

  const camera = timed.filter((event) => event.kind === 'focus' || event.kind === 'unfocus')
  const cameraMoments = camera.map((event) => event.t)
  const cuts: { from: number; to: number }[] = []
  for (const freeze of freezes) {
    const from = Math.max(begin, freeze.from)
    const to = Math.min(end, freeze.to)
    if (to - from <= HOLD) continue
    const kept = [{ from, to: from + HOLD }]
    for (const event of camera)
      if (event.t >= from - 0.2 && event.t <= to)
        kept.push({
          from: event.t - 0.1,
          to: event.t + (event.kind === 'focus' ? CAMERA_HOLD : 0.8),
        })
    if (typing) kept.push(typing)
    kept.sort((left, right) => left.from - right.from)
    let cursor = from
    for (const span of kept) {
      if (span.from > cursor) cuts.push({ from: cursor, to: Math.min(span.from, to) })
      cursor = Math.max(cursor, span.to)
    }
    if (cursor < to) cuts.push({ from: cursor, to })
  }
  // The last motion: where the closing freeze starts, if the film ends still.
  const lastChange = freezes.at(-1)?.to === length ? (freezes.at(-1)?.from ?? end) : end
  const close = Math.min(end, Math.max(lastChange, ...cameraMoments) + 0.9)

  const rate = (shot.rate ?? 1) * pace
  const typingRate = typing ? Math.max(1, (typing.to - typing.from) / 1.8) * pace : rate
  const pieces: Piece[] = []
  const keep = (from: number, to: number) => {
    // Split around the typing, which plays at its own rate.
    const bounds = typing
      ? [
          from,
          Math.max(from, Math.min(to, typing.from)),
          Math.min(to, Math.max(from, typing.to)),
          to,
        ]
      : [from, to]
    for (let index = 1; index < bounds.length; index += 1) {
      const start = bounds[index - 1]
      const stop = bounds[index]
      if (stop - start < 0.02) continue
      const inTyping = typing && start >= typing.from && stop <= typing.to
      pieces.push({ from: start, to: stop, rate: inTyping ? typingRate : rate })
    }
  }
  let cursor = begin
  for (const cut of cuts.sort((left, right) => left.from - right.from)) {
    if (cut.from >= close) break
    if (cut.from > cursor) keep(cursor, cut.from)
    cursor = Math.max(cursor, cut.to)
  }
  if (close > cursor) keep(cursor, close)

  /** A moment of the film, in the shot's output time. */
  const outputTime = (time: number) => {
    let elapsed = 0
    for (const piece of pieces) {
      if (time <= piece.from) return elapsed
      if (time <= piece.to) return elapsed + (time - piece.from) / piece.rate
      elapsed += (piece.to - piece.from) / piece.rate
    }
    return elapsed
  }
  const duration = outputTime(Number.POSITIVE_INFINITY)
  return {
    plan: {
      film,
      title: shot.title,
      pieces,
      events: timed.map((event) => ({ ...event, t: outputTime(source(event.t)) })),
    },
    duration,
  }
}

// Planned at the hand's pace; a shot longer than its slot plays a little
// faster, never so fast a gesture looks hurried; only if the whole still
// runs past Apple's 30 s does everything quicken together.
const SLOT = 3.6
const BRISK = 1.35
const length = (shots: { duration: number }[]) =>
  shots.reduce((sum, shot) => sum + shot.duration, 0) - FADE * (shots.length - 1) + END_CARD - FADE
const natural = await Promise.all(SHOTS.map((shot) => planShot(shot, 1)))
for (const [index, shot] of natural.entries())
  console.log(`  ${SHOTS[index].name}: ${shot.duration.toFixed(1)} s at the hand's pace`)
const paces = natural.map((shot) => Math.min(BRISK, Math.max(1, shot.duration / SLOT)))
let planned = await Promise.all(SHOTS.map((shot, index) => planShot(shot, paces[index])))
if (length(planned) > LIMIT) {
  const quicken = (length(planned) / LIMIT) * 1.02
  planned = await Promise.all(SHOTS.map((shot, index) => planShot(shot, paces[index] * quicken)))
  console.log(`  everything ${quicken.toFixed(2)}x faster to fit 30 s`)
}
for (const [index, shot] of planned.entries())
  console.log(`  ${SHOTS[index].name}: ${shot.duration.toFixed(1)} s`)

const planPath = join(work, 'plan.json')
await Bun.write(
  planPath,
  JSON.stringify({
    width: 886,
    height: 1920,
    fps: FPS,
    fade: FADE,
    icon,
    endTitle: 'Shiori',
    endSubtitle: say('Abonnement Premium en option', 'Optional Premium subscription'),
    endDuration: END_CARD,
    shots: planned.map((shot) => shot.plan),
  }),
)
const staged = join(work, 'staged.mov')
const total = Number(
  (await $`swift ${compose} ${planPath} ${staged}`.text()).trim().split('\n').at(-1),
)
console.log(`Total: ${total.toFixed(1)} s`)
if (total < 15 || total > 30)
  throw new Error(`The preview lasts ${total.toFixed(1)} s: Apple takes 15 to 30 s`)

await $`ffmpeg -loglevel error -y -i ${staged} -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 -map 0:v -map 1:a -t ${total} -r ${FPS} -c:v libx264 -profile:v high -level 4.0 -pix_fmt yuv420p -b:v 11M -maxrate 12M -bufsize 24M -c:a aac -b:a 256k -ar 48000 -movflags +faststart ${output}`
console.log(output)
