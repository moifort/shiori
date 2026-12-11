import { describe, expect, test } from 'bun:test'
import { Isbn13, Publisher } from '~/domain/book/primitives'
import {
  boxOf,
  EDITIONS_SHOWN,
  editionsToShow,
  heldFormatOf,
  inChecklistOrder,
  inReadingOrder,
  isConfirmedEdition,
  isSameAuthor,
  isSamePublisher,
  isSameTitle,
  likeliestEdition,
  presumedShelfLanguage,
  searchedQueryOf,
  typedQueryOf,
  withoutRepeats,
  withTypedCandidate,
} from '~/domain/scan/business-rules'
import type { LibraryEdition, SeenOnShelf } from '~/domain/scan/types'
import { SagaKey, SeriesName, VolumeNumber } from '~/domain/series/primitives'
import { AuthorName, BookTitle } from '~/domain/shared/primitives'

describe('boxOf', () => {
  test('turns Gemini’s [ymin, xmin, ymax, xmax] on 0–1000 into fractions of the photo', () => {
    expect(boxOf([100, 200, 900, 250])).toEqual({ x: 0.2, y: 0.1, width: 0.05, height: 0.8 })
  })

  test('clamps a corner the model drew outside the photo', () => {
    expect(boxOf([-20, 950, 500, 1040])).toEqual({ x: 0.95, y: 0, width: 0.05, height: 0.5 })
  })

  test('refuses a box that is not four numbers, or has no area', () => {
    expect(boxOf([1, 2, 3])).toBeUndefined()
    expect(boxOf([100, 200, 100, 300])).toBeUndefined()
    expect(boxOf([100, 300, 200, 300])).toBeUndefined()
    expect(boxOf([100, Number.NaN, 200, 300])).toBeUndefined()
  })
})

