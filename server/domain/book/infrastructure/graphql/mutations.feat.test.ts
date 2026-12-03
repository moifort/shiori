import { afterEach, beforeEach, describe, expect, mock, setSystemTime, spyOn, test } from 'bun:test'
import { graphql } from 'graphql'
import type { AudibleAsin } from '~/domain/audible/types'
import type { BookId } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore, startFakeRequest } from '~/test/fake-firestore'
import { offlineCatalogues } from '~/test/offline-catalogues'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
offlineCatalogues()

// Covers are signed by the real object store, which needs a bucket. The library
// is what is under test here, not the signing, so it is stubbed away.
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))

const { schema } = await import('~/domain/shared/graphql/schema')
const { BookCommand } = await import('~/domain/book/command')

const userId = 'reader-1' as UserId

beforeEach(() => {
  resetFakeFirestore()
})

// A test that freezes the clock hands the real one back to the next.
afterEach(() => {
  setSystemTime()
})

const execute = (source: string) => graphql({ schema, source, contextValue: { event: {}, userId } })

/** A request from an app set to French. `execute` speaks English, the fallback
 *  of a request that names no language. */
const executeInFrench = (source: string) =>
  graphql({
    schema,
    source,
    contextValue: { event: { node: { req: { headers: { 'accept-language': 'fr-FR' } } } }, userId },
  })

const addBook = async (title: string, status = 'TO_READ') => {
  const result = await execute(
    `mutation { addBook(input: { title: "${title}", status: ${status} }) { id title status } }`,
  )
  expect(result.errors).toBeUndefined()
  return (result.data as { addBook: { id: string } }).addBook
}

