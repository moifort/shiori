import { AudibleQuery } from '~/domain/audible/query'
import { authorKeyOf } from '~/domain/author/primitives'
import { AuthorQuery } from '~/domain/author/query'
import { releaseShownOf, storeUrlOf } from '~/domain/awaited-edition/business-rules'
import type { AwaitedEditionView, EditionOffer } from '~/domain/awaited-edition/types'
import { BookLanguageEnum } from '~/domain/book/infrastructure/graphql/enums'
import {
  AuthorDiscoveryType,
  AuthorReleasesType,
  ReleaseFormatEnum,
} from '~/domain/discovery/infrastructure/graphql/types'
import { ReleaseType, releaseViewFor } from '~/domain/release/infrastructure/graphql/types'
import { builder } from '~/domain/shared/graphql/builder'
import { objectStore } from '~/system/object-store'

/** Why a field moved: the list and the page draw one record. */
export const READ_RELEASE = 'Read `release`, which the list and the page draw alike.'

export const AwaitedStateEnum = builder.enumType('AwaitedState', {
  description: 'Where an edition the reader awaits stands.',
  values: {
    UNANNOUNCED: { value: 'unannounced', description: 'The web has found nothing of it yet.' },
    ANNOUNCED: {
      value: 'announced',
      description: 'Found, but not out: announced for a date, or for none yet.',
    },
    AVAILABLE: {
      value: 'available',
      description: 'Out: a printed edition past its date, a recording once Audible confirmed it.',
    },
  } as const,
})

export const AwaitedEditionType = builder
  .objectRef<AwaitedEditionView>('AwaitedEdition')
  .implement({
    description:
      'A book the reader waits to see come out in the language of their app, in one ' +
      'format: translated into print, or recorded. The web is searched for it once a ' +
      'week, and an alert goes out the day it comes out. It stops being awaited on its ' +
      'own once the library holds it — the Audible sync bringing it in, or the reader ' +
      'adding it.',
    fields: (t) => ({
      id: t.field({ type: 'AwaitedEditionId', resolve: (view) => view.id }),
      format: t.field({ type: ReleaseFormatEnum, resolve: (view) => view.format }),
      language: t.field({
        type: BookLanguageEnum,
        description: 'The language it is awaited in: the app’s when the reader asked.',
        resolve: (view) => view.language,
      }),
      state: t.field({ type: AwaitedStateEnum, resolve: (view) => view.state }),
      watched: t.boolean({
        description: 'Whether the web was ever searched for it.',
        resolve: (view) => view.watched,
      }),
      title: t.field({
        type: 'BookTitle',
        description: 'Its title in the language awaited once found, else the original’s.',
        deprecationReason: READ_RELEASE,
        resolve: (view) => view.found?.title ?? view.source.title,
      }),
      originalTitle: t.field({
        type: 'BookTitle',
        description: 'The title of the book it was awaited from.',
        deprecationReason: READ_RELEASE,
        resolve: (view) => view.source.title,
      }),
      originalLanguage: t.field({
        type: BookLanguageEnum,
        deprecationReason: READ_RELEASE,
        resolve: (view) => view.source.language,
      }),
      release: t.field({
        type: ReleaseType,
        description:
          'The edition as every list and its page show it, described or not: what to draw.',
        resolve: (view, _args, context) => releaseViewFor(releaseShownOf(view), context),
      }),
      authors: t.field({
        type: ['AuthorName'],
        deprecationReason: READ_RELEASE,
        resolve: (view) => view.source.authors,
      }),
      favoriteAuthor: t.boolean({
        description:
          'Whether the reader hearted one of its authors: the edition is then a favourite ' +
          'author’s news too. Their hearts are read once a request.',
        resolve: async (view, _args, context) => {
          const hearted = await AuthorQuery.favoriteKeys(context.userId)
          return view.source.authors.some((name) => hearted.has(authorKeyOf(name)))
        },
      }),
      date: t.string({
        nullable: true,
        deprecationReason: READ_RELEASE,
        description:
          'When it comes out or came out, as precisely as announced: `YYYY`, `YYYY-MM` ' +
          'or `YYYY-MM-DD`. Null until found, and for an edition announced with no date.',
        resolve: (view) => view.found?.date ?? null,
      }),
      coverUrl: t.string({
        nullable: true,
        description:
          'The edition’s own cover once found, else the cover of the book it was ' +
          'awaited from.',
        deprecationReason: READ_RELEASE,
        resolve: async (view) =>
          view.found?.coverUrl ??
          view.source.coverUrl ??
          (view.source.coverPath
            ? await objectStore().downloadUrl(view.source.coverPath)
            : (view.source.catalogueCoverUrl ?? null)),
      }),
      storeUrl: t.string({
        nullable: true,
        deprecationReason: READ_RELEASE,
        description:
          'Where to get it: the recording’s page on the reader’s Audible store, which ' +
          'the Audible app opens on the title, or a search for it on the store of its ' +
          'language while Audible has not confirmed it; the printed edition’s page on ' +
          'Amazon once its ISBN is known, a search for its title and author until then. ' +
          'Null until the edition is found.',
        resolve: async (view, _args, { userId }) => {
          const asin = view.format === 'audiobook' ? view.found?.asin : undefined
          const own = asin ? await AudibleQuery.recordingUrlOf(userId, asin) : undefined
          return (
            own ??
            (view.found
              ? storeUrlOf(view.format, view.language, view.found, view.source.authors[0])
              : null) ??
            null
          )
        },
      }),
      awaitedAt: t.field({
        type: 'DateTime',
        description: 'When the reader started awaiting it.',
        resolve: (view) => view.awaitedAt,
      }),
      seenAt: t.field({
        type: 'DateTime',
        nullable: true,
        description:
          'The last time something new was seen of it: the weekly look that found it ' +
          'announced or dated, or its day of release once out. Null while nothing was ' +
          'ever found. A list of what came lately files it at this moment when it is ' +
          'later than `awaitedAt`.',
        resolve: (view) => view.seenAt ?? null,
      }),
      availableSince: t.field({
        type: 'DateTime',
        nullable: true,
        description:
          'Once out, when it became one the reader could have: the latest of the day it ' +
          'was awaited, its day of release and the alert that announced it. What the ' +
          'wishlist’s « Récemment disponibles » orders it by. Null while it is not out.',
        resolve: (view) => view.availableSince ?? null,
      }),
      sourceBookId: t.field({
        type: 'BookId',
        nullable: true,
        description:
          'The book it was awaited from, on its owner’s shelf. Null for one awaited from ' +
          'a scan’s review without being added to the library.',
        resolve: (view) => view.source.bookId ?? null,
      }),
      recommendedBy: t.string({
        nullable: true,
        description:
          'The first name of the friend whose book it was awaited from: who recommended ' +
          'it. Null for one awaited from the reader’s own shelf or a scan.',
        resolve: (view) => view.recommendedBy ?? null,
      }),
      ownerId: t.field({
        type: 'UserId',
        description: 'Whose shelf that book is on: the reader’s, or a friend’s.',
        resolve: (view) => view.source.ownerId,
      }),
    }),
  })

