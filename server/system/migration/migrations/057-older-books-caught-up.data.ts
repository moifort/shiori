/** Facts gathered on 2026-12-10 by the nightly data catch-up for the older
 *  records still incomplete after migration 56, keyed by work: title, authors,
 *  edition language and format as the records hold them. Public bibliographic
 *  facts only — no reader, no record id. Publishers and page counts come from
 *  the BnF catalogue for the ISBN a record holds, or from the publisher its
 *  ISBN prefix is registered to; years from the publisher's page (Audible) or
 *  Open Library; genres, years and synopses of well-known works from a reading
 *  of each, the synopsis written in our own words in the language of the
 *  readers who hold it. A work whose records are different volumes gets only
 *  what is true of every one of them. Read by migration 57 alone. */

import type { BookFacts } from '~/system/migration/migrations/056-incomplete-books-completed.data'

export const BOOK_FACTS: Record<string, BookFacts> = {
  // Editions: the BnF record of the ISBN the book holds.
  'Old Boy | Garon Tsuchiya | fr | manga': { publisher: 'Kabuto' },
  'Old Boy | Tsuchiya Garon, Minegishi Nobuaki | fr | manga': { pageCount: 207 },
  'Babel | Denis Bajram | fr | bande-dessinee': { publisher: 'Soleil' },
  'Babel | Denis Bajram | fr | book': { publisher: 'Soleil' },
  'Le Patriarche | Denis Bajram | fr | bande-dessinee': { publisher: 'Quadrant Solaire' },
  'Le Patriarche | Denis Bajram | fr | book': { publisher: 'Quadrant Solaire' },
  'Illinois | Éric Stalner | fr | bande-dessinee': { publisher: 'Dargaud' },
  'El Santero | Xavier Dorison | fr | bande-dessinee': { publisher: 'Dargaud' },
  'Le Sang des farines | Jean-François Parot | fr | book': { publisher: 'J.-C. Lattès' },

  // Editions: the publisher the ISBN the book holds is registered to.
  'Lord Hornblower | C. S. Forester | fr | book': { publisher: 'Gallimard' },
  'Un vaisseau de ligne | C. S. Forester | fr | book': { publisher: 'Gallimard' },
  "Dernière station avant l'autoroute | Hugues Pagan | fr | book": { publisher: 'Rivages' },
  'Maison de la Terre et du Sang | Sarah J. Maas | fr | book': { publisher: 'De Saxus' },
  'Artificial Condition | Martha Wells | en | book': { publisher: 'Tor.com' },
  'Rogue Protocol | Martha Wells | en | book': { publisher: 'Tor.com' },
  'The Party | Elizabeth Day | en | book': { publisher: 'Little, Brown and Company' },
  'Great Circle | Maggie Shipstead | en | book': { publisher: 'Doubleday' },

  // Recordings: first publication and the subgenres their series already carries.
  'Sécession | Julien Centaure | fr | audiobook': {
    subgenres: ['Space opera', 'Science-fiction militaire'],
    year: 2019,
  },
  'Lumière | Julien Centaure | fr | audiobook': { year: 2020 },
  'Interférence Système | SunriseCV | fr | audiobook': {
    subgenres: ['LitRPG', 'Fantasy de progression'],
  },
  'Silvercloak | L. K. Steven | en | audiobook': { year: 2025 },
  'Star Wars - Maître-Tempête | Cavan Scott, Claire Nodot Kaufman - traductrice | fr | audiobook': {
    year: 2021,
  },

  // Classics: what the record lacks of a work everyone knows.
  'Les Misérables | Victor Hugo | fr | book': { genre: 'literary-fiction' },

  // Serbian editions recorded under another language: genre, year and a
  // synopsis for their English-speaking reader; no subgenre, whose label would
  // be tagged with the wrong language.
  'Kradljivac munje | Rik Džordan | fr | book': {
    genre: 'fantasy',
    year: 2005,
    synopsis: {
      en: 'Twelve-year-old Percy Jackson learns that he is the son of Poseidon and that the gods of Olympus are alive in modern America. Accused of stealing Zeus’s master bolt, he sets out across the country with two friends to recover it and prevent a war among the gods.',
    },
    synopsisSource: 'knowledge',
  },
  'More čudovišta | Rik Džordan | fr | book': {
    genre: 'fantasy',
    year: 2006,
    synopsis: {
      en: 'Camp Half-Blood’s magical borders are failing because the tree that protects them has been poisoned. Percy Jackson, his friend Annabeth and his newly found Cyclops half-brother Tyson sail into the Sea of Monsters to find the Golden Fleece and rescue their friend Grover.',
    },
    synopsisSource: 'knowledge',
  },
  'Titanova kletva | Rik Džordan | fr | book': {
    genre: 'fantasy',
    year: 2007,
    synopsis: {
      en: 'Percy Jackson and his friends go to the rescue of two young demigods and lose Annabeth to a monster. With the goddess Artemis also missing, Percy joins her Hunters on a quest west to free them both, while the Titan Kronos gathers his strength.',
    },
    synopsisSource: 'knowledge',
  },
  'Bitka za lavirint | Rik Džordan | fr | book': {
    genre: 'fantasy',
    year: 2008,
    synopsis: {
      en: 'Kronos’s army plans to invade Camp Half-Blood through the Labyrinth built by Daedalus, whose entrance lies inside the camp. Percy, Annabeth, Grover and Tyson go down into the shifting maze to find its maker before the Titan’s forces can use it.',
    },
    synopsisSource: 'knowledge',
  },
  'Mač leta | Rik Džordan | fr | book': {
    genre: 'fantasy',
    year: 2015,
    synopsis: {
      en: 'Magnus Chase, a homeless teenager in Boston, learns he is the son of a Norse god and dies fighting a fire giant. Taken to Valhalla, he must find the Sword of Summer before the wolf Fenris is freed and Ragnarök begins.',
    },
    synopsisSource: 'knowledge',
  },
  'Tajni dnevnik Adrijana Mola | Su Trezven, Momo Kapor | fr | book': {
    genre: 'humor',
    year: 1982,
    synopsis: {
      en: 'The diary of Adrian Mole, a teenager in an English Midlands town, who records his spots, his crush on Pandora, his parents’ crumbling marriage and his conviction that he is an undiscovered intellectual. The comedy lies in the gap between what he writes and what the reader understands.',
    },
    synopsisSource: 'knowledge',
  },
  'Tajni dnevnik Adrijana Mola (13 3/4 god.) | Su Trezven | fr | book': {
    genre: 'humor',
    year: 1982,
    synopsis: {
      en: 'The diary of Adrian Mole, a teenager in an English Midlands town, who records his spots, his crush on Pandora, his parents’ crumbling marriage and his conviction that he is an undiscovered intellectual. The comedy lies in the gap between what he writes and what the reader understands.',
    },
    synopsisSource: 'knowledge',
  },
  'JEDAN DAN IVANA DENISOVIČA | Aleksandar Solženjicin | en | book': {
    genre: 'literary-fiction',
    year: 1962,
    synopsis: {
      en: 'A single day, from reveille to lights out, in the life of Ivan Denisovich Shukhov, a prisoner in a Soviet labour camp in the early 1950s. Through the cold, the work and the struggle for a little more bread, the novel shows how a man keeps his dignity in the Gulag.',
    },
    synopsisSource: 'knowledge',
  },
  'Mlad Mesec | Stepen Majer | es | book': {
    genre: 'romance',
    year: 2006,
    synopsis: {
      en: 'After an accident at her birthday party, Edward Cullen leaves Bella Swan to protect her from his family. Heartbroken, she grows close to Jacob Black, who turns out to be a werewolf, until a misunderstanding sends her to Italy to save Edward from the Volturi.',
    },
    synopsisSource: 'knowledge',
  },
  'Pomracenje | Stepen Majer | es | book': {
    genre: 'romance',
    year: 2007,
    synopsis: {
      en: 'A vengeful vampire, Victoria, is raising an army of newborns in Seattle to kill Bella Swan. The Cullens and the Quileute werewolves join forces to protect her, while Bella has to choose between Edward and Jacob.',
    },
    synopsisSource: 'knowledge',
  },
  'Praskozorje | Stepen Majer | es | book': {
    genre: 'romance',
    year: 2008,
    synopsis: {
      en: 'Bella marries Edward and soon carries a child no one thought possible, which nearly kills her. Her daughter Renesmee is then taken for a forbidden immortal child, and the Cullens gather allies to face the Volturi.',
    },
    synopsisSource: 'knowledge',
  },
  'Zamisli me | Tahere Mafi | es | book': {
    genre: 'science-fiction',
    year: 2020,
    synopsis: {
      en: 'The last volume of the Shatter Me series. Ella Sommers, her memories altered, is held by the Reestablishment, while Warner and their friends try to reach her before the regime erases who she is for good.',
    },
    synopsisSource: 'knowledge',
  },
  'Familiar | Li Bardugo | es | book': {
    genre: 'fantasy',
    year: 2024,
    synopsis: {
      en: 'In Spain during the Inquisition, Luzia, a converso scullery maid, hides a small gift for miracles. When her mistress discovers it, she is pushed into a contest of magic before the court, where her gift and her family’s secret put her life at risk.',
    },
    synopsisSource: 'knowledge',
  },
  'Žitija svetaca | Li Bardugo | es | book': {
    genre: 'fantasy',
    year: 2020,
    synopsis: {
      en: 'An illustrated collection of the lives of the saints of the Grishaverse, the world of Shadow and Bone. Each short tale tells the legend of a saint and the miracle or martyrdom that made them revered.',
    },
    synopsisSource: 'knowledge',
  },
}
