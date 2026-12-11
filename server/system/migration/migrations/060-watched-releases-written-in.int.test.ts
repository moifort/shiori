import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { watchedReleasesWrittenIn } = await import(
  '~/system/migration/migrations/060-watched-releases-written-in'
)

let fake = resetFakeFirestore()
const migrate = () => watchedReleasesWrittenIn.migrate({ db: fakeDb() as never })

const saga = 'komi-can-t-communicate--tomohito-oda'
const catalogue = (volumes: Record<string, unknown>[]) =>
  fake.seed('series', `${saga}~en`, {
    id: `${saga}~en`,
    saga,
    language: 'en',
    name: "Komi Can't Communicate",
    author: 'Tomohito Oda',
    catalogedAt: new Date('2026-12-09'),
    volumes,
  })
const watch = () =>
  fake.seed('saga-watches', `${saga}--en`, {
    key: `${saga}--en`,
    seriesId: saga,
    language: 'en',
    name: "Komi Can't Communicate",
    checkedAt: new Date('2026-12-09'),
    volumes: [
      { number: 1, title: 'Vol. 1', date: '2019-06-11', coverUrl: 'https://covers.example/1.jpg' },
    ],
  })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('migration 60: watched releases written in', () => {
  test('a catalogue built during its lookup takes the covers and dates it lost', async () => {
    catalogue([{ number: 1, title: "Komi Can't Communicate", kind: 'main', publishedIn: 2019 }])
    watch()

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    const volumes = fake.data('series', `${saga}~en`)?.volumes as Record<string, unknown>[]
    const volume = volumes[0]
    expect(volume?.covers).toEqual({ en: 'https://covers.example/1.jpg' })
    expect(volume?.releases).toEqual({ en: '2019-06-11' })
  })

  test('a catalogue holding what its watch found, or none at all, is left alone', async () => {
    watch()
    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('series', `${saga}~en`)).toBeNull()

    catalogue([
      {
        number: 1,
        title: "Komi Can't Communicate",
        kind: 'main',
        releases: { en: '2019-06-11' },
        covers: { en: 'https://covers.example/1.jpg' },
      },
    ])
    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
  })
})
