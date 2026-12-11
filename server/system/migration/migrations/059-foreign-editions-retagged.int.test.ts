import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { foreignEditionsRetagged } = await import(
  '~/system/migration/migrations/059-foreign-editions-retagged'
)
const { EDITION_CORRECTIONS } = await import(
  '~/system/migration/migrations/059-foreign-editions-retagged.data'
)

let fake = resetFakeFirestore()
const migrate = () => foreignEditionsRetagged.migrate({ db: fakeDb() as never })

const book = (id: string, fields: Record<string, unknown>) =>
  fake.seed('books', id, { id, userId: 'reader', format: 'book', subgenres: [], ...fields })

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('users', 'reader', { language: 'en' })
})

describe('migration 59: foreign editions retagged', () => {
  test('a shelf book tagged Spanish takes the language its spine is printed in', async () => {
    book('a', { title: 'Žitija svetaca', authors: ['Li Bardugo'], language: 'es' })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    expect(fake.data('books', 'a')).toMatchObject({ language: 'sr', title: 'Žitija svetaca' })
  })

  test('another language’s edition is dropped, its ISBN, cover and pages', async () => {
    book('a', {
      title: 'Sumrak',
      authors: ['Stepen Majer'],
      language: 'es',
      isbn13: '9788466332965',
      publishedCoverUrl: 'https://m.media-amazon.com/images/P/8466332960.jpg',
      pageCount: 512,
      synopsis: 'Bella moves to Forks.',
    })

    await migrate()

    const stored = fake.data('books', 'a')
    expect(stored).toMatchObject({ language: 'sr', synopsis: 'Bella moves to Forks.' })
    expect(stored?.isbn13).toBeUndefined()
    expect(stored?.publishedCoverUrl).toBeUndefined()
    expect(stored?.pageCount).toBeUndefined()
  })

  test('a Laguna book takes its edition and its series moves to the Serbian catalogue', async () => {
    fake.seed('series', 'magnus-ceis-i-bogovi-asgarda--rik-dzordan~fr', {
      name: 'Magnus Chase et les Dieux d’Asgard',
    })
    book('a', {
      title: 'Mač leta',
      authors: ['Rik Džordan'],
      language: 'fr',
      publisher: 'Laguna',
      awaitingDescription: true,
      series: {
        saga: 'magnus-ceis-i-bogovi-asgarda--rik-dzordan',
        id: 'magnus-ceis-i-bogovi-asgarda--rik-dzordan~fr',
        name: 'Magnus Chase et les Dieux d’Asgard',
        volume: 1,
        kind: 'main',
      },
    })

    await migrate()

    const stored = fake.data('books', 'a')
    expect(stored).toMatchObject({
      language: 'sr',
      isbn13: '9788652145850',
      publisher: 'Laguna',
      series: {
        saga: 'magnus-ceis-i-bogovi-asgarda--rik-dzordan',
        id: 'magnus-ceis-i-bogovi-asgarda--rik-dzordan~sr',
        name: 'Magnus Čejs i bogovi Asgarda',
        volume: 1,
        kind: 'main',
      },
    })
    expect(String(stored?.publishedCoverUrl)).toStartWith('https://laguna.oozmi-cdn.com/')
    expect(stored?.awaitingDescription).toBeUndefined()
    expect(fake.data('series', 'magnus-ceis-i-bogovi-asgarda--rik-dzordan~fr')).toBeNull()
  })

  test('the subgenres written in the guessed language are written in the edition’s', async () => {
    book('a', {
      title: 'Slomi mi srce',
      authors: ['Ket T. Mejsen'],
      language: 'es',
      subgenres: [
        { label: 'Romántica', language: 'es' },
        { label: 'Contemporary Romance', language: 'es' },
      ],
    })
    book('b', { title: 'Faust', authors: ['Johann Wolfgang Gete'], language: 'ru' })

    await migrate()

    expect(fake.data('books', 'a')?.subgenres).toEqual([
      { label: 'Savremena Ljubavna Priča', language: 'sr' },
      { label: 'Od Neprijatelja Do Ljubavnika', language: 'sr' },
    ])
    expect(fake.data('books', 'b')).toMatchObject({
      language: 'sr',
      authors: ['Johan Volfgang Gete'],
    })
  })

  test('the title another edition replaced is put back', async () => {
    book('a', { title: 'Game On', authors: ['Navessa Allen'], language: 'en' })
    book('b', { title: 'drzava i sloboda', authors: [], language: 'en' })

    await migrate()

    expect(fake.data('books', 'a')).toMatchObject({ title: 'Igra počinje', language: 'sr' })
    expect(fake.data('books', 'b')).toMatchObject({
      title: 'Država i sloboda',
      authors: ['Mihail Bakunjin'],
      language: 'sr',
    })
  })

  test('a book the corrections do not name, or another reader’s same title, is left alone', async () => {
    book('a', { title: 'Komi Can’t Communicate', authors: ['Tomohito Oda'], language: 'en' })
    book('b', { title: 'Sumrak', authors: ['Stephenie Meyer'], language: 'es' })

    expect(await migrate()).toEqual({ ok: true, transformed: 0 })

    expect(fake.data('books', 'a')).toMatchObject({ language: 'en' })
    expect(fake.data('books', 'b')).toMatchObject({ language: 'es' })
  })

  test('every correction holds values its primitives accept', async () => {
    for (const [key, correction] of Object.entries(EDITION_CORRECTIONS)) {
      const [title, authors, language] = key.split(' | ')
      book(key, {
        title,
        authors: authors ? authors.split(', ') : [],
        language,
        series: { saga: 'saga', id: `saga~${language}` },
      })
      expect(['sr', 'hr']).toContain(correction.language)
    }

    expect(await migrate()).toEqual({
      ok: true,
      transformed: Object.keys(EDITION_CORRECTIONS).length,
    })
  })
})
