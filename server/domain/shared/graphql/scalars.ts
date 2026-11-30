import { GraphQLError } from 'graphql'
import { ZodError } from 'zod'
import { TimeZone } from '~/domain/analytics/primitives'
import { AuthorBiography, AuthorKey, Nationality, PortraitUrl } from '~/domain/author/primitives'
import { AwaitedEditionId } from '~/domain/awaited-edition/primitives'
import {
  BookId,
  CoverUrl,
  Isbn13,
  ListeningMinutes,
  NarratorName,
  PageCount,
  Publisher,
  ReadingNote,
  RecommendationComment,
  StarRating,
  Subgenre,
  Synopsis,
} from '~/domain/book/primitives'
import { KindleAsin } from '~/domain/kindle/primitives'
import { NarratorBiography, NarratorKey } from '~/domain/narrator/primitives'
import { DeviceToken } from '~/domain/notification/primitives'
import { RecommendationId } from '~/domain/recommendation/primitives'
import { SeriesDescription, SeriesId, SeriesName, VolumeNumber } from '~/domain/series/primitives'
import { builder } from '~/domain/shared/graphql/builder'
import {
  AudibleAsin,
  AuthorName,
  BookTitle,
  Count,
  Day,
  Eur,
  Percentage,
  PersonName,
  UserId,
  Year,
} from '~/domain/shared/primitives'
import { WishId } from '~/domain/wish/primitives'

// A brand's Zod constructor is the single definition of what the value may be, so
// the scalar reuses it rather than restating the rule. A rejection becomes a
// BAD_USER_INPUT the client can show, not a 500.
const validatedParse =
  <T>(name: string, parse: (value: unknown) => T) =>
  (value: unknown): T => {
    try {
      return parse(value)
    } catch (error) {
      const message =
        error instanceof ZodError
          ? error.issues.map(({ message }) => message).join(', ')
          : `Invalid ${name}`
      throw new GraphQLError(`Invalid value for ${name}: ${message}`, {
        extensions: { code: 'BAD_USER_INPUT' },
      })
    }
  }

builder.scalarType('UserId', {
  description:
    'A Firebase Auth user identifier, carried as an opaque non-empty string.\n\n' +
    'Every book is owned by a `UserId`; the viewer identity is derived from the ' +
    'request Bearer token, so this is rarely passed as an input. ' +
    'Example: "KyTjMU39NBhfakGxExfqLmC5OYU2".',
  serialize: (value) => value as string,
  parseValue: validatedParse('UserId', UserId),
})

builder.scalarType('BookId', {
  description:
    'Identifier of one book in one reader library, as a UUID v4.\n\n' +
    'Scoped to its owner: the same novel catalogued by two readers has two ' +
    'unrelated ids. Example: "f9b1c2d0-4e3a-4c21-9f77-1a2b3c4d5e6f".',
  serialize: (value) => value as string,
  parseValue: validatedParse('BookId', BookId),
})

builder.scalarType('AwaitedEditionId', {
  description:
    'Identifier of one edition a reader awaits: the reader, the book, the format and ' +
    'the language, joined. Opaque to the client.',
  serialize: (value) => value as string,
  parseValue: validatedParse('AwaitedEditionId', AwaitedEditionId),
})

builder.scalarType('WishId', {
  description:
    'Identifier of one book a reader wishes for: the reader and the story, joined. ' +
    'Opaque to the client.',
  serialize: (value) => value as string,
  parseValue: validatedParse('WishId', WishId),
})

builder.scalarType('RecommendationId', {
  description:
    'Identifier of one book a friend recommended to the reader: the reader, the friend ' +
    'and the story, joined. Opaque to the client.',
  serialize: (value) => value as string,
  parseValue: validatedParse('RecommendationId', RecommendationId),
})

builder.scalarType('BookTitle', {
  description:
    'The title of a book, 1 to 300 characters.\n\n' +
    'Bounded because it often comes from a model reading a cover: a 500-character ' +
    '"title" is a misread blurb. Example: "The Name of the Wind".',
  serialize: (value) => value as string,
  parseValue: validatedParse('BookTitle', BookTitle),
})

builder.scalarType('AuthorName', {
  description: 'An author name as printed, 1 to 200 characters. Example: "Patrick Rothfuss".',
  serialize: (value) => value as string,
  parseValue: validatedParse('AuthorName', AuthorName),
})

builder.scalarType('AuthorKey', {
  description:
    'An author as the library folds their name: diacritics dropped, punctuation ' +
    'collapsed, so two spellings of one name meet. Derived, never typed. ' +
    'Example: "patrick-rothfuss".',
  serialize: (value) => value as string,
  parseValue: validatedParse('AuthorKey', AuthorKey),
})

