import { AWARD_LANGUAGES } from '~/domain/award/business-rules'
import type { Award } from '~/domain/award/types'
import { queryWikidata } from '~/system/wikidata'

/** The English label of each award's item on Wikidata: looked up by label
 *  rather than by Q-id so a wrong id cannot silently match nothing. */
const LABELS: Record<Award, string> = {
  hugo: 'Hugo Award for Best Novel',
  nebula: 'Nebula Award for Best Novel',
  'locus-sf': 'Locus Award for Best Science Fiction Novel',
  'locus-fantasy': 'Locus Award for Best Fantasy Novel',
  clarke: 'Arthur C. Clarke Award',
  'world-fantasy': 'World Fantasy Award for Best Novel',
  goncourt: 'Prix Goncourt',
}

const AUTHORS_SEPARATOR = '|'

/** How long one award's query may take. The query service lets a query run up
 *  to a minute, and the daily pass asks one per award in a row, so without a
 *  bound a slow day outlasts the function's 180 s; seven awards at 20 s each
 *  stay under it. An award past its time is asked again the next day. */
export const WINNERS_TIMEOUT_MS = 20_000

/** Every work that received the award after a year, with its title and
 *  authors in the language the award crowns. Only works with an author: the
 *  people who won are recorded as receiving the award too, and a work entered
 *  without its author yet is taken on a later day, once it has one. */
const queryOf = (award: Award, after: number) => `
SELECT ?title ?year (GROUP_CONCAT(DISTINCT ?authorName; separator="${AUTHORS_SEPARATOR}") AS ?authors) WHERE {
  ?award rdfs:label "${LABELS[award]}"@en .
  ?work p:P166 ?statement .
  ?statement ps:P166 ?award ; pq:P585 ?date .
  BIND(YEAR(?date) AS ?year)
  FILTER(?year > ${after})
  ?work wdt:P50 ?author .
  ?author rdfs:label ?authorName . FILTER(LANG(?authorName) = "${AWARD_LANGUAGES[award]}")
  ?work rdfs:label ?title . FILTER(LANG(?title) = "${AWARD_LANGUAGES[award]}")
} GROUP BY ?work ?title ?year`

type Binding = { title: { value: string }; year: { value: string }; authors: { value: string } }

export type WikidataWinner = { year: number; title: string; authors: string[] }

/** The winners a SPARQL answer lists, the authors in the order Wikidata gave. */
export const winnersOfAnswer = (bindings: readonly Binding[]): WikidataWinner[] =>
  bindings.flatMap(({ title, year, authors }) => {
    const names = authors.value
      .split(AUTHORS_SEPARATOR)
      .map((name) => name.trim())
      .filter(Boolean)
    const presented = Number(year.value)
    return names.length > 0 && Number.isInteger(presented)
      ? [{ year: presented, title: title.value.trim(), authors: names }]
      : []
  })

/** The award's winners Wikidata records after a year. Throws on an answer that
 *  is not a success, or one that takes longer than the timeout: the caller logs
 *  it and asks again the next day. */
export const winnersAfter = async (
  award: Award,
  after: number,
  timeoutMs = WINNERS_TIMEOUT_MS,
): Promise<WikidataWinner[]> =>
  winnersOfAnswer(
    await queryWikidata<Binding>(queryOf(award, after), AbortSignal.timeout(timeoutMs)),
  )
