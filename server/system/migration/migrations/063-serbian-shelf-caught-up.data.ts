/** Facts gathered on 2026-12-12 by the nightly data catch-up for the Serbian
 *  and Croatian editions that migration 59 retagged, keyed by work as the
 *  records now hold them: title, authors, edition language and format. Public
 *  bibliographic facts only — no reader, no record id. Page counts are read on
 *  Laguna's page for the ISBN the record holds. Subgenres are written in the
 *  edition's language and script, in the words those shelves already use
 *  (« Roman O Odrastanju », « Savremena Ljubavna Priča », « Za Mlade »).
 *  Genres, years and synopses come from Laguna's and other publishers' pages
 *  read that night (`web`); synopses are in our own words, in the language of
 *  the reader who holds the book. Read by migration 63 alone. */

import type { BookFacts } from '~/system/migration/migrations/056-incomplete-books-completed.data'

const percyJackson = ['Mitološka Fantastika', 'Grčka Mitologija', 'Za Mlade']
const twilight = ['Paranormalna Romansa', 'Vampiri', 'Za Mlade']
const shatterMe = ['Distopija', 'Za Mlade']
const moonGoddess = ['Mitološka Fantastika', 'Kineska Mitologija']
const adrianMole = ['Roman U Formi Dnevnika', 'Roman O Odrastanju']
const nightSchool = ['Za Mlade', 'Misterija']

export const BOOK_FACTS: Record<string, BookFacts> = {
  // Laguna editions: the page count of the ISBN the record holds.
  'Kradljivac munje | Rik Džordan | sr | book': { subgenres: percyJackson, pageCount: 368 },
  'More čudovišta | Rik Džordan | sr | book': { subgenres: percyJackson, pageCount: 264 },
  'Titanova kletva | Rik Džordan | sr | book': { subgenres: percyJackson, pageCount: 304 },
  'Bitka za lavirint | Rik Džordan | sr | book': { subgenres: percyJackson, pageCount: 352 },
  'Poslednji bog olimpa | Rik Džordan | sr | book': { subgenres: percyJackson, pageCount: 376 },
  'Mač leta | Rik Džordan | sr | book': {
    subgenres: ['Mitološka Fantastika', 'Nordijska Mitologija', 'Za Mlade'],
    pageCount: 472,
  },
  'Prvi put zovem | B. K. Borison | sr | book': {
    subgenres: ['Savremena Ljubavna Priča'],
    pageCount: 408,
  },
  'Između krajnosti | Ivan Ivačković | sr | book': {
    genre: 'art',
    subgenres: ['Muzička Publicistika', 'Jugoslovenski Rok'],
    pageCount: 296,
    synopsis: {
      en: 'A guide to the albums of Azra and Branimir “Džoni” Štulić, the records that made the early 1980s a golden age of Yugoslav rock, taken one by one.',
    },
    synopsisSource: 'web',
  },

  // Works identified on their publisher's page.
  'Noćna škola | K. Dž. Doerti | sr | book': {
    genre: 'thriller',
    subgenres: nightSchool,
    year: 2012,
    synopsis: {
      en: 'Allie Sheridan hates her school, her brother has vanished and she has just been arrested again, so her parents send her to Cimmeria Academy. The boarding school is anything but ordinary: its rules are strict, its pupils guarded, and a secret group called Night School meets behind its walls.',
    },
    synopsisSource: 'web',
  },
  'Noćna škola: Završnica | K. Dž. Doerti | sr | book': {
    genre: 'thriller',
    subgenres: nightSchool,
    year: 2015,
    synopsis: {
      en: 'The fifth and last volume of the Night School series. Hurt and shaken but not beaten, Allie and her friends enter the final round of the fight for the secret organisation Orion, with little time left and everything at stake.',
    },
    synopsisSource: 'web',
  },
  'Ostani sa mnom | Ejmi Doz | sr | book': {
    genre: 'romance',
    subgenres: ['Savremena Ljubavna Priča'],
  },
  'Tamo gdje tama miruje | A. B. Poranek | hr | book': {
    genre: 'fantasy',
    subgenres: ['Mračna Fantastika', 'Slavenska Mitologija'],
    year: 2024,
    synopsis: {
      en: 'Liska, whose dangerous magic frightens her village, flees into the haunted forest and strikes a bargain with the Leszy, the demon who rules it: a year of service in his crumbling manor in exchange for being rid of her power. As the darkness of the forest stirs, she uncovers his past and her own.',
    },
    synopsisSource: 'web',
  },

  // Subgenres of well-known works, in the edition's language.
  'Mlad Mesec | Stepen Majer | sr | book': { subgenres: twilight },
  'Pomracenje | Stepen Majer | sr | book': { subgenres: twilight },
  'Praskozorje | Stepen Majer | sr | book': { subgenres: twilight },
  'Zamisli me | Tahere Mafi | sr | book': { subgenres: shatterMe },
  'Razgori me | Tahere Mafi | sr | book': { subgenres: shatterMe },
  'Kćerka boginje Meseča | Su Lin Ten | sr | book': { subgenres: moonGoddess },
  'Srce sunčeve ratnice | Su Lin Ten | sr | book': { subgenres: moonGoddess },
  'Familiar | Li Bardugo | sr | book': { subgenres: ['Istorijska Fantastika'] },
  'Žitija svetaca | Li Bardugo | sr | book': { subgenres: ['Epska Fantastika', 'Legende'] },
  'Faust | Johan Volfgang Gete | sr | book': { subgenres: ['Klasična Književnost', 'Tragedija'] },
  'Artemis Faul - Operacija Arktik | Oven Kolfer | sr | book': {
    subgenres: ['Urbana Fantastika', 'Za Mlade'],
  },
  'Tajni dnevnik Adrijana Mola | Su Trezven, Momo Kapor | sr | book': { subgenres: adrianMole },
  'Tajni dnevnik Adrijana Mola (13 3/4 god.) | Su Trezven | sr | book': { subgenres: adrianMole },
  'JEDAN DAN IVANA DENISOVIČA | Aleksandar Solženjicin | sr | book': {
    subgenres: ['Ruska Književnost', 'Gulag'],
  },
  'Pesme | Miloš Crnjanski | sr | book': { subgenres: ['Srpska Poezija', 'Modernizam'] },
}