builder.scalarType('AuthorBiography', {
  description:
    'A few sentences on who an author is, 1 to 2000 characters, written in the ' +
    'language of whoever opened their page first.',
  serialize: (value) => value as string,
  parseValue: validatedParse('AuthorBiography', AuthorBiography),
})

builder.scalarType('Nationality', {
  description:
    'Where an author comes from, as a demonym, 1 to 100 characters. Example: "Américain".',
  serialize: (value) => value as string,
  parseValue: validatedParse('Nationality', Nationality),
})

builder.scalarType('PortraitUrl', {
  description:
    "An author's photograph as Wikipedia serves it. Always HTTPS, never a URL a " + 'model wrote.',
  serialize: (value) => value as string,
  parseValue: validatedParse('PortraitUrl', PortraitUrl),
})

builder.scalarType('PersonName', {
  description:
    'A person the reader knows, by name, 1 to 200 characters: the reader themselves, ' +
    'asked once during onboarding so the app can address them, or the friend who ' +
    'recommended a book, as the contact picker spelled it. Distinct from ' +
    '`AuthorName`, which names someone who wrote a book. Example: "Thibaut".',
  serialize: (value) => value as string,
  parseValue: validatedParse('PersonName', PersonName),
})

builder.scalarType('Publisher', {
  description: 'The publisher of this edition, 1 to 200 characters. Example: "DAW Books".',
  serialize: (value) => value as string,
  parseValue: validatedParse('Publisher', Publisher),
})

builder.scalarType('Isbn13', {
  description:
    'A 13-digit ISBN, hyphens and spaces removed, validated on its check digit.\n\n' +
    'The check digit is enforced rather than assumed: models invent ISBNs that ' +
    'look right, and a wrong one silently poisons every later lookup. ' +
    'Example: "9780756404741".',
  serialize: (value) => value as string,
  parseValue: validatedParse('Isbn13', Isbn13),
})

builder.scalarType('NarratorName', {
  description:
    'Who reads an audiobook aloud, 1 to 200 characters. Not an AuthorName: a ' +
    'narrator is not the author of what they read. Example: "Bernard Gabay".',
  serialize: (value) => value as string,
  parseValue: validatedParse('NarratorName', NarratorName),
})

builder.scalarType('NarratorKey', {
  description:
    'A narrator as the library folds their name, as an author is: diacritics ' +
    'dropped, punctuation collapsed. Derived, never typed. Example: "bernard-gabay".',
  serialize: (value) => value as string,
  parseValue: validatedParse('NarratorKey', NarratorKey),
})

builder.scalarType('NarratorBiography', {
  description:
    'A few sentences on who a narrator is — the actor or the voice, and what made ' +
    'their name — 1 to 2000 characters, written in the language of whoever opened ' +
    'their page first.',
  serialize: (value) => value as string,
  parseValue: validatedParse('NarratorBiography', NarratorBiography),
})

builder.scalarType('Subgenre', {
  description:
    'One free label refining the genre, 1 to 100 characters, never translated: sent ' +
    'in the language of `Accept-Language`, served as it was written. Example: "Dark fantasy".',
  serialize: (value) => value as string,
  parseValue: validatedParse('Subgenre', Subgenre),
})

builder.scalarType('Synopsis', {
  description: 'The book summary, 1 to 4000 characters, in the caller language.',
  serialize: (value) => value as string,
  parseValue: validatedParse('Synopsis', Synopsis),
})

builder.scalarType('PageCount', {
  description:
    'Page count of this edition, 1 to 20000. Absent when unknown — never zero, ' +
    'which would read as a real count of nothing. Example: 662.',
  serialize: (value) => value as number,
  parseValue: validatedParse('PageCount', PageCount),
})

builder.scalarType('ListeningMinutes', {
  description:
    'An audiobook running time in whole minutes, 1 to 60000. Absent when unknown. ' +
    'Example: 870 for 14 h 30.',
  serialize: (value) => value as number,
  parseValue: validatedParse('ListeningMinutes', ListeningMinutes),
})

builder.scalarType('StarRating', {
  description:
    'A reader rating, 1 to 5 stars in half steps.\n\n' +
    'Setting a rating also marks the book as read. Example: 3.5.',
  serialize: (value) => value as number,
  parseValue: validatedParse('StarRating', StarRating),
})

builder.scalarType('ReadingNote', {
  description:
    'The reader own note on a book, 1 to 10000 characters. Clearing it deletes ' +
    'it rather than storing an empty string.',
  serialize: (value) => value as string,
  parseValue: validatedParse('ReadingNote', ReadingNote),
})

