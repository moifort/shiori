import { BookUseCase } from '~/domain/book/use-case'

/** The catalogue pass, called by Cloud Scheduler every quarter of an hour: the
 *  books flagged as incomplete — Kindle ebooks imported without an ISBN, older
 *  records without pages or a cover — are looked up in the free catalogues
 *  a few dozen at a time, so a library of hundreds is done within the hour or
 *  two after its import, at a pace the BnF and Open Library never notice.
 *
 *  Admin-token gated like every `/admin/` route, and idempotent: a book looked
 *  up has left the list, so a retried run picks up where the last one stopped.
 *  Always answers 200 with the counts. */
export default defineEventHandler(async () => BookUseCase.completeFromCatalogues())
