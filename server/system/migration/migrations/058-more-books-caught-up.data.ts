/** Facts gathered on 2026-12-11 by the nightly data catch-up for records
 *  still incomplete after migrations 56 and 57, keyed by work: title, authors,
 *  edition language and format as the records hold them. Public bibliographic
 *  facts only — no reader, no record id. Publishers come from the BnF record of
 *  the ISBN a book holds, the publisher its ISBN prefix is registered to, or
 *  the only French edition of the work; years and synopses from publisher and
 *  review pages read that night (`web`) or from what is commonly known of a
 *  well-known work (`knowledge`), the synopsis written in our own words in the
 *  language of the readers who hold it. Serbian editions recorded under
 *  another language get no subgenres: their label would carry the wrong
 *  language. Read by migration 58 alone. */

import type { BookFacts } from '~/system/migration/migrations/056-incomplete-books-completed.data'

export const BOOK_FACTS: Record<string, BookFacts> = {
  // Editions: the BnF record of the ISBN the book holds.
  'Môth | Xavier Dorison, Christophe Bec | fr | book': { publisher: 'Les Humanoïdes Associés' },

  // Editions: the publisher the ISBN the book holds is registered to.
  'Little Deaths | Emma Flint | en | book': { publisher: 'Little, Brown and Company' },

  // Editions: the work's only French edition, every format.
  'La femme de ménage se marie | Freida McFadden | fr | book': { publisher: 'City Éditions' },

  // Synopses and a year read on publisher and review pages.
  'Heavenly Bodies | Imani Erriu | en | book': {
    synopsis: {
      en: 'In a world ruled by the Stars, cruel and merciless gods, the human princess Elara lives under a prophecy that she will love one of them and that this love will destroy them both. After the Star Ariete kills her parents, she is taken to the kingdom of Helios, whose prince trains her as a weapon in their war on the Stars, and a pull neither can resist grows between them.',
    },
    synopsisSource: 'web',
  },
  'Overruled | Lana Ferguson | en | book': {
    synopsis: {
      en: 'Dani and Ezra are rival divorce lawyers who clash in court and agree to keep things purely physical outside it. As their cases and the schemes of Ezra’s domineering father push them together, what was meant to stay casual turns into feelings neither of them planned for.',
    },
    synopsisSource: 'web',
  },
  'Blue Arrow Island | Brenda Rothert | en | book': {
    year: 2025,
    synopsis: {
      en: 'Briar Hollis, a dissident under an oppressive regime, is sent to a prison island instead of being executed. There she meets the leader of the island’s most feared faction, and a forbidden romance grows between them while she works to bring the new order down.',
    },
    synopsisSource: 'web',
  },
  'Prvi put zovem | B. K. Borison | en | book': {
    genre: 'romance',
    year: 2025,
    synopsis: {
      en: 'Aiden Valentine hosts a late-night love-advice show on a Baltimore radio station that is losing its listeners. When a caller named Lucie admits on air that she has given up on love, the segment goes viral, the station keeps her on, and the host and the caller slowly fall for each other.',
    },
    synopsisSource: 'web',
  },

  // Serbian editions of well-known works: genre, year of first publication, synopsis.
  'Faust | Johann Wolfgang Gete | ru | book': {
    genre: 'drama',
    year: 1808,
    synopsis: {
      en: 'The scholar Faust, weary of the limits of human knowledge, strikes a wager with the devil Mephistopheles, who promises him every experience life can offer. His pursuit of pleasure leads to the seduction and ruin of the young Gretchen, the tragedy at the heart of Goethe’s drama.',
    },
    synopsisSource: 'knowledge',
  },
  'Poslednji bog olimpa | Rik Džordan | fr | book': {
    genre: 'fantasy',
    year: 2009,
    synopsis: {
      en: 'The last volume of Percy Jackson and the Olympians. While the gods are away fighting the monster Typhon, the Titan Kronos marches on Olympus, now above New York, and Percy leads the demigods of Camp Half-Blood in the city’s defence as the great prophecy comes due.',
    },
    synopsisSource: 'knowledge',
  },
  'Artemis Faul - Operacija Arktik | Oven Kolfer | fr | book': {
    genre: 'fantasy',
    year: 2002,
    synopsis: {
      en: 'Young criminal mastermind Artemis Fowl learns that his missing father may be alive, held by the Russian mafia in the Arctic. To rescue him he makes an uneasy alliance with the fairy officer Holly Short, while a goblin uprising threatens the fairy world beneath the earth.',
    },
    synopsisSource: 'knowledge',
  },
  'Kćerka boginje Meseča | Su Lin Ten | es | book': {
    genre: 'fantasy',
    year: 2022,
    synopsis: {
      en: 'Xingyin, daughter of the moon goddess Chang’e, grows up hidden on the moon until her powers give her away and she must flee. In the Celestial Kingdom she trains beside the emperor’s son, becomes a skilled archer, and sets out to win her mother’s freedom from the Celestial Emperor.',
    },
    synopsisSource: 'knowledge',
  },
  'Srce sunčeve ratnice | Su Lin Ten | es | book': {
    genre: 'fantasy',
    year: 2022,
    synopsis: {
      en: 'The sequel to Daughter of the Moon Goddess. Back home with her mother, Xingyin is drawn again into the conflicts of the Celestial Kingdom, torn between two men she cares for and facing a threat that could undo the whole realm.',
    },
    synopsisSource: 'knowledge',
  },
  'Razgori me | Tahere Mafi | es | book': {
    genre: 'science-fiction',
    year: 2014,
    synopsis: {
      en: 'The third volume of the Shatter Me series. After the fall of Omega Point, Juliette, whose touch can kill, joins forces with Warner and prepares to lead the fight against the Reestablishment.',
    },
    synopsisSource: 'knowledge',
  },
}
