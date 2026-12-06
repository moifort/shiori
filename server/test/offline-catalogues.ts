import { mock } from 'bun:test'

/** Keeps a test off the free catalogues and cover sources: `addBook` asks
 *  them for the ISBN, pages and cover a book came without, and a test that
 *  adds books must not wait on the BnF, Open Library or Amazon. Every lookup answers
 *  nothing, so a book is saved as sent. */
export const offlineCatalogues = () => {
  mock.module('~/domain/scan/infrastructure/bnf', () => ({
    bnfEditionsOf: async () => [],
    bnfTranslationsOf: async () => [],
  }))
  mock.module('~/domain/book/infrastructure/open-library', () => ({
    openLibraryWorksOf: async () => [],
    openLibraryEditionOf: async () => undefined,
    openLibraryCoverOf: async () => undefined,
    openLibraryCoverByTitle: async () => undefined,
    openLibraryIsbnsOf: async () => [],
  }))
  mock.module('~/domain/book/infrastructure/amazon-cover', () => ({
    amazonCoverOf: async () => undefined,
  }))
  mock.module('~/domain/book/infrastructure/epagine-cover', () => ({
    epagineCoverOf: async () => undefined,
  }))
}
