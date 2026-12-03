import { BOOK_LANGUAGES, DRAWN_FORMATS, GENRES } from '~/domain/book/types'
import { SEEN_FORMATS } from '~/domain/scan/business-rules'
import { VOLUME_KINDS } from '~/domain/series/types'

/** The response schemas handed to Gemini's `responseSchema`, which constrains
 *  decoding rather than merely asking politely for JSON. Every optional field is
 *  `nullable` on purpose: a model that cannot omit a field will invent a value
 *  for it, and an invented ISBN or page count is worse than an absent one.
 *
 *  `propertyOrdering` matters. The decoder emits fields in this order, so the
 *  cheap classifications come first and the expensive prose last — the model has
 *  already committed to what the book IS before it writes about it.
 */

/** What a lookup says the book is: what a search or a catalogue knows and a
 *  cover or a spine often does not show. */
const LOOKED_UP_FORMAT = {
  type: 'string',
  enum: ['book', ...DRAWN_FORMATS],
  nullable: true,
  description: 'Nature de l’œuvre : roman ou texte (book), ou récit dessiné',
} as const

export const VISION_SCHEMA = {
  type: 'object',
  properties: {
    recognized: {
      type: 'boolean',
      description: "false si l'image n'est pas une couverture de livre lisible, true sinon",
    },
    format: {
      type: 'string',
      enum: [...SEEN_FORMATS],
      nullable: true,
      description: 'Nature de l’objet photographié, déduite de la couverture',
    },
    title: { type: 'string', description: 'Titre tel qu’imprimé sur la couverture' },
    authors: {
      type: 'array',
      items: { type: 'string' },
      description: 'Auteurs, hors traducteur, préfacier et illustrateur',
    },
    publisher: { type: 'string', nullable: true, description: 'Éditeur si lisible' },
    language: {
      type: 'string',
      enum: [...BOOK_LANGUAGES],
      nullable: true,
      description: 'Langue dans laquelle cette édition est écrite',
    },
    seriesName: {
      type: 'string',
      nullable: true,
      description: 'Nom de la série seul, sans le numéro de tome',
    },
    volumeNumber: { type: 'integer', nullable: true, description: 'Numéro de tome imprimé' },
    box_2d: {
      type: 'array',
      items: { type: 'integer' },
      nullable: true,
      description:
        'Cadre de la couverture dans la photo, sans le fond ni la tranche : [ymin, xmin, ymax, xmax] de 0 à 1000',
    },
  },
  required: ['recognized', 'title', 'authors'],
  propertyOrdering: [
    'recognized',
    'format',
    'title',
    'authors',
    'publisher',
    'language',
    'seriesName',
    'volumeNumber',
    'box_2d',
  ],
} as const

export const ENRICHMENT_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    authors: { type: 'array', items: { type: 'string' } },
    seriesName: { type: 'string', nullable: true },
    volumeNumber: { type: 'integer', nullable: true },
    volumeKind: { type: 'string', enum: [...VOLUME_KINDS], nullable: true },
    format: LOOKED_UP_FORMAT,
    firstPublishedIn: {
      type: 'integer',
      nullable: true,
      description: "Année de première publication de l'œuvre, pas de cette édition",
    },
    genre: {
      type: 'string',
      enum: [...GENRES],
      nullable: true,
      description: 'Un seul genre, le plus précis de la liste ; other si aucun ne convient',
    },
    subgenres: {
      type: 'array',
      items: { type: 'string' },
      description:
        'De 0 à 3 sous-genres libres qui précisent le genre, du plus représentatif au moins représentatif',
    },
    pageCount: { type: 'integer', nullable: true },
    isbn13: {
      type: 'string',
      nullable: true,
      description: "ISBN-13 de cette édition précise ; null plutôt qu'un ISBN incertain",
    },
    regularEditionIsbn13: {
      type: 'string',
      nullable: true,
      description:
        "Si cette édition est spéciale (collector, limitée…), ISBN-13 de l'édition courante ; null sinon",
    },
    synopsis: { type: 'string', nullable: true, description: 'Résumé sans le dénouement' },
    publisher: {
      type: 'string',
      nullable: true,
      description: "Éditeur de cette édition, tel qu'il s'écrit ; null si incertain",
    },
  },
  required: ['title', 'authors', 'subgenres'],
  propertyOrdering: [
    'title',
    'authors',
    'seriesName',
    'volumeNumber',
    'volumeKind',
    'format',
    'firstPublishedIn',
    'genre',
    'subgenres',
    'pageCount',
    'isbn13',
    'regularEditionIsbn13',
    'synopsis',
    'publisher',
  ],
} as const

/** Step 2 from a library catalogue: the edition is picked by its index in the
 *  list shown, never written, so its ISBN is always one the catalogue holds. */
