/** The corrections a reading of one Serbian reader's shelf gave on 2026-12-11,
 *  keyed by work: title, authors, edition language and format as the records
 *  hold them. Public bibliographic facts only — no reader, no record id. The
 *  languages are the ones the spines are printed in; the Laguna editions
 *  (ISBN, cover) are those the publisher's own pages list for the titles the
 *  shelf credited to Laguna, and no other book is given an edition. Read by
 *  migration 59 alone. */

export type EditionCorrection = {
  /** The language the edition is printed in. */
  language: string
  /** The title as printed, where the record holds another edition's. */
  title?: string
  authors?: string[]
  /** The edition the publisher lists for this book. */
  edition?: { isbn13: string; coverUrl: string; publisher?: string }
  /** The record holds another language's edition — its ISBN, cover and page
   *  count — which is dropped. */
  foreignEditionDropped?: true
  /** The series' name as this edition prints it. */
  seriesName?: string
  /** The subgenres, written in the edition's language as a scan writes them,
   *  in place of the ones written in the language wrongly guessed. */
  subgenres?: string[]
  /** The record now holds its exact edition and a synopsis: it no longer waits
   *  for a description. */
  described?: true
}

/** The key a record is looked up by: what it holds, joined. */
export const correctionKeyOf = (
  title: string,
  authors: readonly string[],
  language: string | undefined,
  format: string | undefined,
) => [title, authors.join(', '), language ?? '', format ?? ''].join(' | ')

/** Shared catalogues filed under a wrong language from these records, read by
 *  no other reader: they are deleted, and the corrected language's is written
 *  again by the first opening that needs it. */
export const MISFILED_CATALOGUES = ['magnus-ceis-i-bogovi-asgarda--rik-dzordan~fr']