export const EditionOfferType = builder.objectRef<EditionOffer>('EditionOffer').implement({
  description:
    'What a book’s page offers to await: its edition in the language of the app, in ' +
    'each format it may be awaited in, and the ones the reader awaits already.',
  fields: (t) => ({
    formats: t.field({
      type: [ReleaseFormatEnum],
      description:
        'The formats it may be awaited in: translated and recorded for a book in another ' +
        'language, recorded only for a printed book in the app’s language, nothing for a ' +
        'recording in it; a book that names no language is taken to be in the app’s. ' +
        'Whether a store sells the edition already does not matter: it is then awaited out.',
      resolve: (offer) => offer.formats,
    }),
    awaited: t.field({
      type: [AwaitedEditionType],
      description: 'The editions of this book the reader awaits already.',
      resolve: (offer) => offer.awaited,
    }),
  }),
})

// An author's news carries the editions of theirs the reader awaits. Declared
// here rather than on the Découvrir types, which the awaited types build on.
const authorAwaitedDescription =
  'The editions of theirs the reader awaits in that format that are announced or out, ' +
  'the ones out first — a work the web found under the same title is left to them.'

builder.objectFields(AuthorReleasesType, (t) => ({
  awaited: t.field({
    type: [AwaitedEditionType],
    description: authorAwaitedDescription,
    resolve: (releases) => releases.awaited,
  }),
}))

builder.objectFields(AuthorDiscoveryType, (t) => ({
  awaited: t.field({
    type: [AwaitedEditionType],
    description: authorAwaitedDescription,
    resolve: (row) => row.awaited,
  }),
}))