describe('inReadingOrder', () => {
  const at = (id: string, x: number, y: number, width = 0.1, height = 0.3) => ({
    id,
    box: { x, y, width, height },
  })

  test('reads a shelf of spines left to right, whatever their heights', () => {
    const books = [
      at('c', 0.5, 0.12, 0.05, 0.7),
      at('a', 0.1, 0.1, 0.05, 0.8),
      at('b', 0.3, 0.2, 0.05, 0.6),
    ]
    expect(inReadingOrder(books).map(({ id }) => id)).toEqual(['a', 'b', 'c'])
  })

  test('reads two shelves top to bottom, each left to right', () => {
    const books = [at('d', 0.6, 0.55), at('b', 0.6, 0.05), at('c', 0.1, 0.6), at('a', 0.1, 0.1)]
    expect(inReadingOrder(books).map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd'])
  })
})

describe('heldFormatOf', () => {
  test('reads a cover shown on an e-reader as a book held on a screen', () => {
    expect(heldFormatOf('ebook')).toEqual({ format: 'book', media: ['digital'] })
  })

  test('says nothing of the medium for anything else', () => {
    expect(heldFormatOf('manga')).toEqual({ format: 'manga' })
    expect(heldFormatOf(null)).toEqual({})
    expect(heldFormatOf('scroll')).toEqual({})
  })
})

describe('typedQueryOf', () => {
  test('splits the author the app names beside a picked title', () => {
    expect(typedQueryOf('La Horde du Contrevent — Alain Damasio')).toEqual({
      title: 'La Horde du Contrevent',
      author: 'Alain Damasio',
    })
  })

  test('cuts at the last dash, so a title holding one keeps it', () => {
    expect(typedQueryOf('Dune — Le Messie — Frank Herbert')).toEqual({
      title: 'Dune — Le Messie',
      author: 'Frank Herbert',
    })
  })

  test('leaves a title typed alone, or a dash with nothing on one side, whole', () => {
    expect(typedQueryOf('Projet dernière chance')).toEqual({ title: 'Projet dernière chance' })
    expect(typedQueryOf('— Andy Weir')).toEqual({ title: '— Andy Weir' })
    expect(typedQueryOf('Projet dernière chance — ')).toEqual({
      title: 'Projet dernière chance — ',
    })
  })
})

describe('searchedQueryOf', () => {
  test('splits an author typed after any spaced dash', () => {
    for (const dash of ['-', '–', '—'])
      expect(searchedQueryOf(`Le mensonge suffit ${dash} Christopher Bouix`)).toEqual({
        title: 'Le mensonge suffit',
        author: 'Christopher Bouix',
      })
  })

  test('leaves a hyphenated title, or a title typed alone, whole', () => {
    expect(searchedQueryOf('Spider-Man')).toEqual({ title: 'Spider-Man' })
    expect(searchedQueryOf(' Projet dernière chance ')).toEqual({ title: 'Projet dernière chance' })
    expect(searchedQueryOf('Dune - ')).toEqual({ title: 'Dune -' })
  })
})

describe('withTypedCandidate', () => {
  const found = [{ title: 'Le mensonge' }, { title: 'Mensonges' }]

  test('keeps the candidates alone when one bears the typed title', () => {
    expect(withTypedCandidate(found, { title: 'MENSONGES' }, false, 5)).toEqual(found)
  })

  test('puts the typed book first when an author was named, last otherwise', () => {
    const typed = { title: 'Le mensonge suffit' }
    expect(withTypedCandidate(found, typed, true, 5)).toEqual([typed, ...found])
    expect(withTypedCandidate(found, typed, false, 5)).toEqual([...found, typed])
  })

  test('never lets the limit cut the typed book', () => {
    expect(withTypedCandidate(found, { title: 'Autre' }, false, 2)).toEqual([
      { title: 'Le mensonge' },
      { title: 'Autre' },
    ])
  })
})

describe('editionsToShow', () => {
  const saga = { saga: SagaKey('dune'), name: SeriesName('Dune'), kind: 'main' as const }
  const edition = (volume: string | undefined, isbn13: string) => ({
    isbn13: Isbn13(isbn13),
    volume,
  })
  const tome1 = edition('1', '9782070612758')
  const tome2 = edition('2', '9782266320481')
  const unnumbered = edition(undefined, '9780306406157')

  test('keeps only this volume’s editions when the catalogue numbers any of them', () => {
    const shown = editionsToShow(
      [tome1, tome2, unnumbered],
      { series: { ...saga, volume: VolumeNumber(2) } },
      undefined,
    )
    expect(shown).toEqual([tome2])
  })

  test('keeps them all when none is numbered as this volume', () => {
    expect(editionsToShow([tome1, unnumbered], {}, undefined)).toEqual([tome1, unnumbered])
  })

  test('never shows an edition the reader holds as another volume', () => {
    const hints = { siblings: [{ kind: 'main' as const, isbn13: tome1.isbn13 }] }
    expect(editionsToShow([tome1, unnumbered], {}, hints)).toEqual([unnumbered])
  })

  test('shows at most EDITIONS_SHOWN', () => {
    const many = Array.from({ length: EDITIONS_SHOWN + 5 }, () => unnumbered)
    expect(editionsToShow(many, {}, undefined)).toHaveLength(EDITIONS_SHOWN)
  })
})

describe('the likeliest edition of a book found with no ISBN', () => {
  const edition = (isbn13: string, extra: Partial<LibraryEdition> = {}) =>
    ({ isbn13, ...extra }) as LibraryEdition

  test('is the one of the publisher the scan named', () => {
    const editions = [
      edition('9782070415700', { publisher: 'Denoël', year: '2020' }),
      edition('9782070360536', { publisher: 'Éditions Gallimard', year: '2000' }),
    ]
    expect(
      likeliestEdition(editions, { publisher: 'Gallimard' as never })?.isbn13 as string | undefined,
    ).toBe('9782070360536')
  })

  test('is the nearest page count, then the most recent', () => {
    const editions = [
      edition('1', { pageCount: 600 as never, year: '2001' }),
      edition('2', { pageCount: 260 as never, year: '1990' }),
      edition('3', { year: '2024' }),
    ]
    expect(
      likeliestEdition(editions, { pageCount: 251 as never })?.isbn13 as string | undefined,
    ).toBe('2')
    expect(likeliestEdition(editions, {})?.isbn13 as string | undefined).toBe('3')
  })

  test('is none when the catalogue lists none', () => {
    expect(likeliestEdition([], {})).toBeUndefined()
  })
})

describe('the edition confirmed for a book known by title, author and language alone', () => {
  const edition = (isbn13: string, extra: Partial<LibraryEdition> = {}) =>
    ({ isbn13, ...extra }) as LibraryEdition
  const indiana = { title: 'Indiana', format: 'book' as const, language: 'fr' as const }

  test('is the same text: the title proper, the language’s ISBN and a novel’s length', () => {
    expect(
      isConfirmedEdition(
        edition('9782755664805', { title: 'Indiana — roman', pageCount: 421 as never }),
        indiana,
      ),
    ).toBe(true)
  })

  test('is never a comic of the novel, which states no length or a short one', () => {
    // Dargaud's « Indiana », Vents d'Ouest's « Bilbo le Hobbit » in 71 pages (2026-12-03).
    expect(isConfirmedEdition(edition('9782205085396', { title: 'Indiana' }), indiana)).toBe(false)
    expect(
      isConfirmedEdition(edition('9782869679955', { title: 'Le Hobbit', pageCount: 71 as never }), {
        ...indiana,
        title: 'Le Hobbit',
      }),
    ).toBe(false)
  })

  test('is a drawn volume whatever its length, when its number is its own', () => {
    const overwatch = { title: 'Overwatch', format: 'comic' as const, language: 'fr' as const }
    expect(
      isConfirmedEdition(edition('9782756020037', { title: 'Overwatch', volume: '8' }), {
        ...overwatch,
        volume: 8,
      }),
    ).toBe(true)
    expect(
      isConfirmedEdition(edition('9782756020037', { title: 'Overwatch', volume: '7' }), {
        ...overwatch,
        volume: 8,
      }),
    ).toBe(false)
  })

  test('is never another title sharing a word, nor another language’s ISBN', () => {
    // « Reckless » by Lauren Roberts once found « Powerless science? ».
    expect(
      isConfirmedEdition(
        edition('9781782382362', { title: 'Powerless science?', pageCount: 280 as never }),
        { ...indiana, title: 'Reckless' },
      ),
    ).toBe(false)
    expect(
      isConfirmedEdition(
        edition('9781408857878', { title: 'Indiana', pageCount: 400 as never }),
        indiana,
      ),
    ).toBe(false)
  })

  test('is never a box set filed under one of its volumes', () => {
    expect(
      isConfirmedEdition(
        edition('9781637996720', {
          title: 'Dream Harbor Vol. 1-3, Collection 3 Books Set',
          pageCount: 1100 as never,
        }),
        { title: 'Dream Harbor', format: 'book', language: 'en' },
      ),
    ).toBe(false)
  })
})

describe('two catalogues agreeing on a title', () => {
  test('set aside case, accents, a leading article and the subtitle', () => {
    expect(isSameTitle('Fine Print', 'The Fine Print')).toBe(true)
    expect(isSameTitle('Caught Up : Windy City Book 3', 'Caught Up')).toBe(true)
    expect(isSameTitle("L'assassineuse", 'L’Assassineuse')).toBe(true)
    expect(isSameTitle('La tour de l’aube', "La Tour de l'aube")).toBe(true)
  })

  test('never hold a longer title for the book', () => {
    expect(isSameTitle('Bilbo le Hobbit', 'Le Hobbit')).toBe(false)
    expect(isSameTitle(undefined, 'Le Hobbit')).toBe(false)
  })
})

describe('two catalogues agreeing on an author', () => {
  test('on the surname, whatever the order and the initials', () => {
    expect(isSameAuthor(['Kuang, Rebecca F.'], 'R.F. Kuang')).toBe(true)
    expect(isSameAuthor(['Sarah J. Maas'], 'Sarah J Maas')).toBe(true)
  })

  test('never on another name', () => {
    expect(isSameAuthor(['Laurie Gilmore'], 'Lana Ferguson')).toBe(false)
    expect(isSameAuthor([], 'Lana Ferguson')).toBe(false)
  })
})

describe('the publisher a cover named', () => {
  test('rules out an edition from another house', () => {
    expect(isSamePublisher({ publisher: 'Milady' }, 'Monsieur Toussaint Louverture')).toBe(false)
  })

  test('accepts the same house, however the catalogue spells it', () => {
    expect(isSamePublisher({ publisher: 'Éditions Gallimard' }, 'Gallimard')).toBe(true)
    expect(isSamePublisher({ publisher: 'Presses pocket' }, 'Pocket')).toBe(true)
  })

  test('accepts the collection a house prints it in', () => {
    expect(isSamePublisher({ publisher: 'Gallimard', collection: 'Folio' }, 'Folio')).toBe(true)
  })

  test('says nothing when either side is unknown', () => {
    expect(isSamePublisher({ publisher: 'Milady' }, undefined)).toBe(true)
    expect(isSamePublisher({}, 'Milady')).toBe(true)
  })
})

describe('withoutRepeats', () => {
  const spine = (
    x: number,
    seen: { title?: string; author?: string; volume?: number; publisher?: string } = {},
  ): SeenOnShelf => ({
    ...(seen.title ? { title: BookTitle(seen.title) } : {}),
    authors: seen.author ? [AuthorName(seen.author)] : [],
    ...(seen.volume ? { volume: VolumeNumber(seen.volume) } : {}),
    ...(seen.publisher ? { publisher: Publisher(seen.publisher) } : {}),
    box: { x, y: 0.1, width: 0.05, height: 0.8 },
  })

  test('collapses one spine framed twice, keeping what either reading saw', () => {
    const books = [
      spine(0.1),
      {
        ...spine(0.11, { title: 'Dune', author: 'Frank Herbert' }),
        box: { x: 0.11, y: 0.1, width: 0.05, height: 0.78 },
      },
    ]
    const [kept, ...rest] = withoutRepeats(books)
    expect(rest).toEqual([])
    expect(kept?.title).toBe(BookTitle('Dune'))
    expect(kept?.box.x).toBe(0.1)
  })

  test('collapses one title read on two spines, an author missing on one side', () => {
    const books = [
      spine(0.1, { title: 'Hypérion', author: 'Dan Simmons' }),
      spine(0.6, { title: 'Hyperion', publisher: 'Pocket' }),
    ]
    const kept = withoutRepeats(books)
    expect(kept).toHaveLength(1)
    expect(kept[0]?.authors).toEqual([AuthorName('Dan Simmons')])
    expect(kept[0]?.publisher).toBe(Publisher('Pocket'))
  })

  test('keeps the volumes of a saga and two books of one title by two authors', () => {
    const books = [
      spine(0.1, { title: 'Red Rising', author: 'Pierce Brown', volume: 1 }),
      spine(0.2, { title: 'Red Rising', author: 'Pierce Brown', volume: 2 }),
      spine(0.3, { title: 'Fondation', author: 'Isaac Asimov' }),
      spine(0.4, { title: 'Fondation', author: 'Autre Auteur' }),
    ]
    expect(withoutRepeats(books)).toHaveLength(4)
  })

  test('keeps neighbouring unreadable spines apart', () => {
    expect(withoutRepeats([spine(0.1), spine(0.15), spine(0.2)])).toHaveLength(3)
  })
})

describe('inChecklistOrder', () => {
  test('puts the books read first and the spines to name last, each in shelf order', () => {
    const books = [{ id: 'a' }, { id: 'b', title: 'B' }, { id: 'c' }, { id: 'd', title: 'D' }]
    expect(inChecklistOrder(books).map(({ id }) => id)).toEqual(['b', 'd', 'a', 'c'])
  })
})

describe('presumedShelfLanguage', () => {
  test('a spine that named no language takes the one most of the photo is in', () => {
    expect(presumedShelfLanguage(['sr', 'sr', 'hr', undefined], ['en', 'en', 'en'])).toBe('sr')
  })

  test('a photo that named none falls back on the reader library', () => {
    expect(presumedShelfLanguage([undefined, undefined], ['sr', 'en', 'sr'])).toBe('sr')
  })

  test('nothing named anywhere leaves it to the reader app language', () => {
    expect(presumedShelfLanguage([undefined], [])).toBeUndefined()
  })

  test('a tie goes to the language seen first', () => {
    expect(presumedShelfLanguage(['hr', 'sr'], [])).toBe('hr')
  })
})