export const EDITION_CORRECTIONS: Record<string, EditionCorrection> = {
  'Artemis Faul - Operacija Arktik | Oven Kolfer | fr | book': {
    language: 'sr',
  },
  'Bezdusni | Rebeka Ros | es | book': {
    language: 'sr',
  },
  'Bitka za lavirint | Rik Džordan | fr | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652136216',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/462ef334-80b4-4c6b-94b2-f1ce3182cedc/persi-dzekson-4-bitka-za-lavirint-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Crni hrašć | Dušan Bulić | fr | book': {
    language: 'sr',
  },
  'Familiar | Li Bardugo | es | book': {
    language: 'sr',
  },
  'Faust | Johann Wolfgang Gete | ru | book': {
    language: 'sr',
    authors: ['Johan Volfgang Gete'],
  },
  'Game On | Navessa Allen | en | book': {
    language: 'sr',
    subgenres: ['Savremena ljubavna priča', 'Od neprijatelja do ljubavnika', 'Lažna veza'],
    title: 'Igra počinje',
    edition: {
      isbn13: '9788652163083',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/738d51fe-ab11-4a5e-8baa-f5e95a894ce0/Igra-pocinje-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Između krajnosti | Иван Исачковић | en | book': {
    language: 'sr',
    authors: ['Ivan Ivačković'],
    edition: {
      isbn13: '9788652135240',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/a02f5c53-b463-4848-9b1b-290ce06302d6/izmedju-krajnosti-ivan-ivackovic-m-w1200.webp',
      publisher: 'Laguna',
    },
  },
  'JEDAN DAN IVANA DENISOVIČA | Aleksandar Solženjicin | en | book': {
    language: 'sr',
  },
  'Kradljivac munje | Rik Džordan | fr | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652126088',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/11e56f30-992b-4dc0-b862-6204f36722b4/persi-dzekson-i-bogovi-olimpa-i-kradljivac-munje-rik-riordan-m-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Kuća u ulici Mazar | Džudi Blum | fr | book': {
    language: 'sr',
  },
  'Kuća u ulici Mazar | Sandra Sisneros | fr | book': {
    language: 'sr',
    subgenres: ['Roman o odrastanju', 'Čikanska književnost'],
    foreignEditionDropped: true,
  },
  'Kćerka boginje Meseča | Su Lin Ten | es | book': {
    language: 'sr',
  },
  'Mač leta | Rik Džordan | fr | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652145850',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/cce8594a-4a05-4029-802e-5de409c15bd8/Magnus-Cejs-Mac-leta-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
    seriesName: 'Magnus Čejs i bogovi Asgarda',
  },
  'Mlad Mesec | Stepen Majer | es | book': {
    language: 'sr',
  },
  'Moj ljeksikon |  | fr | book': {
    language: 'sr',
  },
  'More čudovišta | Rik Džordan | fr | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652128419',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/52089e9a-5f2f-483a-ad52-eb9ce8b846a8/persi-dzekson-i-bogovi-olimpa-ii-more-cudovista-rik-riordan-m-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Noćna škola |  | fr | book': {
    language: 'sr',
  },
  'Noćna škola: Završnica |  | fr | book': {
    language: 'sr',
  },
  'Ostani sa mnom | Ejmi Doz | en | book': {
    language: 'sr',
  },
  'Pesme | Miloš Crnjanski | en | book': {
    language: 'sr',
  },
  'Pomorandže nisu jedino voće | DŽENET VINTERSON | en | book': {
    language: 'sr',
    subgenres: ['Roman o odrastanju', 'Kvir', 'Autofikcija'],
    foreignEditionDropped: true,
  },
  'Pomracenje | Stepen Majer | es | book': {
    language: 'sr',
  },
  'Poslednji bog olimpa | Rik Džordan | fr | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652136223',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/1080034a-8c69-41a4-b5a0-f2e5f5b1bfb2/persi-dzekson-5-poslednji-bog-Olimpa-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Praskozorje | Stepen Majer | es | book': {
    language: 'sr',
  },
  'Prvi put zovem | B. K. Borison | en | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652160419',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/5cb0eb96-601e-4ca4-a882-67b2765671d7/Prvi-put-zovem-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Razgori me | Tahere Mafi | es | book': {
    language: 'sr',
  },
  'Slomi mi srce | Ket T. Mejsen | es | book': {
    language: 'sr',
    subgenres: ['Savremena ljubavna priča', 'Od neprijatelja do ljubavnika'],
    edition: {
      isbn13: '9788652164592',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/24036574-d844-49dc-9e3c-a07fa3f92b1e/Slomi-mi-srce-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'Srce sunčeve ratnice | Su Lin Ten | es | book': {
    language: 'sr',
  },
  'Sumrak | Stepen Majer | es | book': {
    language: 'sr',
    subgenres: ['Mračna fantastika', 'Za mlade', 'Vampiri'],
    foreignEditionDropped: true,
  },
  'Sunčev ratnik | Alvin Hamilton | es | book': {
    language: 'sr',
  },
  'Tajni dnevnik Adrijana Mola | Su Trezven, Momo Kapor | fr | book': {
    language: 'sr',
  },
  'Tajni dnevnik Adrijana Mola (13 3/4 god.) | Su Trezven | fr | book': {
    language: 'sr',
  },
  'Tamo gdje tama miruje | A. B. Poranek | es | book': {
    language: 'hr',
  },
  'Titanova kletva | Rik Džordan | fr | book': {
    language: 'sr',
    edition: {
      isbn13: '9788652128426',
      coverUrl:
        'https://laguna.oozmi-cdn.com/images/c17d168d-b7db-4b55-a4da-56117aaa4533/persi-dzekson-i-bogovi-olimpa-iii-titanova-kletva-rik-riordan-m-w1200.webp',
      publisher: 'Laguna',
    },
    described: true,
  },
  'U DOLINI RIJEKE ISSE | MILOSZ | en | book': {
    language: 'hr',
    subgenres: ['Povijesni roman', 'Roman o odrastanju', 'Autobiografski roman'],
    foreignEditionDropped: true,
  },
  'Vodič za devojčice |  | fr | book': {
    language: 'sr',
  },
  'Zamisli me | Tahere Mafi | es | book': {
    language: 'sr',
  },
  'Zapisi iz podzemlja | F. M. Dostojevski | en | book': {
    language: 'sr',
    subgenres: ['Filozofski roman', 'Egzistencijalizam', 'Klasična književnost'],
    foreignEditionDropped: true,
  },
  'drzava i sloboda |  | en | book': {
    language: 'sr',
    title: 'Država i sloboda',
    authors: ['Mihail Bakunjin'],
  },
  'Žitija svetaca | Li Bardugo | es | book': {
    language: 'sr',
  },
  'ЉУБАВ | Живојин Павловић | en | book': {
    language: 'sr',
  },
  'БЕВЋИР | Ненад Станковић | en | book': {
    language: 'sr',
  },
  'ДИВАН | Владика Николај | en | book': {
    language: 'sr',
  },
  'ПЕСМЕ | Бранко Миљковић | en | book': {
    language: 'sr',
    subgenres: ['Неосимболизам', 'Српска књижевност'],
  },
  'Песме | Иван В. Лалић | en | book': {
    language: 'sr',
    subgenres: ['Српска поезија', 'Европски модернизам', 'Превод'],
  },
  'СЛОВО О ТРЕЗВЕНОУМЉУ | Архимандрит Емилијан | ru | book': {
    language: 'sr',
    subgenres: ['Православље', 'Аскетика', 'Духовни живот'],
    foreignEditionDropped: true,
  },
  'Срећан је ко уме да воли | Х.Хесе | en | book': {
    language: 'sr',
    subgenres: ['Филозофија', 'Класична књижевност'],
  },
  'ТАЈНА ХРИСТА |  | en | book': {
    language: 'sr',
    subgenres: ['Теологија', 'Хришћанство'],
    foreignEditionDropped: true,
  },
  'ХРЕСТОМАТИЈА | VASKO POPA | ru | book': {
    language: 'sr',
  },
}