describe('cataloguing through the API', () => {
  test('adds a book and returns it on the pile', async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Le Nom du vent" }) { title status hidden rating } }',
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.addBook).toEqual({
      title: 'Le Nom du vent',
      status: 'TO_READ',
      hidden: false,
      rating: null,
    })
  })

  test('records the screen a book was added from, and none for an older build', async () => {
    const fromFriend = await execute(
      'mutation { addBook(input: { title: "Dune", origin: { kind: FRIEND, friendName: "Léa" } }) ' +
        '{ origin { kind friendName } } }',
    )
    const fromScan = await execute(
      'mutation { addBook(input: { title: "Hypérion", origin: { kind: SCAN, friendName: "Léa" } }) ' +
        '{ origin { kind friendName } } }',
    )
    const unknown = await execute(
      'mutation { addBook(input: { title: "Ubik" }) { origin { kind } } }',
    )

    expect(fromFriend.data?.addBook).toEqual({ origin: { kind: 'FRIEND', friendName: 'Léa' } })
    expect(fromScan.data?.addBook).toEqual({ origin: { kind: 'SCAN', friendName: null } })
    expect(unknown.data?.addBook).toEqual({ origin: null })
  })

  // A book whose edition nothing names is in the language the reader's app
  // speaks: on a row of no language it showed its saga twice.
  test('takes a book that names no language to be in the language of the app', async () => {
    const french = await executeInFrench(
      'mutation { addBook(input: { title: "Le Crime de l’Orient-Express" }) { language } }',
    )
    const english = await execute('mutation { addBook(input: { title: "Dune" }) { language } }')
    const named = await executeInFrench(
      'mutation { addBook(input: { title: "Fourth Wing", language: EN }) { language } }',
    )

    expect(french.data?.addBook).toEqual({ language: 'FR' })
    expect(english.data?.addBook).toEqual({ language: 'EN' })
    expect(named.data?.addBook).toEqual({ language: 'EN' })
  })

  test('takes a book whose language the reader clears back to the language of the app', async () => {
    const created = await execute(
      'mutation { addBook(input: { title: "Dune", language: EN }) { id } }',
    )
    const { id } = (created.data as { addBook: { id: string } }).addBook

    const cleared = await executeInFrench(
      `mutation { updateBook(id: "${id}", input: { language: null }) { language } }`,
    )

    expect(cleared.errors).toBeUndefined()
    expect(cleared.data?.updateBook).toEqual({ language: 'FR' })
  })

  test('catalogues a manga as a manga, and a correction changes only the format', async () => {
    const created = await execute(
      'mutation { addBook(input: { title: "One Piece", format: MANGA }) { id format } }',
    )
    expect(created.errors).toBeUndefined()
    const book = (created.data as { addBook: { id: string; format: string } }).addBook
    expect(book.format).toBe('MANGA')

    const corrected = await execute(
      `mutation { updateBook(id: "${book.id}", input: { format: BANDE_DESSINEE }) { title format } }`,
    )

    expect(corrected.errors).toBeUndefined()
    expect(corrected.data?.updateBook).toEqual({ title: 'One Piece', format: 'BANDE_DESSINEE' })
  })

  test('corrects the running time and the narrators of an audiobook', async () => {
    const created = await execute(
      'mutation { addBook(input: { title: "Dune", format: AUDIOBOOK }) { id } }',
    )
    const { id } = (created.data as { addBook: { id: string } }).addBook

    const corrected = await execute(
      `mutation { updateBook(id: "${id}", input: { durationMinutes: 870, ` +
        'narrators: ["Simon Vance"] }) { durationMinutes narrators } }',
    )

    expect(corrected.errors).toBeUndefined()
    expect(corrected.data?.updateBook).toEqual({ durationMinutes: 870, narrators: ['Simon Vance'] })

    const cleared = await execute(
      `mutation { updateBook(id: "${id}", input: { durationMinutes: null }) { durationMinutes } }`,
    )
    expect(cleared.data?.updateBook).toEqual({ durationMinutes: null })
  })

  test('sets the cover of a book the scan found none for, and clears it again', async () => {
    const book = await addBook('Gataca')
    const url = 'https://covers.openlibrary.org/b/isbn/9782265094116-L.jpg'

    const set = await execute(
      `mutation { updateBook(id: "${book.id}", input: { coverUrl: "${url}" }) { coverUrl } }`,
    )

    expect(set.errors).toBeUndefined()
    expect(set.data?.updateBook).toEqual({ coverUrl: url })

    const cleared = await execute(
      `mutation { updateBook(id: "${book.id}", input: { coverUrl: null }) { coverUrl } }`,
    )
    expect(cleared.data?.updateBook).toEqual({ coverUrl: null })
  })

  test('refuses a cover the app could never draw', async () => {
    const book = await addBook('Gataca')

    const refused = await execute(
      `mutation { updateBook(id: "${book.id}", input: { coverUrl: "http://example.com/a.jpg" }) { id } }`,
    )

    expect(refused.errors?.[0]).toBeDefined()
  })

  test('puts a book in a saga by hand, groups it there, and takes it out again', async () => {
    const created = await execute(
      'mutation { addBook(input: { title: "Gataca", authors: ["Franck Thilliez"] }) { id } }',
    )
    const { id } = (created.data as { addBook: { id: string } }).addBook

    const placed = await execute(
      `mutation { updateBook(id: "${id}", input: { series: { name: "Sharko", volume: 2 } }) ` +
        '{ series { id name volume kind } } }',
    )

    expect(placed.errors).toBeUndefined()
    expect(placed.data?.updateBook).toEqual({
      series: { id: 'sharko--franck-thilliez~en', name: 'Sharko', volume: 2, kind: 'MAIN' },
    })
    const library = await execute('{ library { series books { title } } }')
    expect(library.data?.library).toEqual([{ series: 'Sharko', books: [{ title: 'Gataca' }] }])

    const cleared = await execute(
      `mutation { updateBook(id: "${id}", input: { series: null }) { series { id } } }`,
    )
    expect(cleared.data?.updateBook).toEqual({ series: null })
  })

  test('refuses to start a saga for a book with no author', async () => {
    const book = await addBook('Gataca')

    const refused = await execute(
      `mutation { updateBook(id: "${book.id}", input: { series: { name: "Sharko" } }) { id } }`,
    )

    expect(refused.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('corrects the reading dates of a read book', async () => {
    const book = await addBook('Gataca')
    await execute(`mutation { setReadingStatus(id: "${book.id}", status: READ) { id } }`)

    const corrected = await execute(
      `mutation { updateBook(id: "${book.id}", input: { ` +
        'startedAt: "2026-03-01T12:00:00.000Z", finishedAt: "2026-03-12T12:00:00.000Z" }) ' +
        '{ startedAt finishedAt } }',
    )

    expect(corrected.errors).toBeUndefined()
    expect(corrected.data?.updateBook).toEqual({
      startedAt: '2026-03-01T12:00:00.000Z',
      finishedAt: '2026-03-12T12:00:00.000Z',
    })
  })

  test('catalogues a book read with the dates the reader set', async () => {
    const added = await execute(
      'mutation { addBook(input: { title: "Gataca", status: READ, ' +
        'startedAt: "2026-03-01T12:00:00.000Z", finishedAt: "2026-03-12T12:00:00.000Z" }) ' +
        '{ status startedAt finishedAt } }',
    )

    expect(added.errors).toBeUndefined()
    expect(added.data?.addBook).toEqual({
      status: 'READ',
      startedAt: '2026-03-01T12:00:00.000Z',
      finishedAt: '2026-03-12T12:00:00.000Z',
    })
  })

  test('refuses to catalogue a book on the pile with a start date', async () => {
    const refused = await execute(
      'mutation { addBook(input: { title: "Gataca", startedAt: "2026-03-01T12:00:00.000Z" }) ' +
        '{ id } }',
    )

    expect(refused.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('refuses a finish date before the start', async () => {
    const book = await addBook('Gataca')
    await execute(`mutation { setReadingStatus(id: "${book.id}", status: READ) { id } }`)

    const refused = await execute(
      `mutation { updateBook(id: "${book.id}", input: { ` +
        'startedAt: "2026-03-12T12:00:00.000Z", finishedAt: "2026-03-01T12:00:00.000Z" }) { id } }',
    )

    expect(refused.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('records the page reached and reads the progress off it', async () => {
    const added = await execute(
      'mutation { addBook(input: { title: "Le Nom du vent", pageCount: 662 }) { id } }',
    )
    const { id } = (added.data as { addBook: { id: string } }).addBook

    const recorded = await execute(
      `mutation { recordReadingPage(id: "${id}", page: 214) { status currentPage readingProgress } }`,
    )

    expect(recorded.errors).toBeUndefined()
    expect(recorded.data?.recordReadingPage).toEqual({
      status: 'READING',
      currentPage: 214,
      readingProgress: 32,
    })
  })

  test('refuses a page past the last one', async () => {
    const added = await execute(
      'mutation { addBook(input: { title: "Le Nom du vent", pageCount: 662 }) { id } }',
    )
    const { id } = (added.data as { addBook: { id: string } }).addBook

    const refused = await execute(`mutation { recordReadingPage(id: "${id}", page: 700) { id } }`)

    expect(refused.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('marks a book dropped, and a rating leaves it dropped', async () => {
    const book = await addBook('Le Maître du Haut Château', 'READING')

    await execute(`mutation { setReadingStatus(id: "${book.id}", status: DROPPED) { id } }`)
    const rated = await execute(
      `mutation { rateBook(id: "${book.id}", rating: 1) { status finishedAt } }`,
    )

    expect(rated.errors).toBeUndefined()
    expect(rated.data?.rateBook).toEqual({ status: 'DROPPED', finishedAt: null })
  })

  // The cover `scanBook` found rides back through `addBook`, and is what every
  // later read of the book draws.
  test('keeps the publisher cover a scan found and reads it back', async () => {
    const cover = 'https://covers.openlibrary.org/b/isbn/9782352943556-M.jpg?default=false'
    const created = await execute(
      `mutation { addBook(input: { title: "Le Nom du vent", coverUrl: "${cover}" }) { id coverUrl } }`,
    )
    expect(created.errors).toBeUndefined()
    const book = (created.data as { addBook: { id: string; coverUrl: string } }).addBook
    expect(book.coverUrl).toBe(cover)

    const read = await execute(`query { book(id: "${book.id}") { coverUrl } }`)

    expect(read.errors).toBeUndefined()
    expect(read.data?.book).toEqual({ coverUrl: cover })
  })

  test('draws no cover for a book typed by hand', async () => {
    const result = await execute('mutation { addBook(input: { title: "Sans ISBN" }) { coverUrl } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.addBook).toEqual({ coverUrl: null })
  })

  test('refuses a cover served over plain HTTP, as bad input', async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Le Nom du vent", coverUrl: "http://example.com/c.jpg" }) { id } }',
    )

    expect(result.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  // The scalar reuses the brand's Zod constructor, so a bad value must come back
  // as something the client can show, not as a 500.
  test('refuses an ISBN whose check digit does not match, as bad input', async () => {
    const book = await addBook('Le Nom du vent')

    const result = await execute(
      `mutation { updateBook(id: "${book.id}", input: { isbn13: "9780756404742" }) { id } }`,
    )

    expect(result.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('reports a book the reader does not own as NOT_FOUND', async () => {
    const result = await execute('mutation { rateBook(id: "does-not-exist", rating: 4) { id } }')

    expect(result.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })
})

describe('recording who recommended a book through the API', () => {
  test('stores the recommendation, reads it back, and clears it on null', async () => {
    const book = await addBook('Le Nom du vent')

    const recommended = await execute(
      `mutation { setBookRecommendation(id: "${book.id}", recommendation: { recommenderName: "Marie Curie", comment: "Lis-le cet été." }) { recommendation { recommenderName comment } } }`,
    )
    expect(recommended.errors).toBeUndefined()
    expect(recommended.data?.setBookRecommendation).toEqual({
      recommendation: { recommenderName: 'Marie Curie', comment: 'Lis-le cet été.' },
    })

    const read = await execute(`{ book(id: "${book.id}") { recommendation { recommenderName } } }`)
    expect(read.data?.book).toEqual({ recommendation: { recommenderName: 'Marie Curie' } })

    const cleared = await execute(
      `mutation { setBookRecommendation(id: "${book.id}", recommendation: null) { recommendation { recommenderName } } }`,
    )
    expect(cleared.errors).toBeUndefined()
    expect(cleared.data?.setBookRecommendation).toEqual({ recommendation: null })
  })

  test('clears the recommendation when it names nobody and says nothing', async () => {
    const book = await addBook('Le Nom du vent')
    await execute(
      `mutation { setBookRecommendation(id: "${book.id}", recommendation: { recommenderName: "Marie" }) { id } }`,
    )

    const emptied = await execute(
      `mutation { setBookRecommendation(id: "${book.id}", recommendation: {}) { recommendation { recommenderName } } }`,
    )

    expect(emptied.errors).toBeUndefined()
    expect(emptied.data?.setBookRecommendation).toEqual({ recommendation: null })
  })

  test('refuses a blank name as bad input', async () => {
    const book = await addBook('Le Nom du vent')

    const result = await execute(
      `mutation { setBookRecommendation(id: "${book.id}", recommendation: { recommenderName: "  " }) { id } }`,
    )

    expect(result.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('reports a book the reader does not own as NOT_FOUND', async () => {
    const result = await execute(
      'mutation { setBookRecommendation(id: "nope", recommendation: { recommenderName: "Marie" }) { id } }',
    )

    expect(result.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })

  // The friend's shelf is its own, smaller type: who pressed a book on the
  // reader is theirs to know, like the note.
  test('never shows the recommendation on a friend shelf', () => {
    const friendBook = schema.getType('FriendBook') as { getFields: () => Record<string, unknown> }
    expect(Object.keys(friendBook.getFields())).not.toContain('recommendation')
  })
})

describe('rating through the API', () => {
  test('marks the book read and stamps both reading dates', async () => {
    const book = await addBook('Le Nom du vent')

    const result = await execute(
      `mutation { rateBook(id: "${book.id}", rating: 5) { rating status startedAt finishedAt } }`,
    )

    expect(result.errors).toBeUndefined()
    const rated = result.data?.rateBook as Record<string, unknown>
    expect(rated.rating).toBe(5)
    expect(rated.status).toBe('READ')
    expect(rated.startedAt).not.toBeNull()
    expect(rated.finishedAt).not.toBeNull()
  })

  test('takes a half star and reads it back, but no finer step', async () => {
    const book = await addBook('Le Nom du vent')

    const half = await execute(`mutation { rateBook(id: "${book.id}", rating: 3.5) { rating } }`)
    const finer = await execute(`mutation { rateBook(id: "${book.id}", rating: 3.25) { rating } }`)

    expect(half.errors).toBeUndefined()
    expect(half.data?.rateBook).toEqual({ rating: 3.5 })
    expect(finer.errors).toBeDefined()
  })

  test('takes the rating back without moving the book off the read pile', async () => {
    const book = await addBook('Le Nom du vent')
    await execute(`mutation { rateBook(id: "${book.id}", rating: 5) { id } }`)

    const result = await execute(
      `mutation { removeBookRating(id: "${book.id}") { rating status } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.removeBookRating).toEqual({ rating: null, status: 'READ' })
  })
})

describe('saving the edit sheet in one request', () => {
  // The sheet corrects and rates together: one document, run field by field in
  // order, where the second write must see what the first one wrote.
  test('keeps both the correction and the stars', async () => {
    const book = await addBook('Dune')

    const result = await execute(`mutation {
      updateBook(id: "${book.id}", input: { title: "Dune (édition intégrale)" }) { title }
      rateBook(id: "${book.id}", rating: 4) { title rating }
    }`)

    expect(result.errors).toBeUndefined()
    expect(result.data?.rateBook).toEqual({ title: 'Dune (édition intégrale)', rating: 4 })
  })

  // The document the app sends, variables and all: a sheet that clears the
  // stars sends no rating, and the default stands in for the skipped field.
  test('takes the stars back without inventing a rating', async () => {
    const book = await addBook('Dune')
    await execute(`mutation { rateBook(id: "${book.id}", rating: 4) { id } }`)

    const result = await graphql({
      schema,
      source: `mutation SaveBook($id: BookId!, $input: BookEditInput!, $correct: Boolean!,
        $rating: StarRating = 5, $rate: Boolean!, $unrate: Boolean!) {
        updateBook(id: $id, input: $input) @include(if: $correct) { title }
        rateBook(id: $id, rating: $rating) @include(if: $rate) { rating }
        removeBookRating(id: $id) @include(if: $unrate) { title rating }
      }`,
      variableValues: {
        id: book.id,
        input: { title: 'Dune (poche)' },
        correct: true,
        rate: false,
        unrate: true,
      },
      contextValue: { event: {}, userId },
    })

    expect(result.errors).toBeUndefined()
    expect(result.data?.removeBookRating).toEqual({ title: 'Dune (poche)', rating: null })
  })

  test('leaves out what the sheet did not change', async () => {
    const book = await addBook('Dune')

    const result = await execute(`mutation {
      updateBook(id: "${book.id}", input: { title: "Autre" }) @include(if: false) { title }
      rateBook(id: "${book.id}", rating: 3) @include(if: true) { title rating }
    }`)

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({ rateBook: { title: 'Dune', rating: 3 } })
  })
})

describe('correcting a book through the API', () => {
  const addDetailedBook = async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Blacksad", authors: ["Juan Díaz Canales"], ' +
        'publisher: "Dargaud", firstPublishedIn: 2000, synopsis: "Un chat détective.", ' +
        'genre: CRIME, subgenres: ["Noir"], pageCount: 56, isbn13: "9782205049824" }) { id } }',
    )
    expect(result.errors).toBeUndefined()
    return (result.data as { addBook: { id: string } }).addBook
  }

  test('clears every optional field passed as null, and leaves omitted ones alone', async () => {
    const book = await addDetailedBook()

    const result = await execute(
      `mutation { updateBook(id: "${book.id}", input: { publisher: null, firstPublishedIn: null, ` +
        'synopsis: null, pageCount: null, isbn13: null, genre: null, subgenres: null }) ' +
        '{ title authors publisher firstPublishedIn synopsis pageCount isbn13 genre subgenres } }',
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.updateBook).toEqual({
      title: 'Blacksad',
      authors: ['Juan Díaz Canales'],
      publisher: null,
      firstPublishedIn: null,
      synopsis: null,
      pageCount: null,
      isbn13: null,
      genre: null,
      subgenres: [],
    })
  })

  // A genre describes the saga. Corrected on one volume, it is corrected on
  // every volume the reader holds, rather than fourteen times by hand.
  test('applies a genre corrected on one volume to every volume of its saga', async () => {
    const volume = async (number: number) => {
      const result = await execute(
        `mutation { addBook(input: { title: "Dune, part ${number}", genre: FANTASY, ` +
          `series: { id: "dune--frank-herbert", name: "Dune", volume: ${number}, kind: MAIN } }) { id } }`,
      )
      expect(result.errors).toBeUndefined()
      return (result.data as { addBook: { id: string } }).addBook.id
    }
    const first = await volume(1)
    await volume(2)
    await addBook('Alone')

    const result = await execute(
      `mutation { updateBook(id: "${first}", input: { genre: SCIENCE_FICTION, subgenres: ["Space opera"] }) { id } }`,
    )
    expect(result.errors).toBeUndefined()

    const library = await execute('{ library { books { title genre subgenres } } }')
    expect(library.data?.library).toEqual([
      {
        books: [
          { title: 'Dune, part 1', genre: 'SCIENCE_FICTION', subgenres: ['Space Opera'] },
          { title: 'Dune, part 2', genre: 'SCIENCE_FICTION', subgenres: ['Space Opera'] },
        ],
      },
      { books: [{ title: 'Alone', genre: null, subgenres: [] }] },
    ])
  })

  test('leaves the other volumes alone when the correction is not about the genre', async () => {
    const volume = async (number: number) => {
      const result = await execute(
        `mutation { addBook(input: { title: "Dune, part ${number}", genre: FANTASY, ` +
          `series: { id: "dune--frank-herbert", name: "Dune", volume: ${number}, kind: MAIN } }) { id } }`,
      )
      return (result.data as { addBook: { id: string } }).addBook.id
    }
    const first = await volume(1)
    await volume(2)

    await execute(`mutation { updateBook(id: "${first}", input: { pageCount: 600 }) { id } }`)

    const library = await execute('{ library { books { title pageCount } } }')
    expect(library.data?.library).toEqual([
      {
        books: [
          { title: 'Dune, part 1', pageCount: 600 },
          { title: 'Dune, part 2', pageCount: null },
        ],
      },
    ])
  })

  test('proposes the subgenres of the whole library, the most used first', async () => {
    await execute(
      'mutation { addBook(input: { title: "Un", subgenres: ["Jeunesse", "Aventure"] }) { id } }',
    )
    await execute('mutation { addBook(input: { title: "Deux", subgenres: ["Aventure"] }) { id } }')

    const result = await execute('{ subgenres }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.subgenres).toEqual(['Aventure', 'Jeunesse'])
  })

  // The edit form's proposals in one request: its subgenres and its sagas.
  test('proposes the subgenres and the sagas of the library together', async () => {
    const added = await execute(
      'mutation { addBook(input: { title: "Dune", authors: ["Frank Herbert"], subgenres: ["Space opera"] }) { id } }',
    )
    const { id } = (added.data as { addBook: { id: string } }).addBook
    const edited = await execute(
      `mutation { updateBook(id: "${id}", input: { series: { name: "Dune", volume: 1 } }) { id } }`,
    )
    expect(edited.errors).toBeUndefined()
    await addBook('Le Nom du vent')

    const result = await execute('{ vocabulary { subgenres sagas } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.vocabulary).toEqual({ subgenres: ['Space Opera'], sagas: ['Dune'] })
  })

  // Never translated: each label is shown as written, and proposed only to an
  // app in the language it was written in.
  test('tags a typed subgenre with the language of the app, and proposes it only there', async () => {
    const book = await addBook('Un')
    await executeInFrench(
      `mutation { updateBook(id: "${book.id}", input: { subgenres: ["Jeunesse"] }) { id } }`,
    )
    await execute('mutation { addBook(input: { title: "Deux", subgenres: ["Grimdark"] }) { id } }')

    const inFrench = await executeInFrench('{ libraryPage { books { subgenres } } subgenres }')
    expect(inFrench.data).toEqual({
      libraryPage: { books: [{ subgenres: ['Grimdark'] }, { subgenres: ['Jeunesse'] }] },
      subgenres: ['Jeunesse'],
    })
    const inEnglish = await execute('{ subgenres }')
    expect(inEnglish.data).toEqual({ subgenres: ['Grimdark'] })
  })

  // A new book's subgenres come from its scan, written in the edition's language.
  test("tags a new book's subgenres with the language of its edition", async () => {
    await executeInFrench(
      'mutation { addBook(input: { title: "Dune", language: EN, subgenres: ["Space Opera"] }) { id } }',
    )

    expect((await executeInFrench('{ subgenres }')).data).toEqual({ subgenres: [] })
    expect((await execute('{ subgenres }')).data).toEqual({ subgenres: ['Space Opera'] })
  })

  // Editing the list keeps what was there in its own language.
  test('keeps the language of a subgenre left in place when the list is edited', async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Dune", subgenres: ["Space Opera"] }) { id } }',
    )
    const { id } = (result.data as { addBook: { id: string } }).addBook
    await executeInFrench(
      `mutation { updateBook(id: "${id}", input: { subgenres: ["Space Opera", "Roman culte"] }) { id } }`,
    )

    expect((await execute('{ subgenres }')).data).toEqual({ subgenres: ['Space Opera'] })
    expect((await executeInFrench('{ subgenres }')).data).toEqual({ subgenres: ['Roman Culte'] })
  })

  test('reads back the genre and subgenres it was created with', async () => {
    const book = await addDetailedBook()

    const result = await execute(`{ book(id: "${book.id}") { genre subgenres } }`)

    expect(result.errors).toBeUndefined()
    expect(result.data?.book).toEqual({ genre: 'CRIME', subgenres: ['Noir'] })
  })

  test('refuses a genre outside the list', async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Blacksad", genre: NOIR }) { id } }',
    )

    expect(result.errors).toBeDefined()
  })

  test('replaces the authors with none when an empty list is passed', async () => {
    const book = await addDetailedBook()

    const result = await execute(
      `mutation { updateBook(id: "${book.id}", input: { authors: [] }) { authors } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.updateBook).toEqual({ authors: [] })
  })

  // A title is what makes a record a book: it can be corrected, never removed.
  test('ignores a null title rather than erasing it', async () => {
    const book = await addDetailedBook()

    const result = await execute(
      `mutation { updateBook(id: "${book.id}", input: { title: null }) { title } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.updateBook).toEqual({ title: 'Blacksad' })
  })
})

describe('reading the library through the API', () => {
  test('returns standalone books on a shelf with no series', async () => {
    await addBook('Le Nom du vent')

    const result = await execute('{ library { series books { title } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.library).toEqual([{ series: null, books: [{ title: 'Le Nom du vent' }] }])
  })

  test('narrows the library to one reading status', async () => {
    await addBook('En cours', 'READING')
    await addBook('Sur la pile')

    const result = await execute('{ library(status: READING) { books { title } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.library).toEqual([{ books: [{ title: 'En cours' }] }])
  })

  // The shelf the reader touched last is the one they come back for: within a
  // tier, a rating given last lifts its book over one rated before it.
  test('puts the most recently modified book first on the shelf', async () => {
    setSystemTime(new Date('2026-09-14T10:00:00.000Z'))
    const first = await addBook('Premier')
    const second = await addBook('Second')
    await execute(`mutation { rateBook(id: "${second.id}", rating: 4) { id } }`)
    setSystemTime(new Date('2026-09-14T10:01:00.000Z'))
    await execute(`mutation { rateBook(id: "${first.id}", rating: 5) { id } }`)

    const result = await execute('{ library { books { title } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.library).toEqual([{ books: [{ title: 'Premier' }, { title: 'Second' }] }])
  })

  test('serves the library a page at a time, the last book as the cursor', async () => {
    // One minute apart on a frozen clock: three books added in the same
    // millisecond tie, and the tie falls back on the alphabet.
    setSystemTime(new Date('2026-09-14T10:00:00.000Z'))
    await addBook('Trois')
    setSystemTime(new Date('2026-09-14T10:01:00.000Z'))
    await addBook('Deux')
    setSystemTime(new Date('2026-09-14T10:02:00.000Z'))
    const last = await addBook('Un')

    const first = await execute('{ libraryPage(limit: 2) { hasMore books { id title } } }')
    expect(first.errors).toBeUndefined()
    const page = first.data?.libraryPage as {
      hasMore: boolean
      books: { id: string; title: string }[]
    }
    expect(page.hasMore).toBe(true)
    expect(page.books.map((book) => book.title)).toEqual(['Un', 'Deux'])
    expect(page.books[0].id).toBe(last.id)

    const cursor = page.books[1].id
    const second = await execute(
      `{ libraryPage(limit: 2, after: "${cursor}") { hasMore books { title } } }`,
    )
    expect(second.data?.libraryPage).toEqual({ hasMore: false, books: [{ title: 'Trois' }] })
  })

  // A heart on an unrated book is five stars, and a rating marks the book read: both hearts land
  // on the read shelf, and the page keeps them apart from the rest of the pile.
  test('narrows a library page to the favourites', async () => {
    await addBook('Pile ordinaire')
    const kept = await addBook('Pile aimée')
    const reading = await addBook('Lecture aimée', 'READING')
    for (const { id } of [kept, reading])
      await execute(`mutation { setBookFavorite(id: "${id}", favorite: true) { id } }`)

    const result = await execute(
      '{ libraryPage(favorite: true) { books { title status rating favorite } } }',
    )

    expect(result.errors).toBeUndefined()
    const books = (result.data as { libraryPage: { books: { title: string }[] } }).libraryPage.books
    expect(books.map((book) => book.title).sort()).toEqual(['Lecture aimée', 'Pile aimée'])
    for (const book of books)
      expect(book).toMatchObject({ status: 'READ', rating: 5, favorite: true })
  })

  test('has no saga to show before any book carries one', async () => {
    await addBook('Le Nom du vent')

    const result = await execute('{ mySeries { state ownedCount } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.mySeries).toEqual([])
  })
})

describe('a book that came from a scan', () => {
  // The scan resolves the saga server-side and hands it to the app; addBook is
  // the only way it comes back. Without this field a scanned book never joined
  // its series, and the library never grouped it.
  test('keeps the series it was scanned with, and groups under it', async () => {
    const result = await execute(`
      mutation {
        addBook(input: {
          title: "Le Nom du vent"
          authors: ["Patrick Rothfuss"]
          series: {
            id: "chronique-du-tueur-de-roi--patrick-rothfuss"
            name: "Chronique du tueur de roi"
            volume: 1
            kind: MAIN
          }
        }) { series { name volume kind } }
      }
    `)

    expect(result.errors).toBeUndefined()
    expect(result.data?.addBook).toEqual({
      series: { name: 'Chronique du tueur de roi', volume: 1, kind: 'MAIN' },
    })

    const library = await execute('{ library { series books { title } } }')
    expect(library.data?.library).toEqual([
      { series: 'Chronique du tueur de roi', books: [{ title: 'Le Nom du vent' }] },
    ])
  })
})

describe('picking a cover through the API', () => {
  // A picked address is checked to serve an image: a shop's page does not.
  beforeEach(() => {
    spyOn(globalThis, 'fetch').mockImplementation(
      (async (url: string) =>
        new Response(null, {
          headers: url.includes('shoparize')
            ? { 'content-type': 'text/html' }
            : { 'content-type': 'image/jpeg', 'content-length': '250000' },
        })) as unknown as typeof fetch,
    )
  })
  afterEach(() => {
    ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
  })

  // No author and no ISBN: nothing is asked of Amazon or Open Library.
  const scanned = 'https://covers.openlibrary.org/b/isbn/9782352949329-L.jpg?default=false'
  const picked = 'https://m.media-amazon.com/images/P/2253151378.01._SCLZZZZZZZ_.jpg'
  const aScannedBook = async () => {
    const result = await execute(
      `mutation { addBook(input: { title: "Le Nom du vent", coverUrl: "${scanned}" }) { id } }`,
    )
    return (result.data as { addBook: { id: string } }).addBook
  }

  test('offers the covers held, then draws the book with the one picked', async () => {
    const book = await aScannedBook()

    const offered = await execute(`{ bookCoverChoices(id: "${book.id}") { source url current } }`)
    expect(offered.errors).toBeUndefined()
    expect(offered.data?.bookCoverChoices).toEqual([
      { source: 'OPEN_LIBRARY', url: scanned, current: true },
    ])

    const chosen = await execute(
      `mutation { chooseBookCover(id: "${book.id}", url: "${picked}") { coverUrl } }`,
    )
    expect(chosen.errors).toBeUndefined()
    expect(chosen.data?.chooseBookCover).toEqual({ coverUrl: picked })

    const after = await execute(`{ bookCoverChoices(id: "${book.id}") { source current } }`)
    expect(after.data?.bookCoverChoices).toEqual([
      { source: 'AMAZON', current: true },
      { source: 'OPEN_LIBRARY', current: false },
    ])
  })

  test('refuses an address that leads to a shop’s page rather than to an image', async () => {
    const book = await aScannedBook()

    const result = await execute(
      `mutation { chooseBookCover(id: "${book.id}", url: "https://www.shoparize.com/fr/p/dernier-combat") { id } }`,
    )

    expect(result.errors?.[0]?.extensions?.code).toBe('COVER_NOT_AN_IMAGE')
  })

  test('refuses the photo of a book that has none', async () => {
    const book = await aScannedBook()

    const result = await execute(`mutation { chooseBookCover(id: "${book.id}") { id } }`)

    expect(result.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
  })

  test('says a book that is not there', async () => {
    const result = await execute('{ bookCoverChoices(id: "gone") { url } }')

    expect(result.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })

  test('still takes an address typed in an older edit form, as a cover picked', async () => {
    const book = await aScannedBook()

    const typed = await execute(
      `mutation { updateBook(id: "${book.id}", input: { coverUrl: "${picked}" }) { coverUrl } }`,
    )
    expect(typed.data?.updateBook).toEqual({ coverUrl: picked })

    const cleared = await execute(
      `mutation { updateBook(id: "${book.id}", input: { coverUrl: null }) { coverUrl } }`,
    )
    expect(cleared.data?.updateBook).toEqual({ coverUrl: null })
  })
})

describe('keeping a book to oneself', () => {
  test('flips the hidden flag', async () => {
    const book = await addBook('Le Nom du vent')

    const result = await execute(
      `mutation { setBookHidden(id: "${book.id}", hidden: true) { hidden } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.setBookHidden).toEqual({ hidden: true })
  })
})

describe('an audiobook imported from Audible', () => {
  const importedAudiobook = async () => {
    const created = await execute(
      'mutation { addBook(input: { title: "Dune", format: AUDIOBOOK }) { id } }',
    )
    expect(created.errors).toBeUndefined()
    const { id } = (created.data as { addBook: { id: BookId } }).addBook
    await BookCommand.linkToAudible(userId, id, 'B002V1OF70' as AudibleAsin)
    return id
  }

  const connectAudible = (marketplace: string) =>
    fakeDb()
      .collection('audible-connections')
      .doc(userId)
      .set({
        userId,
        account: { marketplace, connectedAt: new Date() },
      })

  test('links to its page on the reader’s Audible store', async () => {
    const id = await importedAudiobook()
    await connectAudible('fr')
    startFakeRequest()

    const read = await execute(`{ book(id: "${id}") { audibleUrl } }`)

    expect(read.errors).toBeUndefined()
    expect(read.data?.book).toEqual({ audibleUrl: 'https://www.audible.fr/pd/B002V1OF70' })
  })

  test('has no link once the account is unlinked', async () => {
    const id = await importedAudiobook()
    startFakeRequest()

    const read = await execute(`{ book(id: "${id}") { audibleUrl } }`)

    expect(read.data?.book).toEqual({ audibleUrl: null })
  })

  test('a book that never came from Audible has no link', async () => {
    await connectAudible('fr')
    const book = await addBook('Le Nom du vent')

    const read = await execute(`{ book(id: "${book.id}") { audibleUrl } }`)

    expect(read.data?.book).toEqual({ audibleUrl: null })
  })
})

describe('paper and screen through the API', () => {
  test('a book is held on paper unless the app says otherwise', async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Dune", authors: ["Frank Herbert"] }) { format media } }',
    )

    expect(result.data?.addBook).toEqual({ format: 'BOOK', media: ['PRINT'] })
  })

  // An installed build still sends EBOOK.
  test('an EBOOK sent by an older build is a book held on a screen', async () => {
    const result = await execute(
      'mutation { addBook(input: { title: "Dune", authors: ["Frank Herbert"], format: EBOOK }) { format media } }',
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.addBook).toEqual({ format: 'BOOK', media: ['DIGITAL'] })
  })

  test('the Kindle copy of a paperback joins its record', async () => {
    const paperback = await execute(
      'mutation { addBook(input: { title: "Dune", authors: ["Frank Herbert"] }) { id } }',
    )
    const kindle = await execute(
      'mutation { addBook(input: { title: "Dune", authors: ["Frank Herbert"], media: [DIGITAL] }) { id media } }',
    )

    expect(kindle.data?.addBook).toEqual({
      id: (paperback.data as { addBook: { id: string } }).addBook.id,
      media: ['PRINT', 'DIGITAL'],
    })
  })

  test('the media are corrected, and an empty list is ignored', async () => {
    const { id } = await addBook('Dune')

    const both = await execute(
      `mutation { updateBook(id: "${id}", input: { media: [DIGITAL, PRINT] }) { media } }`,
    )
    const ignored = await execute(
      `mutation { updateBook(id: "${id}", input: { media: [] }) { media } }`,
    )

    expect(both.data?.updateBook).toEqual({ media: ['PRINT', 'DIGITAL'] })
    expect(ignored.data?.updateBook).toEqual({ media: ['PRINT', 'DIGITAL'] })
  })
})

describe('a volume not out yet in its edition', () => {
  const saga = 'dans-la-toile-du-temps--adrian-tchaikovsky'

  // Dans la toile du temps in French: three volumes translated, the fourth
  // out in English only, kept by a reader on their French pile.
  const seedFrenchCatalogue = () =>
    resetFakeFirestore().seed('series', `${saga}~fr`, {
      id: `${saga}~fr`,
      saga: saga,
      language: 'fr',
      name: 'Dans la toile du temps',
      author: 'Adrian Tchaikovsky',
      catalogedAt: new Date('2026-09-22T15:38:08Z'),
      volumes: [
        ...[1, 2, 3].map((number) => ({
          number,
          title: `Tome ${number}`,
          kind: 'main',
          publishedIn: 2020 + number,
          releases: { fr: `${2020 + number}-03-12` },
        })),
        { number: 4, title: 'Children of Strife', kind: 'main', publishedIn: 2026 },
      ],
    })

  const addVolume = async (title: string, volume: number) => {
    const result = await execute(
      `mutation { addBook(input: { title: "${title}", authors: ["Adrian Tchaikovsky"], ` +
        `language: FR, series: { id: "${saga}", name: "Dans la toile du temps", ` +
        `volume: ${volume}, kind: MAIN } }) { forthcoming } }`,
    )
    expect(result.errors).toBeUndefined()
    return (result.data as { addBook: { forthcoming: boolean } }).addBook.forthcoming
  }

  test('says so on the book, and says nothing of a volume translated already', async () => {
    seedFrenchCatalogue()
    expect(await addVolume('Children of Strife', 4)).toBe(true)
    expect(await addVolume('Tome 3', 3)).toBe(false)
  })

  test('says nothing of a standalone book', async () => {
    const result = await execute('mutation { addBook(input: { title: "Dune" }) { forthcoming } }')
    expect(result.data?.addBook).toEqual({ forthcoming: false })
  })
})