export const EDITIONS_SCHEMA = {
  type: 'object',
  properties: {
    edition: { type: 'integer', nullable: true, description: "Indice de l'édition retenue" },
    regularEdition: {
      type: 'integer',
      nullable: true,
      description: "Si l'édition retenue est spéciale, indice de l'édition courante ; null sinon",
    },
    format: LOOKED_UP_FORMAT,
    firstPublishedIn: {
      type: 'integer',
      nullable: true,
      description: "Année de première publication de l'œuvre, dans sa langue d'origine",
    },
    genre: {
      type: 'string',
      enum: [...GENRES],
      nullable: true,
      description: 'Un seul genre, le plus précis de la liste ; other si aucun ne convient',
    },
    subgenres: {
      type: 'array',
      items: { type: 'string' },
      description:
        'De 0 à 3 sous-genres libres qui précisent le genre, du plus représentatif au moins représentatif',
    },
    synopsis: {
      type: 'string',
      nullable: true,
      description: 'Résumé sans le dénouement, tiré des résumés trouvés ; null sans eux',
    },
  },
  required: ['subgenres'],
  propertyOrdering: [
    'edition',
    'regularEdition',
    'format',
    'firstPublishedIn',
    'genre',
    'subgenres',
    'synopsis',
  ],
} as const

export const CATALOGUE_SCHEMA = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    author: { type: 'string' },
    description: { type: 'string', nullable: true },
    volumes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: [...VOLUME_KINDS] },
          number: {
            type: 'integer',
            nullable: true,
            description: 'Numéro dans la série ; null hors numérotation',
          },
          title: { type: 'string' },
          publishedIn: {
            type: 'integer',
            nullable: true,
            description: "Année de parution dans la langue de l'édition",
          },
        },
        required: ['kind', 'title'],
        // Kind first: classifying the volume before naming it is what keeps a
        // spin-off out of the numbered spine.
        propertyOrdering: ['kind', 'number', 'title', 'publishedIn'],
      },
    },
  },
  required: ['name', 'author', 'volumes'],
  propertyOrdering: ['name', 'author', 'description', 'volumes'],
} as const

/** The books a typed title may mean. Titles and authors only: telling two books
 *  apart takes no synopsis, and a short answer is what keeps the step quick. */
export const CANDIDATES_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Titre exact du livre' },
          authors: { type: 'array', items: { type: 'string' } },
          firstPublishedIn: { type: 'integer', nullable: true },
          seriesName: {
            type: 'string',
            nullable: true,
            description: 'Nom de la série seul, sans le numéro de tome',
          },
          volumeNumber: { type: 'integer', nullable: true },
        },
        required: ['title', 'authors'],
        propertyOrdering: ['title', 'authors', 'firstPublishedIn', 'seriesName', 'volumeNumber'],
      },
    },
  },
  required: ['candidates'],
} as const

/** A shelf photo: every book in it, each with its frame. Ungrounded like the
 *  cover's vision step, whose field descriptions it reuses — a spine prints the
 *  same things a cover does, only fewer of them. */
export const SHELF_SCHEMA = {
  type: 'object',
  properties: {
    books: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          box_2d: {
            type: 'array',
            items: { type: 'integer' },
            description: 'Cadre du livre dans la photo : [ymin, xmin, ymax, xmax] de 0 à 1000',
          },
          title: {
            type: 'string',
            nullable: true,
            description: 'Titre tel qu’imprimé, null si illisible',
          },
          authors: VISION_SCHEMA.properties.authors,
          format: VISION_SCHEMA.properties.format,
          publisher: VISION_SCHEMA.properties.publisher,
          language: VISION_SCHEMA.properties.language,
          seriesName: VISION_SCHEMA.properties.seriesName,
          volumeNumber: VISION_SCHEMA.properties.volumeNumber,
        },
        required: ['box_2d', 'authors'],
        propertyOrdering: [
          'box_2d',
          'title',
          'authors',
          'format',
          'publisher',
          'language',
          'seriesName',
          'volumeNumber',
        ],
      },
    },
  },
  required: ['books'],
} as const

/** The answers the schemas above describe, as the model sends them: every
 *  field unchecked, read into the domain by `parsing.ts`. */

export type VisionOutput = {
  recognized: boolean
  format?: string | null
  title: string
  authors: string[]
  publisher?: string | null
  language?: string | null
  seriesName?: string | null
  volumeNumber?: number | null
  box_2d?: number[] | null
}

export type ShelfOutput = {
  books?: {
    box_2d?: number[]
    title?: string | null
    authors?: string[]
    format?: string | null
    publisher?: string | null
    language?: string | null
    seriesName?: string | null
    volumeNumber?: number | null
  }[]
}

export type EnrichmentOutput = {
  title: string
  authors: string[]
  format?: string | null
  seriesName?: string | null
  volumeNumber?: number | null
  volumeKind?: string | null
  firstPublishedIn?: number | null
  genre?: string | null
  subgenres: string[]
  pageCount?: number | null
  isbn13?: string | null
  regularEditionIsbn13?: string | null
  synopsis?: string | null
  publisher?: string | null
}

export type EditionsOutput = {
  edition?: number | null
  format?: string | null
  regularEdition?: number | null
  firstPublishedIn?: number | null
  genre?: string | null
  subgenres?: string[]
  synopsis?: string | null
}

export type CandidatesOutput = {
  candidates?: {
    title: string
    authors: string[]
    firstPublishedIn?: number | null
    seriesName?: string | null
    volumeNumber?: number | null
  }[]
}

export type CatalogueOutput = {
  name: string
  author: string
  description?: string | null
  volumes: { kind: string; number?: number | null; title: string; publishedIn?: number | null }[]
}
