import { match, P } from 'ts-pattern'
import {
  BookFormatEnum,
  BookLanguageEnum,
  heldAs,
} from '~/domain/book/infrastructure/graphql/enums'
import {
  DiscoveryType,
  ReleaseDescriptionType,
  ReleaseFormatEnum,
  SagaReleasesType,
} from '~/domain/discovery/infrastructure/graphql/types'
import { DiscoveryUseCase } from '~/domain/discovery/use-case'
import { DEPRECATED_EDITION_LANGUAGE } from '~/domain/series/infrastructure/graphql/types'
import { ReleaseDate, seriesReferenceOf } from '~/domain/series/primitives'
import { builder } from '~/domain/shared/graphql/builder'
import {
  aiUnavailable,
  badUserInput,
  domainError,
  premiumRequired,
} from '~/domain/shared/graphql/errors'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

/** A book Découvrir shows, as the app names it. */
const ReleaseInput = builder.inputType('ReleaseInput', {
  description:
    'A book Découvrir shows — a saga’s volume, an edition awaited, an award winner — named ' +
    'by what the app already knows of it.',
  fields: (t) => ({
    title: t.field({ type: 'BookTitle', required: true }),
    authors: t.field({ type: ['AuthorName'], required: true }),
    format: t.field({ type: BookFormatEnum, required: true }),
    language: t.field({
      type: BookLanguageEnum,
      required: false,
      description: 'The edition’s language. Absent, the book is described in the app’s.',
    }),
    seriesId: t.field({
      type: 'SeriesId',
      required: false,
      description: 'The saga it is a volume of, with `seriesName` and `volume`.',
    }),
    seriesName: t.field({ type: 'SeriesName', required: false }),
    volume: t.field({ type: 'VolumeNumber', required: false }),
    isbn13: t.field({
      type: 'Isbn13',
      required: false,
      description: 'The ISBN the web search found, for the model to check.',
    }),
    releasedOn: t.string({
      required: false,
      description:
        'When it comes or came out, as found: `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. Ignored ' +
        'when it is none of them.',
    }),
    coverUrl: t.field({ type: 'CoverUrl', required: false }),
  }),
})

/** A hint the model is told, dropped when it is not a date. */
const releasedOnOf = (value: string | null | undefined) => {
  if (!value) return undefined
  try {
    return ReleaseDate(value)
  } catch {
    return undefined
  }
}

builder.mutationFields((t) => ({
  describeRelease: t.field({
    type: ReleaseDescriptionType,
    description:
      'Describe a book Découvrir shows, for its page, as a scan describes one: the ' +
      'web-grounded model fills in its summary, genre, pages and publisher, and Audible the ' +
      'narrators and running time of a recording. About ten seconds the first time.\n\n' +
      'Kept for every reader who opens the same book in the same language, for sixty ' +
      'days: a kept description is free, and the call that writes one spends one scan of ' +
      'the caller’s allowance. Refused with ' +
      '`QUOTA_EXHAUSTED` when the reader’s allowance is used up and nobody described it ' +
      'yet, `PREMIUM_REQUIRED` without a subscription, `SCAN_FAILED` ' +
      '(`AI_UNAVAILABLE` while the AI is out of credit) when the model call errors.',
    deprecationReason:
      'Use `describeReleaseOf`, which names the item and answers the release every list draws.',
    args: { book: t.arg({ type: ReleaseInput, required: true }) },
    resolve: async (_root, { book }, context) =>
      match(
        await DiscoveryUseCase.describeRelease(
          context.userId,
          {
            title: book.title,
            authors: book.authors,
            format: heldAs(book.format).format ?? 'book',
            ...(book.language ? { language: book.language } : {}),
            ...(book.seriesId && book.seriesName
              ? {
                  series: {
                    saga: seriesReferenceOf(book.seriesId).saga,
                    name: book.seriesName,
                    kind: 'main' as const,
                    ...(book.volume != null ? { volume: book.volume } : {}),
                  },
                }
              : {}),
            ...(book.isbn13 ? { isbn13: book.isbn13 } : {}),
            ...(releasedOnOf(book.releasedOn) ? { releasedOn: releasedOnOf(book.releasedOn) } : {}),
            ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
          },
          await languageOfReader(context),
        ),
      )
        .with('quota-exhausted', () => domainError('QUOTA_EXHAUSTED', 'Scan allowance is used up'))
        .with('ai-unavailable', aiUnavailable)
        .with('premium-required', premiumRequired)
        .with({ failed: P.string }, ({ failed }) => domainError('SCAN_FAILED', failed))
        .with({ book: P.any }, (description) => description)
        .exhaustive(),
  }),
  lookUpDiscovery: t.field({
    type: DiscoveryType,
    deprecationReason: 'Découvrir left the iOS app: nothing replaces the first look.',
    description:
      'Look up now, on the web, every saga, then every author, the reader follows in that ' +
      'format that was never looked up, rather than wait for the hourly pass — for the first look at the ' +
      'tab, and a saga followed since. Slow: grounded model calls, a few side by side, up ' +
      'to about ninety seconds; whatever is left goes to the hourly pass. Answers the tab.',
    args: { format: t.arg({ type: ReleaseFormatEnum, required: true }) },
    resolve: async (_root, { format }, context) =>
      DiscoveryUseCase.lookUpUnwatched(context.userId, await languageOfReader(context), format),
  }),
  lookUpSagaReleases: t.field({
    type: SagaReleasesType,
    description:
      'Look a saga up on the web now in the edition opened, when nobody ever did — one ' +
      'grounded call, about ten seconds — and answer what it has for the reader. An ' +
      'edition already looked up is answered as it stands.',
    args: {
      seriesId: t.arg({ type: 'SeriesId', required: true }),
      language: t.arg({
        type: BookLanguageEnum,
        required: false,
        description: 'Beside a bare saga key: the edition opened.',
        deprecationReason: DEPRECATED_EDITION_LANGUAGE,
      }),
    },
    resolve: (_root, args, context) => {
      const { saga, language } = seriesReferenceOf(args.seriesId, args.language ?? undefined)
      if (!language) return badUserInput('The series id names no edition')
      return DiscoveryUseCase.lookUpSaga(context.userId, saga, language)
    },
  }),
}))