builder.scalarType('RecommendationComment', {
  description:
    'What the friend who recommended a book said of it, 1 to 2000 characters. ' +
    'Example: "The best heist story you will ever read."',
  serialize: (value) => value as string,
  parseValue: validatedParse('RecommendationComment', RecommendationComment),
})

builder.scalarType('SeriesId', {
  description:
    'Identifier of a series in the shared catalogue, derived from its name and ' +
    'author rather than random.\n\n' +
    'Deterministic on purpose: two readers scanning volumes of the same saga must ' +
    'reach the same catalogue document, so it is paid for once. Diacritics are ' +
    'folded and a leading article dropped. Example: "wheel-of-time--robert-jordan".',
  serialize: (value) => value as string,
  parseValue: validatedParse('SeriesId', SeriesId),
})

builder.scalarType('SeriesName', {
  description: 'The name of a series, 1 to 200 characters. Example: "The Wheel of Time".',
  serialize: (value) => value as string,
  parseValue: validatedParse('SeriesName', SeriesName),
})

builder.scalarType('SeriesDescription', {
  description: 'A short description of the saga, 1 to 2000 characters, in the caller language.',
  serialize: (value) => value as string,
  parseValue: validatedParse('SeriesDescription', SeriesDescription),
})

builder.scalarType('VolumeNumber', {
  description:
    'Position of a volume along the spine of its series, 1 to 200.\n\n' +
    'Absent on anything that is not a numbered main volume: a spin-off or a ' +
    'companion has no place in the numbering. Example: 3.',
  serialize: (value) => value as number,
  parseValue: validatedParse('VolumeNumber', VolumeNumber),
})

builder.scalarType('Year', {
  description:
    'A four-digit publication year, from 1450 to ten years out.\n\n' +
    'The upper bound leaves room for an announced but unpublished volume, which ' +
    'the series catalogue keeps on purpose. Example: 2007.',
  serialize: (value) => value as number,
  parseValue: validatedParse('Year', Year),
})

builder.scalarType('Count', {
  description: 'A non-negative whole number of things. Example: 12.',
  serialize: (value) => value as number,
  parseValue: validatedParse('Count', (value) => Count(Number(value))),
})

builder.scalarType('Day', {
  description: 'A calendar day, UTC. Example: "2026-10-04".',
  serialize: (value) => value as string,
  parseValue: validatedParse('Day', Day),
})

builder.scalarType('Eur', {
  description: 'An amount in euros, never negative. Example: 2.99.',
  serialize: (value) => value as number,
  parseValue: validatedParse('Eur', Eur),
})

builder.scalarType('Percentage', {
  description: 'A percentage from 0 to 100. Example: 42.5.',
  serialize: (value) => value as number,
  parseValue: validatedParse('Percentage', Percentage),
})

builder.scalarType('CoverUrl', {
  description:
    'An HTTPS URL to draw a book cover from.\n\n' +
    'Either the reader own photo, signed and expiring after an hour, or the ' +
    'publisher cover found by ISBN. Neither is guaranteed to load: draw the ' +
    'placeholder when the image fails, and refetch the book rather than storing ' +
    'the URL client-side.',
  serialize: (value) => value as string,
  parseValue: validatedParse('CoverUrl', CoverUrl),
})

builder.scalarType('TimeZone', {
  description:
    'An IANA time zone identifier known to the server, such as "Europe/Paris". ' +
    'Reading statistics count days, months and years in it.',
  serialize: (value) => value as string,
  parseValue: validatedParse('TimeZone', TimeZone),
})

builder.scalarType('AudibleAsin', {
  description:
    "Amazon's identifier for one audiobook: ten upper-case alphanumeric " +
    'characters.\n\n' +
    'Handed out by `audibleLibrary` and passed straight back to ' +
    '`importAudibleBooks` to say which titles to catalogue. Example: "B002V1OF70".',
  serialize: (value) => value as string,
  parseValue: validatedParse('AudibleAsin', AudibleAsin),
})

builder.scalarType('KindleAsin', {
  description:
    "Amazon's identifier for one Kindle book: ten upper-case alphanumeric " +
    'characters.\n\n' +
    'Handed out by `kindleLibrary` and passed straight back to ' +
    '`importKindleLibrary` to say which titles to catalogue. Example: "B0G26NZ911".',
  serialize: (value) => value as string,
  parseValue: validatedParse('KindleAsin', KindleAsin),
})

builder.scalarType('DeviceToken', {
  description:
    'The token a device is reached by: the one APNs hands an iPhone, in hexadecimal, or the ' +
    'registration token Firebase Cloud Messaging hands an Android phone.',
  serialize: (value) => value as string,
  parseValue: validatedParse('DeviceToken', DeviceToken),
})
