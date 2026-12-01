#!/usr/bin/env bun
/**
 * Films the App Store preview's scenes (scripts/app-preview-scenes.json): the
 * app is launched once in the showcase with the whole reel handed over
 * (-showcase-demo), plays every scene by itself, and is filmed in one take.
 * scripts/cut-app-preview.ts then cuts each scene from its magenta start frame.
 *
 *   bun scripts/film-app-preview.ts                        # French, on the iPhone
 *   bun scripts/film-app-preview.ts --language en
 *   bun scripts/film-app-preview.ts --target simulator     # the booted simulator
 *
 * On the iPhone (plugged in, unlocked, left alone) the app films itself with
 * iOS's own screen recording, which asks at most once per take, on the phone,
 * to be allowed; the film is copied off the phone. Nothing on the Mac films anything. The
 * showcase never reaches the server and leaves the reader's account untouched.
 * The simulator is filmed by simctl; it stalls now and then, the iPhone does not.
 */
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { $ } from 'bun'

const argv = process.argv.slice(2)
const option = (name: string, fallback: string) =>
  argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback
const LANGUAGE = option('--language', 'fr')
const TARGET = option('--target', 'iphone')
const DEVICE = process.env.SHIORI_DEVICE_ID ?? '00008130-000A2068029A001C'
const BUNDLE = 'com.polyforms.shiori.app'

const repoRoot = join(import.meta.dir, '..')
const shotsDir = join(repoRoot, 'screenshots/preview', LANGUAGE, 'shots')
process.env.DEVELOPER_DIR ??= '/Applications/Xcode.app/Contents/Developer'

type Step = {
  at: number
  action: string
  target?: string
  value?: number
  duration?: number
  text?: Record<string, string>
}
type Scene = { name: string; launch: string[]; length: number; steps: Step[] }
const { scenes } = (await Bun.file(join(import.meta.dir, 'app-preview-scenes.json')).json()) as {
  scenes: Scene[]
}

await mkdir(shotsDir, { recursive: true })

const iPhone = TARGET === 'iphone'

let simulator = ''
if (iPhone) {
  // The app built and installed, its covers copied, the phone unlocked: the
  // capture script does all of it and fails loudly otherwise.
  const probe = join(shotsDir, 'probe.png')
  await $`${join(import.meta.dir, 'device-capture.sh')} home dark ${probe}`
  await rm(probe, { force: true })
} else {
  const { devices } = (await $`xcrun simctl list devices booted -j`.json()) as {
    devices: Record<string, { udid: string }[]>
  }
  simulator = Object.values(devices).flat()[0]?.udid ?? ''
  if (!simulator) throw new Error('No booted simulator: boot the iPhone 17 through DeviceHub first')
  await $`xcrun simctl status_bar ${simulator} override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3 --dataNetwork wifi`
}

/** Every scene in one reel: one opening of the app, one film, one "allow" on the phone at most. */
const reel = {
  record: iPhone,
  scenes: scenes.map((scene) => ({
    name: scene.name,
    screen: scene.launch[0] === '-showcase-screen' ? scene.launch[1] : undefined,
    tab: scene.launch[0] === '-showcase-tab' ? scene.launch[1] : undefined,
    length: scene.length,
    steps: scene.steps.map(({ text, ...step }) =>
      text ? { ...step, text: text[LANGUAGE] } : step,
    ),
  })),
}
const launchArguments = [
  '-showcase',
  '-showcase-appearance',
  'dark',
  '-showcase-demo',
  JSON.stringify(reel),
  '-AppleLanguages',
  `(${LANGUAGE})`,
  '-AppleLocale',
  LANGUAGE === 'en' ? 'en_US' : 'fr_FR',
]
/** What the app takes to play the reel: 1.5 s, then 2.7 s of lead and the length and 0.6 s per scene. */
const playing = 1.5 + scenes.reduce((sum, scene) => sum + 2.7 + scene.length + 0.6, 0) + 1.5
const film = join(shotsDir, 'all.mov')
const container = ['--domain-type', 'appDataContainer', '--domain-identifier', BUNDLE]

/** Whether the app left its "filmed" mark. */
const filmed = async () => {
  const listing = join(shotsDir, 'files.json')
  await $`xcrun devicectl device info files -q --device ${DEVICE} ${container} --subdirectory Documents -j ${listing}`
    .quiet()
    .nothrow()
  const text = (await Bun.file(listing).exists()) ? await Bun.file(listing).text() : ''
  await rm(listing, { force: true })
  return text.includes('preview.done')
}

console.log(`==> Filming ${scenes.length} scenes (${playing.toFixed(0)} s)`)
if (iPhone) {
  const launched = join(shotsDir, 'launch.json')
  await $`xcrun devicectl device process launch -q --device ${DEVICE} --terminate-existing -j ${launched} ${BUNDLE} -- ${launchArguments}`.quiet()
  const pid = (await Bun.file(launched).json()).result?.process?.processIdentifier
  await rm(launched, { force: true })
  await Bun.sleep(playing * 1000)
  // The take waits for the reader to allow the recording on the phone, when iOS asks.
  let waited = 0
  while (!(await filmed())) {
    if (waited === 0)
      console.log('    waiting for the recording (allow it on the iPhone if it asks: up to 10 min)')
    waited += 2
    if (waited > 600) throw new Error('The iPhone never finished filming')
    await Bun.sleep(2000)
  }
  await $`xcrun devicectl device copy from -q --device ${DEVICE} ${container} --source Documents/preview.mp4 --destination ${film}`.quiet()
  // The reader's own app is back on its next opening, not the showcase.
  if (pid)
    await $`xcrun devicectl device process terminate -q --device ${DEVICE} --pid ${pid}`
      .quiet()
      .nothrow()
} else {
  // The camera first, the app second: the film holds every scene.
  const camera = Bun.spawn(
    ['xcrun', 'simctl', 'io', simulator, 'recordVideo', '--codec=h264', '--force', film],
    { stdout: 'ignore', stderr: 'ignore' },
  )
  await Bun.sleep(1500)
  await $`xcrun simctl launch --terminate-running-process ${simulator} ${BUNDLE} ${launchArguments}`.quiet()
  await Bun.sleep(playing * 1000)
  camera.kill('SIGINT')
  await camera.exited
}
console.log(film)
