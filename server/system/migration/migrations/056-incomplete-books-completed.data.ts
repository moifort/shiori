/** Facts gathered on 2026-12-09 for the older records the data audit found
 *  incomplete, keyed by work: title, authors, edition language and format as
 *  the records hold them. Public bibliographic facts only — no reader, no
 *  record id. Editions (ISBN, pages, publisher, cover) come from Open Library;
 *  genres, subgenres, years and synopses from a reading of each work, the
 *  synopsis written in the language of the readers who hold it. Generated;
 *  read by migration 56 alone. */

export type BookFacts = {
  genre?: string
  subgenres?: string[]
  year?: number
  synopsis?: { fr?: string; en?: string }
  /** Where the synopsis comes from: publisher and review pages read on the web
   *  that day, or what is commonly known of the work. Written in our own words. */
  synopsisSource?: 'web' | 'knowledge'
  isbn13?: string
  pageCount?: number
  publisher?: string
  coverUrl?: string
}

/** The key a record is looked up by: what it holds, joined. */
export const factsKeyOf = (
  title: string,
  authors: readonly string[],
  language: string | undefined,
  format: string | undefined,
) => [title, authors.join(', '), language ?? '', format ?? ''].join(' | ')

export const BOOK_FACTS: Record<string, BookFacts> = {
  'Le Chuchoteur | Donato Carrisi | fr | book': {
    publisher: 'Librairie generale francʹaise',
  },
  'Le Chevalier | Pierre Pevel | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Cape et épée'],
    year: 2013,
  },
  "L'Ascension d'Horus | Dan Abnett | fr | audiobook": {
    subgenres: ['Space opera', 'Science-fiction militaire'],
    year: 2006,
  },
  'Mission Jean-Loup | Tatiana Werner, Maxime Donzel | fr | audiobook': {
    subgenres: ['Comédie', 'Space opera'],
  },
  'Le Vaisseau-monde Humilité | RR Haywood | fr | audiobook': {
    subgenres: ['Science-fiction post-apocalyptique', 'Huis clos'],
    year: 2021,
  },
  'Till Summer Do Us Part | Meghan Quinn | en | audiobook': {
    subgenres: ['Contemporary Romance', 'Workplace Romance'],
    year: 2023,
  },
  'Khalil | Fabien Bedouel | fr | bande-dessinee': {
    publisher: 'GLENAT',
  },
  'Arcana Academy | Elise Kova | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Magic Academy'],
    year: 2025,
    synopsis: {
      en: 'Clara, sentenced to life in prison for illegally inking tarot cards, a rare power reserved for the elite Arcana Academy, is offered a way out by Prince Kaelis. He needs her talent to create the mythical twenty-first card, the World, said to grant any wish, and hides her at the academy as a first-year student and his bride-to-be.',
    },
    synopsisSource: 'web',
  },
  'Vigilante 211 | Julien Centaure | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2019,
  },
  'Wrath of the Dragons | Olivia Rose Darling | en | book': {
    genre: 'romance',
    subgenres: ['Romantasy', 'Dragons', 'Enemies to Lovers'],
    year: 2025,
    synopsis: {
      en: 'Elowen has reclaimed her dragons and is preparing to marry Cayden, but the confrontation with her father, King Garrick of Imirath, still lies ahead. As alliances are forged for the coming war, new threats emerge that put everything they have won at risk.',
    },
    synopsisSource: 'web',
    isbn13: '9780593873922',
    publisher: 'Random House Publishing Group',
  },
  'The Right Move | Liz Tomforde | en | book': {
    genre: 'romance',
    subgenres: ['Sports Romance', 'Contemporary Romance'],
    year: 2023,
    synopsis: {
      en: 'Basketball star Ryan Shay has no time for distractions, until he finds himself sharing a house with Indy Ivers, a flight attendant who has just been dumped by her fiancé. To keep up appearances at a wedding, they agree to play a part, and pretending soon turns into something neither of them planned.',
    },
    synopsisSource: 'knowledge',
  },
  'Mermoz | Joseph Kessel | fr | book': {
    publisher: 'Schoenhofs Foreign Books',
  },
  'LA CHAMBRE DES CURIOSITÉs | Preston & Child | fr | book': {
    pageCount: 699,
  },
  'Indiana | George Sand | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Roman romantique', 'Classique'],
    year: 1832,
  },
  'Jean sans Lune | Alain Ayroles | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Kim Jiyoung, Born 1982 | Cho Nam-joo | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Feminist Fiction', 'Korean Literature'],
    year: 2016,
    synopsis: {
      en: 'Kim Jiyoung is an ordinary woman in her thirties who one day begins to speak in the voices of other women, living and dead. Her psychiatrist pieces together her life, from her childhood to her career and motherhood, revealing how everyday discrimination shaped every step of it in modern South Korea.',
    },
    synopsisSource: 'knowledge',
    pageCount: 176,
    publisher: 'Simon & Schuster, Limited',
  },
  'Creativity, Inc. | Ed Catmull, Amy Wallace | en | audiobook': {
    subgenres: ['Management', 'Creativity'],
    year: 2014,
  },
  "L'axe du loup | Sylvain Tesson | fr | audiobook": {
    subgenres: ['Récit de voyage', 'Aventure'],
    year: 2004,
  },
  'System Interference | SunriseCV | en | audiobook': {
    subgenres: ['LitRPG', 'Progression Fantasy'],
  },
  'Tau Zero | Poul Anderson | fr | audiobook': {
    subgenres: ['Hard science', 'Voyage spatial'],
    year: 1970,
  },
  'A Clockwork Orange | Anthony Burgess | en | book': {
    genre: 'science-fiction',
    subgenres: ['Dystopia', 'Classic'],
    year: 1962,
    synopsis: {
      en: "In a near-future Britain, teenage Alex leads his gang through nights of extreme violence, until he is caught and offered an experimental treatment that conditions him to be sickened by violence. The state's cure raises a troubling question: is a man who cannot choose evil still truly good?",
    },
    synopsisSource: 'knowledge',
  },
  'Le dragon de glace | Leigh Bardugo | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy jeunesse', 'Magie'],
    year: 2013,
  },
  'Le Nom du Vent - Seconde partie | Patrick Rothfuss | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2007,
  },
  "Sparte : Histoire politique et sociale jusqu'à la conquête romaine | Edmond Lévy | fr | book": {
    publisher: 'Seuil',
  },
  'Zoé | John Scalzi | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2008,
  },
  'New Blood | Ray Fawkes | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
    year: 2017,
    synopsis: {
      fr: "Dans l'univers d'Overwatch, de nouveaux héros émergent alors que le monde se relève des conflits passés. Ce recueil de récits courts explore les origines et les combats de plusieurs membres de l'organisation.",
    },
    synopsisSource: 'knowledge',
  },
  'La Genèse | Denis Bajram | fr | book': {
    publisher: 'SOLEIL',
  },
  'On est fait comme des rats ! | Bill Watterson | fr | bande-dessinee': {
    publisher: 'Hors Collection',
  },
  'Red Rising | Pierce Brown | fr | audiobook': {
    year: 2014,
  },
  "Lady Chatterley's Lover | D H Lawrence | en | book": {
    genre: 'literary-fiction',
    subgenres: ['Classic', 'Erotic Fiction'],
    year: 1928,
    synopsis: {
      en: 'Constance Chatterley is married to a wealthy aristocrat left paralysed by the war. Trapped in a cold marriage on his estate, she begins a passionate affair with the gamekeeper, Oliver Mellors, defying the class divisions and moral conventions of 1920s England.',
    },
    synopsisSource: 'knowledge',
  },
  'Le Silence des Nébuleuses | Amandine Peter | fr | audiobook': {
    subgenres: ['Space opera', 'Science-fiction féministe'],
  },
  'Steve Jobs | Walter Isaacson | fr | audiobook': {
    subgenres: ['Biographie', 'Technologie'],
    year: 2011,
  },
  'Caught Up | Liz Tomforde | en | book': {
    genre: 'romance',
    subgenres: ['Sports Romance', 'Single Dad'],
    year: 2023,
    synopsis: {
      en: 'Baseball player Kai Rhodes needs a nanny for his young son during the season, and the only person available is Miller Montgomery, a free-spirited pastry chef with no plans to stay. Living on the road together, the line between employer and something more quickly starts to blur.',
    },
    synopsisSource: 'knowledge',
  },
  'Or noir : La grande histoire du pétrole | Matthieu Auzanneau | fr | book': {
    publisher: 'La Découverte',
  },
  'Un océan de rouille | Christopher Robert Cargill | fr | audiobook': {
    subgenres: ['Post-apocalyptique', 'Robots'],
    year: 2019,
  },
  '1984 | George Orwell | fr | audiobook': {
    subgenres: ['Dystopie', 'Classique'],
    year: 1949,
  },
  'Gild | Raven Kennedy | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy', 'Retelling'],
    year: 2020,
    synopsis: {
      en: 'Auren, the golden favoured of King Midas, lives locked in a gilded cage in his castle of gold. When she is captured by the enemy army of the fearsome Commander Rot, she begins to see her devotion to Midas for what it is, and to discover the power hidden beneath her golden skin.',
    },
    synopsisSource: 'knowledge',
  },
  'Alien - La sortie des profondeurs - Série complète | Tim Lebbon, Dirk Maggs | fr | audiobook': {
    subgenres: ['Horreur spatiale', 'Fiction audio'],
    year: 2016,
  },
  'Les Misérables | Victor Hugo | fr | book': {
    subgenres: ['Roman social', 'Classique'],
    year: 1862,
    publisher: 'Gallimard',
  },
  'The Course of Love | Alain de Botton | en | book': {
    publisher: 'Simon & Schuster',
  },
  'Overwatch | Robert Brooks | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
    year: 2017,
    synopsis: {
      fr: "Nouvelles aventures des héros d'Overwatch, entre missions, rivalités et souvenirs de la guerre des omniaques. Chaque récit éclaire un personnage du jeu sous un jour nouveau.",
    },
    synopsisSource: 'knowledge',
    pageCount: 12,
  },
  'Le Secret du janissaire | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Silvercloak | L. K. Steven | en | audiobook': {
    subgenres: ['Dark Fantasy', 'Academy'],
  },
  'Savannah | SunriseCV | en | audiobook': {
    subgenres: ['LitRPG', 'Progression Fantasy'],
  },
  'A Court This Cruel and Lovely | Stacia Stark | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae'],
    year: 2023,
    synopsis: {
      en: 'Prisca has hidden her forbidden magic all her life in a kingdom where those born with power are taken by the king. When her secret is exposed, she flees into a world of rebels, fae and court intrigue, where trusting the wrong person could cost her life.',
    },
    synopsisSource: 'knowledge',
  },
  'Fondation foudroyée | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1982,
  },
  'Truly Madly Deeply | L.J. Shen | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Forbidden Love'],
    year: 2025,
    synopsis: {
      en: "Calla Litvin has always been off-limits to Ambrose Casablancas, her best friend's older brother, a disciplined and rude Michelin-starred chef. When their paths cross again, the old flame between them proves impossible to ignore.",
    },
    synopsisSource: 'web',
  },
  'Blood of Hercules | Jasmine Mas | fr | book': {
    publisher: 'Verso',
  },
  'Le Jugement | Caroline Peckham, Susanne Valenti, Literary Queens, Christelle Livoury | fr | book':
    {
      genre: 'fantasy',
      subgenres: ['Romantasy', 'Académie de magie', 'Bully Romance'],
      year: 2020,
      synopsis: {
        fr: "À la Zodiac Academy, les jumelles Vega continuent de se battre pour leur place face aux héritiers qui veulent les voir quitter l'école. Entre épreuves, trahisons et attirances interdites, elles approchent du secret qui entoure leur héritage et le trône de Solaria.",
      },
      synopsisSource: 'knowledge',
    },
  "Swann's Way | Marcel Proust | en | book": {
    genre: 'literary-fiction',
    subgenres: ['Modernism', 'Classic'],
    year: 1913,
    synopsis: {
      en: "The narrator recalls his childhood in Combray, awakened by the taste of a madeleine dipped in tea, then tells the story of Charles Swann's jealous love for Odette de Crécy. The first volume of In Search of Lost Time explores memory, desire and the passing of time.",
    },
    synopsisSource: 'knowledge',
  },
  'GONE WITH THE WIND | Margaret Mitchell | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Civil War', 'Classic'],
    year: 1936,
    synopsis: {
      en: "Headstrong Scarlett O'Hara sees her privileged life in Georgia swept away by the American Civil War and the years of Reconstruction. Determined to survive and to keep her family's land, she pursues the man she believes she loves while the one who truly matches her, Rhett Butler, waits in the wings.",
    },
    synopsisSource: 'knowledge',
  },
  'The Works of Edgar Allan Poe | Edgar Allan Poe | en | book': {
    genre: 'horror',
    subgenres: ['Gothic', 'Short Stories', 'Poetry'],
    year: 1850,
    synopsis: {
      en: "A collection of Edgar Allan Poe's tales and poems, from the macabre horrors of The Tell-Tale Heart and The Fall of the House of Usher to the detective stories of Auguste Dupin and poems such as The Raven.",
    },
    synopsisSource: 'knowledge',
    pageCount: 296,
    publisher: 'LibriVox',
  },
  'Dune - Livre premier et livre second | Frank Herbert | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1965,
  },
  'Legion | Robert Brooks | fr | comic': {
    genre: 'fantasy',
    subgenres: ['Jeu vidéo', 'Fantasy héroïque'],
    year: 2008,
  },
  'The Knight and the Moth | Rachel Gillig | en | audiobook': {
    subgenres: ['Romantasy', 'Gothic Fantasy'],
    year: 2025,
  },
  'Alors, tout tombe - Seconde partie | Juan Díaz Canales, Juanjo Guarnido | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'La Horde du Contrevent | Alain Damasio | fr | book': {
    publisher: 'GALLIMARD',
  },
  'A Fate Forged in Fire | Hazel McBride | en | book': {
    genre: 'romance',
    subgenres: ['Romantasy', 'Shifters'],
    year: 2025,
    synopsis: {
      en: "Aemyra, blessed with fire magic by the goddess Brigid, lives in hiding as a blacksmith while waiting for the king's death so she can claim his dragon and the throne that is hers by right. When chaos engulfs the court, she is forced into an uneasy alliance with the dragon-riding Prince Fiorean, the enemy she slowly begins to fall for.",
    },
    synopsisSource: 'web',
    isbn13: '9780593972946',
    publisher: 'Random House Publishing Group',
  },
  'Pachinko | Min Jin Lee | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Family Saga', 'Korean Diaspora'],
    year: 2017,
    synopsis: {
      en: 'In early twentieth-century Korea, young Sunja becomes pregnant by a married man and accepts the marriage proposal of a gentle minister who takes her to Japan. Over four generations, her family struggles to make a place for itself in a country that refuses to see them as anything but foreigners.',
    },
    synopsisSource: 'knowledge',
  },
  'Phantasma | Kaylie Smith | fr | book': {
    publisher: 'Addictasy',
  },
  'Lumière | Julien Centaure | fr | audiobook': {
    subgenres: ['Space opera', 'Science-fiction militaire'],
  },
  'So Late in the Day | Claire Keegan | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Novella', 'Irish Literature'],
    year: 2023,
    synopsis: {
      en: 'On a Friday in Dublin, Cathal works through an ordinary day at the office, but it should have been the day of his wedding. On the bus home, he looks back on the relationship that ended and begins to understand the part he played in its failure.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9780802160850',
    publisher: 'Grove/Atlantic, Incorporated',
  },
  'La reine solitaire | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2003,
  },
  'The Thorn Queen | Sasha Peyton Smith | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Historical Fantasy'],
    year: 2026,
    synopsis: {
      en: 'Four months after her wedding to the faerie king Bram, Ivy Benton is queen of both the human world and the Otherworld, while her friends Emmet and Lydia remain trapped among the fae, whose games are deadlier than ever. As carefully kept secrets come to light, Ivy must decide what she is willing to sacrifice.',
    },
    synopsisSource: 'web',
    isbn13: '9780008742744',
    publisher: 'Arotahi Agency',
  },
  'L’ogive du jugement dernier | Matt Dinniman | fr | audiobook': {
    year: 2021,
  },
  'Love on the Brain | Ali Hazelwood | en | audiobook': {
    subgenres: ['Romantic Comedy', 'STEM Romance'],
    year: 2022,
  },
  'Leviathan | Thomas Hobbes | en | book': {
    genre: 'essay',
    subgenres: ['Political Philosophy', 'Classic'],
    year: 1651,
    synopsis: {
      en: 'Thomas Hobbes argues that without a common power to keep them in awe, men live in a war of all against all, where life is solitary, poor, nasty, brutish and short. To escape it, they agree to give up some of their freedom to a sovereign whose authority alone guarantees peace.',
    },
    synopsisSource: 'knowledge',
  },
  "L'Adversaire | Pierre Pevel | fr | audiobook": {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2019,
  },
  "Iron Prince | Bryce O'Connor | fr | audiobook": {
    subgenres: ['Progression Fantasy', 'Academy'],
    year: 2021,
  },
  'A Fate so Dark and Delicate | Sophia St. Germain | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2023,
    synopsis: {
      en: 'The king is dead, but the kingdom of Havlands remains in turmoil, divided between rebels, shifters, Fae and humans who distrust one another. In the final book of the Compelling Fates Saga, those who survived must unite a fractured realm before a looming war takes everything, and decide whether answering the call of destiny is worth the shadows it brings.',
    },
    synopsisSource: 'web',
  },
  'Twisted Pawn | L.J. Shen | en | book': {
    genre: 'romance',
    subgenres: ['Dark Romance', 'Enemies to Lovers'],
    year: 2024,
  },
  'Binding 13 | Chloe Walsh | en | book': {
    genre: 'romance',
    subgenres: ['New Adult', 'Sports Romance'],
    year: 2018,
    synopsis: {
      en: 'At Tommen College in Cork, rugby star Johnny Kavanagh has no time for distractions, until he hits shy new student Shannon Lynch with a ball on her first day. As he grows closer to her, he begins to uncover the abuse she suffers at home.',
    },
    synopsisSource: 'knowledge',
  },
  'Bunny vs Monkey: Intergalactic Monkey Business! | Jamie Smart | en | audiobook': {
    genre: 'humor',
    subgenres: ["Children's", 'Comic Adventure'],
    year: 2023,
  },
  'Operation Bounce House | Matt Dinniman | en | audiobook': {
    subgenres: ['Novella', 'Satire'],
    year: 2023,
  },
  'Fondation | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1951,
  },
  "Carl's Doomsday Scenario | Matt Dinniman | en | audiobook": {
    subgenres: ['LitRPG', 'Dark Comedy'],
    year: 2021,
  },
  "GÉOPOLITIQUE DE L'ART CONTEMPORAIN | Nathalie OBADIA | en | book": {
    genre: 'art',
    subgenres: ['Art contemporain', 'Géopolitique'],
    year: 2022,
    synopsis: {
      en: 'A gallerist examines the contemporary art world as a field of power: the markets, institutions, collectors and states that shape which artists rise, and how art has become an instrument of influence between nations.',
    },
    synopsisSource: 'knowledge',
    pageCount: 190,
  },
  'For Whom the Belle Tolls | Jaysea Lynn | en | audiobook': {
    subgenres: ['Paranormal Romance', 'Romantic Comedy'],
    year: 2024,
  },
  'Bones | K. L. Speer | en | book': {
    genre: 'fantasy',
    subgenres: ['Post-Apocalyptic Fantasy', 'Dark Fantasy'],
    year: 2024,
    synopsis: {
      en: 'Found starving in the desert at ten years old, a young healer is claimed by a warlord who names her Bones and exploits her gift for twelve years. When she finally escapes, mercenaries sell her to the Vault, where she is forced to heal prisoners under torture, until a kind crew member breaks through her defences and makes her question what is worth fighting for.',
    },
    synopsisSource: 'web',
    isbn13: '9798989744022',
    publisher: 'K.L. Speer',
  },
  "L'Adieu aux Rois | Fabrice David, Éric Bourgier | fr | bande-dessinee": {
    publisher: 'Soleil',
  },
  'Projet Dernière chance | Andy Weir | fr | audiobook': {
    subgenres: ['Hard science', 'Premier contact'],
    year: 2021,
  },
  'Le mensonge suffit | Christopher Bouix | fr | audiobook': {
    subgenres: ['Thriller technologique', 'Intelligence artificielle'],
  },
  'The Rose Bargain | Sasha Peyton Smith | en | audiobook': {
    subgenres: ['Romantasy', 'Historical Fantasy'],
    year: 2024,
  },
  'Lovelight Farms | B.K. Borison | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Holiday Romance'],
    year: 2021,
    synopsis: {
      en: 'Stella Bloom runs a Christmas tree farm that is in trouble, and to save it she enters a contest that requires a partner. She asks her best friend Luka to pretend to be her boyfriend, and the fake relationship soon brings years of hidden feelings to the surface.',
    },
    synopsisSource: 'knowledge',
  },
  'Le Cercueil enchaîné | Mike Mignola | fr | comic': {
    publisher: 'DELCOURT',
  },
  'Le Portail des dieux infernaux | Matt Dinniman | fr | audiobook': {
    year: 2021,
  },
  'Star Wars - Maître-Tempête | Cavan Scott, Claire Nodot Kaufman - traductrice | fr | audiobook': {
    subgenres: ['Star Wars', 'Fiction audio'],
  },
  'Twisted Hate | Ana Huang | en | audiobook': {
    subgenres: ['Contemporary Romance', 'Enemies to Lovers'],
    year: 2022,
  },
  'Sun-Ken Rock | Boichi | fr | manga': {
    publisher: 'Bamboo éd.',
  },
  "Un palais d'épines et de roses | Sarah J. Maas | fr | book": {
    publisher: 'La Martinière Jeunesse',
  },
  'Le Cœur | Peter V. Brett, Claire Kreutzberger | fr | audiobook': {
    subgenres: ['Dark Fantasy', 'Démons'],
    year: 2017,
  },
  "La Mort de l'Oncle Joe | Tarek, Vincent Pompetti | fr | bande-dessinee": {
    publisher: 'EP éd.',
  },
  'Tschaï | Jack Vance | fr | audiobook': {
    subgenres: ['Planet opera', 'Aventure'],
    year: 1968,
  },
  "Chasseur d'épaves | Julien Centaure | fr | audiobook": {
    subgenres: ['Space opera', 'Science-fiction militaire'],
  },
  'Whistle in the Dark | Emma Healey | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Drama', 'Mental Health'],
    year: 2018,
    synopsis: {
      en: 'Fifteen-year-old Lana goes missing for four days during a holiday in the countryside and comes back unharmed but unwilling, or unable, to say what happened. Her mother Jen sets out to discover the truth, and to reach the daughter who seems to be slipping away from her.',
    },
    synopsisSource: 'knowledge',
  },
  'Keeping 13 | Chloe Walsh | fr | book': {
    publisher: 'Chatterley',
  },
  'Le meilleur des mondes | Aldous Huxley | fr | audiobook': {
    subgenres: ['Dystopie', 'Classique'],
    year: 1932,
  },
  'Traversée | Julien Centaure | fr | book': {
    publisher: 'Inanna éditions',
  },
  'The Inadequate Heir | Danielle L. Jensen | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2022,
    synopsis: {
      en: "Keris Veliant, the reluctant crown prince of Maridrina, and Zarrah Anaphora, heir to the Valcottan Empire, face each other across the border city of Nerastis, which their nations have fought over for generations. Drawn together despite the war and Zarrah's thirst for revenge on his family, they must decide whether to defy everything they were raised to be, while Keris's father schemes to seize the bridge of Ithicana.",
    },
    synopsisSource: 'web',
  },
  'Soldat Mandella | Marvano | fr | bande-dessinee': {
    publisher: 'n/a',
  },
  'A Little Life | Hanya Yanagihara | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Friendship', 'Trauma'],
    year: 2015,
    synopsis: {
      en: 'Four college friends move to New York to build their lives, and over the decades the story narrows on Jude, a brilliant lawyer haunted by an unspeakable childhood. Their friendship becomes the only thing that holds him up as the past refuses to let him go.',
    },
    synopsisSource: 'knowledge',
  },
  'Duskbound | Parker Lennox, Bree Grenwich | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2025,
  },
  'La secte maudite | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2006,
  },
  'Fahrenheit 451 | Ray Bradbury | fr | book': {
    subgenres: ['Dystopie', 'Classique'],
    year: 1953,
  },
  'The Will of the Many | James Islington | en | book': {
    genre: 'fantasy',
    subgenres: ['Epic Fantasy', 'Dark Academia'],
    year: 2023,
    synopsis: {
      en: 'In the Hierarchy, the powerful draw their strength from the Will ceded by those beneath them. Vis Telimus, a refugee hiding his true identity, is sent into the elite Catenan Academy to spy for a rebellion, and finds himself at the heart of a conspiracy that reaches the very top.',
    },
    synopsisSource: 'knowledge',
  },
  'Mongrel | Hanako Footman | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Psychological Fiction'],
    year: 2024,
    synopsis: {
      en: 'Three young women in Japan and England, whose stories slowly converge: Mei, a biracial girl in Surrey grieving her Japanese mother, who suppresses her heritage and her love for her best friend in order to fit in, and two women in Japan whose lives echo old folktales. A debut about mothers, daughters and sisters, identity and belonging.',
    },
    synopsisSource: 'web',
  },
  'Heretical Fishing: A Cozy Guide to Annoying the Cults, Outsmarting the Fish, and Alienating Oneself | Haylock Jobson | en | audiobook':
    {
      year: 2023,
    },
  'Golden Son | Pierce Brown | fr | audiobook': {
    year: 2015,
  },
  'Dernière Terre. La série complète | Clément Rivière, Gabriel Féraud, Pierre Lacombe | fr | audiobook':
    {
      subgenres: ['Science-fiction post-apocalyptique', 'Fiction audio'],
    },
  'The Night Prince | Lauren Palphreyman | en | book': {
    genre: 'romance',
    subgenres: ['Paranormal Romance', 'Werewolves'],
    year: 2024,
    synopsis: {
      en: 'Aurora is now part wolf and bound to Blake, one of the most feared wolves in the kingdom, so that she cannot harm him without losing her own life. Together with Callum, they form an uneasy alliance to bring down the Wolf King, while a struggle for the Wolf Throne threatens both the Kingdom of Wolves and the Kingdom of Men.',
    },
    synopsisSource: 'web',
    publisher: 'Unknown',
  },
  '22/11/63 | Stephen King | fr | audiobook': {
    subgenres: ['Voyage dans le temps', 'Thriller historique'],
    year: 2011,
  },
  'Le problème à trois corps | Liu Cixin | fr | audiobook': {
    subgenres: ['Hard science', 'Premier contact'],
    year: 2008,
  },
  'King of Wrath | Ana Huang | en | audiobook': {
    subgenres: ['Billionaire Romance', 'Marriage of Convenience'],
    year: 2023,
  },
  'Brimstone | Callie Hart | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2025,
  },
  'Le château solitaire dans le miroir | Mizuki Tsujimura, Jean De la Couronne | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantastique', 'Littérature japonaise'],
    year: 2017,
  },
  'The Party | Elizabeth Day | en | book': {
    genre: 'thriller',
    subgenres: ['Psychological Thriller', 'Friendship'],
    year: 2017,
    synopsis: {
      en: "Martin and Ben have been friends since school, though Ben has always had everything Martin lacks. At Ben's lavish fortieth birthday party, a terrible event takes place, and the police investigation slowly exposes the secrets and resentments behind their friendship.",
    },
    synopsisSource: 'knowledge',
  },
  'Gleam | Raven Kennedy | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2021,
    synopsis: {
      en: "Auren has broken free of King Midas's influence and now travels with Commander Rot and his army toward the Fifth Kingdom. As she learns to wield her power and faces the truth about her past, the kingdoms move toward a confrontation she will be at the centre of.",
    },
    synopsisSource: 'knowledge',
    isbn13: '9781737633822',
    publisher: 'Kennedy, Raven',
  },
  'Daggermouth | H. M. Wolfe | en | audiobook': {
    subgenres: ['Progression Fantasy', 'Academy'],
    year: 2026,
  },
  'Overwatch | Michael Chu | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
    year: 2019,
    synopsis: {
      fr: "Les héros d'Overwatch reprennent du service face aux menaces qui pèsent sur le monde. Ces récits courts explorent les liens et les dilemmes de l'équipe reformée.",
    },
    synopsisSource: 'knowledge',
  },
  'Tracer--London Calling | Mariko Tamaki | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
    year: 2020,
    synopsis: {
      fr: "À Londres, l'héroïne Tracer découvre qu'une affaire de discrimination envers les omniaques menace de dégénérer. Avec sa compagne Emily, elle enquête pour défendre la paix fragile entre humains et robots.",
    },
    synopsisSource: 'knowledge',
  },
  'Métro 2033 | Dmitry Glukhovsky | fr | audiobook': {
    subgenres: ['Post-apocalyptique', 'Dystopie'],
    year: 2005,
  },
  'Rendez-vous avec Rama | Arthur C. Clarke | fr | audiobook': {
    subgenres: ['Hard science', 'Premier contact'],
    year: 1973,
  },
  'Avec les fées | Sylvain Tesson | fr | audiobook': {
    subgenres: ['Récit de voyage', 'Nature'],
    year: 2024,
  },
  'Les Gouttes de Dieu | Tadashi Agi, Shū Okimoto | fr | manga': {
    publisher: 'Glénat',
  },
  'Paint It All Red | S.T. Abby | en | book': {
    genre: 'thriller',
    subgenres: ['Dark Romance', 'Psychological Thriller'],
    year: 2016,
    synopsis: {
      en: 'The final instalment of the Mindf*ck series brings Lana and Logan face to face with the last threats from their past, in a violent game of revenge, obsession and twisted love.',
    },
    synopsisSource: 'knowledge',
    publisher: 'Independently Published',
  },
  'Gold | Raven Kennedy | fr | book': {
    publisher: 'Hugo roman',
  },
  'Vision aveugle | Peter Watts | fr | book': {
    publisher: "Le Bélial'",
  },
  'Le Druide noir | Serge Lehman | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'A Crown This Cold and Heavy | Stacia Stark | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae'],
    year: 2024,
    synopsis: {
      en: 'Prisca and her allies face the final war against the king who has hunted those with power for centuries. To save her people and those she loves, she will have to pay a price heavier than any crown.',
    },
    synopsisSource: 'knowledge',
  },
  'Trials of Cydaria | SunriseCV | en | audiobook': {
    subgenres: ['LitRPG', 'Progression Fantasy'],
  },
  'La Loutre et le Fennec | Jean-Pierre Pécau | fr | bande-dessinee': {
    publisher: 'Deman Editions',
  },
  'A Promise So Bold and Broken | Sophia St. Germain | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
  },
  'Endymion | Dan Simmons | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1996,
  },
  'Red Mars | Kim Stanley Robinson | en | audiobook': {
    subgenres: ['Hard Science Fiction', 'Colonization'],
    year: 1992,
  },
  "L'Aube de Fondation | Isaac Asimov | fr | audiobook": {
    subgenres: ['Space opera', 'Classique'],
    year: 1993,
  },
  'Binding 13: Part One | Chloe Walsh | en | audiobook': {
    subgenres: ['New Adult', 'Sports Romance'],
    year: 2018,
  },
  "L'Archipel du danger | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee": {
    publisher: 'Delcourt',
  },
  'Enter Ghost | Isabella Hammad | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Theatre', 'Palestine'],
    year: 2023,
    synopsis: {
      en: 'British-Palestinian actress Sonia Nasir returns to Haifa to visit her sister and is drawn into a production of Hamlet staged in the West Bank. As rehearsals unfold under occupation, she confronts questions of identity, family and belonging she has long avoided.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9780802162380',
    publisher: 'Grove/Atlantic, Incorporated',
  },
  'La Forêt sombre | Liu Cixin | fr | book': {
    publisher: 'Actes Sud',
  },
  'Le Temps du désert | Denis Bajram | fr | bande-dessinee': {
    publisher: 'Casterman',
  },
  "La lame de l'Assassineuse | Sarah J. Maas | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2014,
    synopsis: {
      fr: "Avant de devenir la Championne du roi, Celaena Sardothien était la meilleure assassin de la Guilde d'Arobynn Hamel. Ces cinq novellas racontent ses missions, ses premières amours et les trahisons qui l'ont menée aux mines de sel d'Endovier.",
    },
    synopsisSource: 'knowledge',
  },
  'Queen of Shadows | Sarah J. Maas | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2015,
  },
  'Les robots | Isaac Asimov | fr | audiobook': {
    subgenres: ['Robots', 'Nouvelles', 'Classique'],
    year: 1950,
  },
  'Two Can Play | Ali Hazelwood | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Rivals to Lovers'],
    year: 2025,
    synopsis: {
      en: 'Mallory, a rising chess prodigy, needs money to support her family and finds herself unexpectedly matched against Nolan Sawyer, the reigning world champion. Their rivalry on the board soon turns into something far more complicated off it.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9781408737217',
    publisher: 'Little, Brown Book Group Limited',
  },
  'Fureur chez les saints | Philippe Tome | fr | bande-dessinee': {
    publisher: 'Dupuis',
  },
  "L'Ange du chaos | Michel Robert | fr | audiobook": {
    subgenres: ['Fantasy urbaine', 'Dark Fantasy'],
    year: 2003,
  },
  'Releasing 10 | Chloe Walsh | en | audiobook': {
    subgenres: ['New Adult', 'Sports Romance'],
    year: 2023,
  },
  'Pyramides | BLYND, Romain Benassaya | fr | book': {
    subgenres: ['Space opera', 'Archéologie'],
  },
  'Lord Hornblower | C. S. Forester | fr | book': {
    coverUrl: 'https://covers.openlibrary.org/b/id/13810729-L.jpg',
  },
  'Terra | Julien Centaure | fr | audiobook': {
    subgenres: ['Space opera', 'Science-fiction militaire'],
  },
  'Taipei Story | Rebecca F Kuang | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Taiwanese Diaspora'],
    year: 2026,
    synopsis: {
      en: 'Lily Chen, a Chinese-American student grieving her grandfather, spends a summer in Taipei on an intensive Mandarin programme, hoping to master the language of her family. Over ten weeks of first love, second language and final goodbyes, she discovers that the diaspora dream of homecoming may never come true.',
    },
    synopsisSource: 'web',
    isbn13: '9780063473744',
    publisher: 'William Morrow',
  },
  'Opération Marmara | Tarek, Stéphane Perger | fr | bande-dessinee': {
    publisher: 'EP éd.',
  },
  'Il était deux fois | Franck Thilliez | fr | book': {
    publisher: 'Pocket',
  },
  'Sidetracked | S.T. Abby | en | book': {
    genre: 'thriller',
    subgenres: ['Dark Romance', 'Psychological Thriller'],
    year: 2015,
    synopsis: {
      en: "Lana's double life grows harder to hide as a new serial killer, known as the Boogeyman, begins targeting women and taunting Logan's team. When Logan's notoriety puts him on the killer's radar, both he and Lana are drawn into a deadly game of cat and mouse.",
    },
    synopsisSource: 'web',
  },
  'Le Déluge | Denis Bajram | fr | bande-dessinee': {
    publisher: 'Soleil Productions',
  },
  'Riftborne | Bree Grenwich, Parker Lennox | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2024,
    synopsis: {
      en: 'Twenty years after the Isle of Sídhe destroyed the neighbouring island of Ríftdremar, Fia, one of the branded refugees called the Riftborne, works quietly in an apothecary in the capital. When her hidden power surfaces, a military commander forces her to train and join the very army that destroyed her homeland, in this enemies-to-lovers military romantasy.',
    },
    synopsisSource: 'web',
    isbn13: '9798991112819',
    publisher: 'ONYX Publishing',
  },
  'The Twisted Throne | Danielle L. Jensen | en | audiobook': {
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2025,
  },
  'Network Effect | Martha Wells | en | book': {
    publisher: 'Tor',
  },
  'The Jasad Heir | Sara Hashem | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2023,
    synopsis: {
      en: 'Essiya, the lost heir of the fallen kingdom of Jasad, has spent years hiding her forbidden magic as Sylvia, an ordinary girl in an Omal village. When her secret is discovered by Arin, the heir of the kingdom that destroyed hers, she is forced into a deadly tournament and an uneasy alliance with her enemy.',
    },
    synopsisSource: 'knowledge',
  },
  "Inch'Allah | Fabien Bedouel | fr | bande-dessinee": {
    publisher: '12 bis',
  },
  'Memoirs of a Geisha | Arthur Golden | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Japan', 'Coming of Age'],
    year: 1997,
    synopsis: {
      en: 'Sold by her impoverished family as a child, Chiyo is taken to a geisha house in Kyoto in the years before the Second World War. She grows up to become Sayuri, one of the most celebrated geisha of her time, while holding on to her hidden love for a man she met when she was a girl.',
    },
    synopsisSource: 'knowledge',
  },
  'Throne of the Fallen | Kerri Maniscalco | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2023,
  },
  'Broken Country | Clare Leslie Hall | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Love Triangle', 'Rural England'],
    year: 2025,
    synopsis: {
      en: "In 1950s rural England, farmer's wife Beth is shaken when Gabriel, the love of her youth, returns to the village with his young son. A tragic event brings her past and present into collision, and the secrets she has kept come to light.",
    },
    synopsisSource: 'knowledge',
  },
  'La Forêt sombre | Liu Cixin | fr | audiobook': {
    subgenres: ['Hard science', 'Premier contact'],
    year: 2008,
  },
  "L'Orage gronde | Cavan Scott | fr | audiobook": {
    subgenres: ['Star Wars', 'Space opera'],
    year: 2021,
  },
  'Primal Hunter. Une aventure de LitRPG | Zogarth | fr | audiobook': {
    year: 2022,
  },
  'Red City | Marie Lu | en | book': {
    genre: 'fantasy',
    subgenres: ['Urban Fantasy', 'Crime'],
    year: 2025,
    synopsis: {
      en: "In an alternate Los Angeles called Angel City, alchemy is controlled by two rival crime syndicates that trade in sand, a drug that makes its users more beautiful and charismatic. Childhood friends Sam and Ari end up on opposite sides of the syndicates' war, and their loyalties and their love are put to the test.",
    },
    synopsisSource: 'web',
  },
  'Fugitive Telemetry | Martha Wells | en | book': {
    isbn13: '9781980080633',
    publisher: 'Tor.com',
    coverUrl: 'https://covers.openlibrary.org/b/id/10104879-L.jpg',
  },
  'The Wretched Divine | Adalyn Grace | en | book': {
    genre: 'fantasy',
    subgenres: ['Gothic Fantasy', 'Romantasy'],
    year: 2026,
    synopsis: {
      en: 'In Rhovar, knights earn the right to bond with four-winged angels by slaying demons in an ancient war. Aurelie Chantelune, a knight determined to end that war at any cost, finds herself soulbound both to an angel and to a demon lord who hides a far darker identity.',
    },
    synopsisSource: 'web',
    isbn13: '9781399630030',
    publisher: 'Unknown',
  },
  'Big Swiss | Jen Beagin | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Dark Comedy', 'Queer Fiction'],
    year: 2023,
    synopsis: {
      en: 'Greta transcribes therapy sessions for a coach in Hudson, New York, and becomes fascinated by one client, a woman she nicknames Big Swiss. When she meets her by chance at the dog park, Greta begins an affair with her without revealing that she already knows her most intimate secrets.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9781982153090',
    pageCount: 1,
    publisher: 'Scribner',
  },
  'Sin Bin | Chelsea Curto | en | book': {
    genre: 'romance',
    subgenres: ['Sports Romance', 'Hockey Romance'],
    year: 2025,
    isbn13: '9781958983218',
    publisher: 'Pan MacMillian',
  },
  'Rebecca | Daphne Du Maurier | en | book': {
    genre: 'thriller',
    subgenres: ['Gothic', 'Classic', 'Psychological Suspense'],
    year: 1938,
    synopsis: {
      en: 'A shy young woman marries the wealthy widower Maxim de Winter after a whirlwind romance and follows him to Manderley, his estate in Cornwall. There she finds herself haunted by the memory of his first wife, Rebecca, whose presence still fills the house and the devoted housekeeper, Mrs Danvers.',
    },
    synopsisSource: 'knowledge',
  },
  'Dernier meurtre au bout du monde | Stuart Turton | fr | audiobook': {
    subgenres: ['Huis clos', 'Énigme'],
    year: 2024,
  },
  'Terms and Conditions | Lauren Asher | en | book': {
    genre: 'romance',
    subgenres: ['Billionaire Romance', 'Marriage of Convenience'],
    year: 2022,
    synopsis: {
      en: "To inherit his family's company, Declan Kane must marry and produce an heir. He proposes a marriage of convenience to his assistant, Iris, who agrees for her own reasons, and their arrangement soon becomes far more than a contract.",
    },
    synopsisSource: 'knowledge',
  },
  'Across the Nightingale Floor | Lian Hearn | en | book': {
    publisher: 'Riverhead Books',
  },
  'Les Grandes Profondeurs | Serge Lehman | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Cailloux dans le ciel | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1950,
  },
  'House of Earth and Blood | Sarah J. Maas | en | book': {
    genre: 'fantasy',
    subgenres: ['Urban Fantasy', 'Romantasy'],
    year: 2020,
    synopsis: {
      en: 'Half-Fae, half-human Bryce Quinlan lives a carefree life in Crescent City until her best friend and his pack are brutally murdered. Two years later, when the killings begin again, she is forced to work with the fallen angel Hunt Athalar to find the murderer, uncovering a conspiracy that threatens the whole city.',
    },
    synopsisSource: 'knowledge',
  },
  'Pyramides | Romain Benassaya | fr | audiobook': {
    subgenres: ['Space opera', 'Archéologie'],
    year: 2020,
  },
  "Pourquoi Hitler n'a pas eu la bombe atomique | Nicolas Chevassus-au-Louis | fr | book": {
    publisher: 'Economica',
  },
  'The Last Page | Katie Holt | en | audiobook': {
    subgenres: ['Romantic Comedy', 'Small Town Romance'],
  },
  'Gagner la guerre | Jean-Philippe Jaworski | fr | audiobook': {
    subgenres: ['Fantasy', 'Roman picaresque', 'Intrigues politiques'],
    year: 2009,
  },
  'Dungeon Crawler Carl | Matt Dinniman | fr | audiobook': {
    year: 2020,
  },
  'Circé | Madeline Miller | fr | book': {
    genre: 'fantasy',
    subgenres: ['Mythologie grecque', 'Réécriture'],
    year: 2018,
  },
  'Ma vie est une arme | Matt Fraction, David Aja, Javier Pulido | fr | comic': {
    publisher: 'Panini',
  },
  'La nef du crépuscule | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 1998,
  },
  "La tombée de l'aurore | Élie Barbati | fr | audiobook": {
    subgenres: ['Space opera', 'Post-apocalyptique'],
  },
  'Un bon jour pour mourir | Jim Harrison | fr | book': {
    publisher: 'Editions 10/18',
  },
  'Glow | Raven Kennedy | fr | book': {
    publisher: 'Hugo Roman',
  },
  'Opération Bounce House | Matt Dinniman | fr | audiobook': {
    subgenres: ['Novella', 'Satire'],
    year: 2023,
  },
  'La Lance du désert | Peter V. Brett | fr | audiobook': {
    subgenres: ['Dark Fantasy', 'Démons'],
    year: 2010,
  },
  'Bunny vs Monkey: Multiverse Mix-up! | Jamie Smart | en | audiobook': {
    subgenres: ["Children's", 'Comic Adventure'],
    year: 2024,
  },
  'Sorrow and Starlight | Caroline Peckham, Susanne Valenti | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Academy', 'Bully Romance'],
    year: 2023,
    synopsis: {
      fr: "Huitième tome de la saga Zodiac Academy : alors que la guerre contre Lionel Acrux fait rage, les jumelles Vega et leurs alliés tentent de rassembler leurs forces. Les pertes s'accumulent et les liens se brisent, tandis que la prophétie qui entoure les deux sœurs approche de son accomplissement.",
    },
    synopsisSource: 'knowledge',
  },
  'Terres sauvages | Julien Centaure | fr | audiobook': {
    subgenres: ['Space opera', 'Survie'],
    year: 2020,
  },
  'One Hundred Years of Solitude | Gabriel García Márquez | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Magical Realism', 'Family Saga', 'Classic'],
    year: 1967,
    synopsis: {
      en: 'In the isolated town of Macondo, founded by José Arcadio Buendía, seven generations of the Buendía family live through love, war, madness and prosperity. Gabriel García Márquez weaves their story into a mythical history of Latin America where the magical and the everyday coexist.',
    },
    synopsisSource: 'knowledge',
    publisher: 'Blackstone Audio, Inc.',
  },
  "Le Mystère de l'île étrange | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee": {
    publisher: 'Delcourt',
  },
  'Light Bringer | Pierce Brown | en | book': {
    genre: 'science-fiction',
    subgenres: ['Space Opera', 'Military Science Fiction'],
    year: 2023,
    synopsis: {
      en: "Darrow, the Reaper, continues his war against the Ash Lord's forces as the Republic he helped build teeters on the brink. Across Mars, Mercury and the outer worlds, old allies and new enemies collide in a battle that will decide the fate of the Society.",
    },
    synopsisSource: 'knowledge',
  },
  'Not Safe For Work | Nisha J. Tuli | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Office Romance'],
    year: 2025,
    synopsis: {
      en: "Engineer Trishara Malik once dreamed of being the first woman to lead in her field, but now she is on the edge of burnout. When she is chosen for her company's leadership retreat in Hawaii, she finds herself competing against the colleague she can least stand, and their rivalry turns into something else.",
    },
    synopsisSource: 'web',
  },
  'Bunny vs Monkey: Bunny Bonanza! | Jamie Smart | en | audiobook': {
    genre: 'humor',
    subgenres: ["Children's", 'Comic Adventure'],
    year: 2023,
  },
  'The Fine Print | Lauren Asher | en | book': {
    genre: 'romance',
    subgenres: ['Billionaire Romance', 'Enemies to Lovers'],
    year: 2021,
    synopsis: {
      en: "Rowan Kane must turn around his family's theme park to claim his inheritance, and finds an unlikely ally in Zahra, an employee who criticised his project anonymously. As they work together on the park, their sparring turns into a romance he never planned for.",
    },
    synopsisSource: 'knowledge',
  },
  'Immortels. Une aventure de LitRPG | SunriseCV | fr | audiobook': {
    year: 2021,
  },
  'Mapuche | Caryl Férey | fr | book': {
    publisher: 'Gallimard',
  },
  'August Blue | Deborah Levy | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Literary Fiction', 'Identity'],
    year: 2023,
    synopsis: {
      en: 'Elsa M. Anderson, a celebrated concert pianist, walks off stage in the middle of a performance in Vienna. Travelling across Europe, she becomes fascinated by a woman who seems to be her double, and begins to confront questions about her past and her mother.',
    },
    synopsisSource: 'knowledge',
  },
  'Torith | SunriseCV | fr | audiobook': {
    year: 2021,
  },
  'Au nom du diable | Mike Mignola | fr | comic': {
    publisher: 'Delcourt',
  },
  'Capitaine Hornblower | C. S. Forester | fr | book': {
    publisher: 'Omnibus',
  },
  'Le pari de Kartoss | Vasily Mahanenko | fr | audiobook': {
    year: 2013,
  },
  'Daddy Issues | Kate Goldbeck | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Age Gap'],
    year: 2025,
    synopsis: {
      en: "Sam Pulaski, twenty-six and armed with a master's in art history, is stuck sleeping in her mother's home office in Columbus, Ohio, and waiting tables at a tiki bar. At the building's pool she meets Nick, a devoted single father, and his nine-year-old daughter, and soon finds herself falling for a man whose life could not be more different from hers.",
    },
    synopsisSource: 'web',
  },
  'Preacher | Garth Ennis | fr | comic': {
    publisher: 'URBAN COMICS',
  },
  'Loki | Louie Stowell | en | audiobook': {
    genre: 'humor',
    subgenres: ["Children's", 'Norse Mythology'],
    year: 2022,
  },
  "The Dungeon Anarchist's Cookbook | Matt Dinniman | en | audiobook": {
    year: 2021,
  },
  'Platform Decay | Martha Wells | en | book': {
    publisher: 'Tor Books',
  },
  'Le Roi | Pierre Pevel | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2017,
  },
  'Un palais de cendres et de ruines | Sarah J. Maas | fr | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae'],
    year: 2017,
    synopsis: {
      fr: "Feyre est revenue à la Cour du Printemps pour espionner Tamlin et les projets du roi d'Hybern qui menace de détruire Prythian. Alors que la guerre approche, elle doit rassembler les grands seigneurs des cours féeriques et décider qui mérite sa confiance.",
    },
    synopsisSource: 'knowledge',
  },
  'Serments et deuils | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2009,
  },
  'Vladimir | Julia May Jonas | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Campus Novel', 'Dark Comedy'],
    year: 2022,
    synopsis: {
      en: 'A literature professor in her late fifties faces turmoil when her husband, a fellow professor, is accused by former students of past relationships with them. Amid the scandal, she becomes obsessed with Vladimir, a young and married novelist newly hired at the college.',
    },
    synopsisSource: 'knowledge',
  },
  'Reckless | Lauren Roberts | fr | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dystopie'],
    year: 2024,
  },
  'Dark Age | Pierce Brown | en | book': {
    genre: 'science-fiction',
    subgenres: ['Space Opera', 'Military Science Fiction'],
    year: 2019,
    synopsis: {
      en: "Darrow's war on Mercury goes disastrously wrong, while on Luna the Republic is torn apart by politics and betrayal. As enemies gather and children are taken, the survivors face their darkest hour in the fifth book of the Red Rising saga.",
    },
    synopsisSource: 'knowledge',
  },
  'Terre et Fondation | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1986,
  },
  "L'Origine du mal | Jean-Pierre Pécau, Damour | fr | bande-dessinee": {
    publisher: 'Delcourt',
  },
  'Axiomatique | Greg Egan | fr | audiobook': {
    subgenres: ['Hard science', 'Nouvelles'],
    year: 1995,
  },
  'Terre et Fondation | Isaac Asimov | fr | book': {
    publisher: 'Denoël',
  },
  'Neuromancien | William Gibson | fr | audiobook': {
    subgenres: ['Cyberpunk', 'Classique'],
    year: 1984,
  },
  'Histoire du terrorisme | Gérard Chaliand, Arnaud Blin | fr | book': {
    publisher: 'Fayard',
  },
  'Katabasis | R.F. Kuang | en | book': {
    genre: 'fantasy',
    subgenres: ['Dark Academia', 'Mythology'],
    year: 2025,
    synopsis: {
      en: "Cambridge graduate students Alice Law and Peter Murdoch descend into Hell to rescue the soul of their professor, who died in an accident. Rivals in his department, they must cross the underworld's courts and trials, where the price of returning may be more than they can afford.",
    },
    synopsisSource: 'knowledge',
  },
  'Hypérion | Dan Simmons | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1989,
  },
  'Le Photographe | Emmanuel Guibert | fr | bande-dessinee': {
    publisher: 'Dupuis',
  },
  'Restless Stars | Caroline Peckham, Susanne Valenti | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Academy', 'Bully Romance'],
    year: 2023,
    synopsis: {
      fr: "Dernier tome de la saga Zodiac Academy : les jumelles Vega affrontent la bataille finale pour le trône de Solaria. Tout ce qu'elles ont construit et tous ceux qu'elles aiment sont en jeu dans la confrontation avec Lionel Acrux.",
    },
    synopsisSource: 'knowledge',
  },
  'Legion | Matt Burns | fr | comic': {
    genre: 'fantasy',
    subgenres: ['Jeu vidéo', 'Fantasy héroïque'],
  },
  'Iron Flame | Rebecca Yarros | fr | book': {
    publisher: 'Hugo roman',
  },
  'Caïn et Abel | Denis Bajram | fr | bande-dessinee': {
    publisher: 'Soleil Productions',
  },
  'How We Disappeared | Jing-Jing Lee | en | book': {
    genre: 'historical-fiction',
    subgenres: ['World War II', 'Singapore'],
    year: 2019,
    synopsis: {
      en: 'In 1942, during the Japanese occupation of Singapore, sixteen-year-old Wang Di is taken from her village and forced into sexual slavery. Decades later, a boy named Kevin uncovers a family secret that links him to her, as she finally begins to speak about what happened.',
    },
    synopsisSource: 'knowledge',
  },
  'Sweet Tooth | Jeff Lemire | fr | comic': {
    publisher: 'URBAN COMICS',
  },
  'Le dragon des glaces | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2008,
  },
  'Just for the Cameras | Meghan Quinn | en | book': {
    genre: 'romance',
    subgenres: ['Sports Romance', 'Fake Dating'],
    year: 2026,
    synopsis: {
      en: 'Defensive end Graydon St. John is sentenced to two months of volunteering at the city zoo, where he is assigned to the one exhibit he cannot stand: the flamingo lagoon. Its keeper, Maple, will do almost anything to save it from closing, and a fake relationship for the cameras soon becomes far more real than either of them expected.',
    },
    synopsisSource: 'web',
    publisher: 'Center Point',
  },
  "La Légende des Firemane - L'intégrale | Raymond E. Feist | fr | audiobook": {
    subgenres: ['Fantasy épique'],
  },
  'Totally Chaotic History: Ancient Egypt | Greg Jenner, Campbell Price | en | audiobook': {
    genre: 'history',
    subgenres: ["Children's", 'Ancient Egypt'],
    year: 2023,
  },
  'Binding 13: Part Two | Chloe Walsh | en | audiobook': {
    subgenres: ['New Adult', 'Sports Romance'],
    year: 2018,
  },
  'Le Débat des dames | Jean-Philippe Jaworski | fr | book': {
    publisher: 'Les Moutons électriques',
  },
  'Homo deus | Yuval Noah Harari | fr | audiobook': {
    subgenres: ['Futurologie', 'Histoire'],
    year: 2015,
  },
  'Le Crépuscule des prophéties | Terry Goodkind | fr | audiobook': {
    subgenres: ['Fantasy épique'],
    year: 2013,
  },
  'When the Moon Hatched | Sarah A. Parker | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dragons'],
    year: 2024,
    synopsis: {
      en: 'Raeve, a deadly assassin hiding her true identity, is taken by Kaan, a dragon-riding king determined to bond with her. In a world where the moon is hatching and ancient powers stir, she must decide whether to trust the man who could free her or destroy her.',
    },
    synopsisSource: 'knowledge',
  },
  'Le Système de la tortue | Pierre Raufast | fr | audiobook': {
    subgenres: ['Science-fiction', 'Humour'],
  },
  "L'apprenti assassin | Robin Hobb | fr | audiobook": {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 1995,
  },
  'A Fate Inked in Blood | Danielle L. Jensen | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Norse Mythology'],
    year: 2023,
    synopsis: {
      en: "Freya, a farmer's wife, reveals that she is a shield maiden blessed by the gods when she saves her husband's life with forbidden magic. Claimed by the ambitious jarl Snorri and protected by his son Bjorn, she becomes the key to a prophecy that could unite the kingdom or tear it apart.",
    },
    synopsisSource: 'knowledge',
  },
  'Ravage | René Barjavel | fr | audiobook': {
    subgenres: ['Post-apocalyptique', 'Classique'],
    year: 1943,
  },
  'Savannah. Une aventure de LitRPG | SunriseCV | fr | audiobook': {
    year: 2021,
  },
  'Des fleurs pour Algernon | Daniel Keyes | fr | audiobook': {
    subgenres: ['Classique', 'Psychologique'],
    year: 1966,
  },
  'Silo Origines | Hugh Howey | fr | book': {
    publisher: 'Actes Sud',
  },
  'Dune |  | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Space opera', 'Classique'],
    year: 1965,
    synopsis: {
      fr: "Sur la planète désertique Arrakis, seule source de l'Épice, la plus précieuse substance de l'univers, le jeune Paul Atréides voit sa famille trahie et décimée. Réfugié parmi les Fremen, le peuple du désert, il devient l'objet d'une prophétie qui pourrait bouleverser l'Empire.",
    },
    synopsisSource: 'knowledge',
  },
  'Intelligence Criminelle | Thomas R. Weaver | fr | audiobook': {
    subgenres: ['Thriller judiciaire'],
  },
  "L'assassin du roi | Robin Hobb | fr | audiobook": {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 1996,
  },
  'The Stopover | T L Swan | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Billionaire Romance'],
    year: 2019,
    synopsis: {
      en: 'Emerson Murphy misses her flight and ends up spending an unforgettable night with a stranger, Jameson Miles, before going home. Six weeks later she starts a new job and discovers that the man from the stopover is her new boss.',
    },
    synopsisSource: 'knowledge',
  },
  "Naissance et destin de l'univers | Paul Parsons | fr | audiobook": {
    subgenres: ['Astrophysique', 'Vulgarisation'],
  },
  'Les trois mousquetaires | Alexandre Dumas | fr | book': {
    genre: 'adventure',
    subgenres: ['Cape et épée', 'Roman historique', 'Classique'],
    year: 1844,
    synopsis: {
      fr: "Le jeune Gascon d'Artagnan monte à Paris pour entrer chez les mousquetaires du roi et se lie d'amitié avec Athos, Porthos et Aramis. Ensemble, ils déjouent les intrigues du cardinal de Richelieu et de la redoutable Milady pour sauver l'honneur de la reine Anne d'Autriche.",
    },
    synopsisSource: 'knowledge',
  },
  'This Kingdom Will Not Kill Me | Ilona Andrews | en | book': {
    genre: 'fantasy',
    subgenres: ['Portal Fantasy', 'Epic Fantasy'],
    year: 2026,
    synopsis: {
      en: "Maggie wakes up inside the brutal feudal kingdom of the fantasy books she knows by heart, and uses her knowledge of the plot to survive. But she discovers she cannot die, that the story fights back against every change she makes, and that the books' ending is a cataclysmic war she is now determined to prevent.",
    },
    synopsisSource: 'web',
  },
  'We Are Legion (We Are Bob) | Dennis E. Taylor | en | audiobook': {
    subgenres: ['Space Opera', 'Humor'],
    year: 2016,
  },
  'La Mascarade du boucher | Matt Dinniman | fr | audiobook': {
    year: 2022,
  },
  'Not in My Book | Katie Holt | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Rivals to Lovers'],
    year: 2024,
    synopsis: {
      en: 'Rosie, a romance novelist, and Aiden, a serious literary author, are forced to write a book together in New York. As they argue over every chapter of their manuscript, the tension between them spills from the page into their own lives.',
    },
    synopsisSource: 'web',
    isbn13: '9781639109753',
    publisher: 'Crooked Lane Books',
  },
  'Le Manuscrit inachevé | Franck Thilliez | fr | audiobook': {
    subgenres: ['Thriller psychologique', 'Mise en abyme'],
    year: 2018,
  },
  'Children of Strife | Adrian Tchaikovsky | fr | book': {
    isbn13: '9781035057818',
    pageCount: 679,
    publisher: 'Tor',
    coverUrl: 'https://covers.openlibrary.org/b/id/15164053-L.jpg',
  },
  'The Eye of the Bedlam Bride | Matt Dinniman | en | audiobook': {
    year: 2023,
  },
  'Goldfinch | Raven Kennedy | fr | book': {
    publisher: 'Hugo roman',
  },
  'Torith | SunriseCV | fr | book': {
    publisher: 'Lorestone',
  },
  'Esperanza 64 | Julien Centaure | fr | audiobook': {
    subgenres: ['Space opera', 'Science-fiction militaire'],
    year: 2017,
  },
  'Le Coup de Prague | Tarek, Vincent Pompetti | fr | bande-dessinee': {
    publisher: 'EP éd.',
  },
  'Okay Days | Jenny Mustard | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Contemporary Fiction', 'Love Story'],
    year: 2023,
    synopsis: {
      en: 'Sam, twenty-eight and Swedish, is spending the summer in London working for a marketing agency when she meets Lucas, a sales assistant. Told from both their points of view, the novel follows their relationship and asks when okay is good enough, and what we are willing to lose in search of a better life.',
    },
    synopsisSource: 'web',
    isbn13: '9781399713504',
    publisher: 'Hodder & Stoughton',
  },
  'Sunburn | Chloe Michelle Howarth | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Queer Fiction'],
    year: 2023,
    synopsis: {
      en: 'In a small Irish town in the 1990s, teenage Lucy Gallagher spends a long summer falling in love with her best friend Charlotte. Unable to say what she feels in a community that would never accept it, she struggles between who she is expected to be and who she is.',
    },
    synopsisSource: 'knowledge',
  },
  'The Cheat Sheet | Sarah Adams | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Friends to Lovers'],
    year: 2021,
    synopsis: {
      en: "Bree and Nathan have been best friends for years, though both secretly love each other. When a viral interview reveals Bree's feelings to the world, the famous football player and the dance teacher are forced to face what they have both been hiding.",
    },
    synopsisSource: 'knowledge',
  },
  'Supporters | Pierre Niboyet, Audrey Poiret | fr | audiobook': {
    genre: 'humor',
  },
  'Harry Potter et les Reliques de la Mort | J. K. Rowling | fr | book': {
    publisher: 'Gallimard jeunesse',
  },
  'Prélude à Fondation | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1988,
  },
  'Convergence | Zoraida Cordova | fr | audiobook': {
    subgenres: ['Star Wars', 'Space opera'],
    year: 2022,
  },
  "L'Empire caché | Kevin J. Anderson | fr | audiobook": {
    subgenres: ['Space opera'],
    year: 2002,
  },
  'Lonely Castle in the Mirror | Mizuki Tsujimura | en | book': {
    genre: 'fantasy',
    subgenres: ['Magical Realism', 'Japanese Literature'],
    year: 2017,
    synopsis: {
      en: 'Kokoro, a schoolgirl who has stopped going to school after being bullied, sees her bedroom mirror begin to glow. Stepping through it, she finds herself in a fairy-tale castle with six other teenagers who must find a hidden key before the end of the school year.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9781473578470',
    publisher: 'Transworld Publishers Limited',
  },
  'Not Another Love Song | Julie Soto | en | book': {
    genre: 'romance',
    subgenres: ['Enemies to Lovers', 'Music'],
    year: 2024,
    synopsis: {
      en: 'Violinist Gwen Jackson and cellist Xander Thorne, a rock star of the classical world, compete for centre stage in the same orchestra while fighting their attraction to each other. When they finally give in, their chemistry makes them box-office dynamite, until a publicity stunt threatens everything.',
    },
    synopsisSource: 'web',
    isbn13: '9781538740910',
    publisher: 'Grand Central Publishing',
  },
  'Interférence Système | SunriseCV | fr | audiobook': {
    year: 2022,
  },
  'Des Gaulois aux Carolingiens | Bruno Dumézil | fr | audiobook': {
    subgenres: ['Haut Moyen Âge', 'Histoire de France'],
    year: 2022,
  },
  'The Wolf and the Crown of Blood | Elizabeth May | en | audiobook': {
    subgenres: ['Dark Fantasy', 'Romantasy'],
    year: 2024,
  },
  'Bonds of Hercules | Jasmine Mas | fr | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy', 'Mythologie grecque'],
    year: 2025,
    synopsis: {
      fr: "Alexis, fille perdue d'Hadès et de Perséphone, quitte son refuge en Crète pour rejoindre l'Assemblée de la Mort en Sibérie, et se retrouve aussitôt face aux deux puissants époux qu'elle avait fuis. Dans une Sparte futuriste et dystopique, elle doit survivre à un lien de mariage forcé et aux machinations de Zeus, jusqu'à un tournoi de gladiateurs conçu pour anéantir les siens.",
    },
    synopsisSource: 'web',
    pageCount: 400,
  },
  "La Patrouille de l'aube | Don Winslow | fr | book": {
    genre: 'thriller',
    subgenres: ['Polar', 'Surf'],
    year: 2008,
  },
  'Septembre 59 | Xavier Dorison, Julien Telo | fr | bande-dessinee': {
    publisher: 'Casterman',
  },
  'La quête des condamnés | Vasily Mahanenko | fr | audiobook': {
    year: 2012,
  },
  'Fondation et Empire | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1952,
  },
  'La Guerre de Caliban | James S. A. Corey | fr | book': {
    publisher: 'Actes Sud',
  },
  'Drekkars | Fabrice David, Éric Bourgier | fr | bande-dessinee': {
    publisher: 'Soleil',
  },
  'Au-delà des ombres | Brent Weeks | fr | audiobook': {
    subgenres: ['Dark Fantasy', 'Assassins'],
    year: 2008,
  },
  'Crown Me Yours | Liv Zander | en | audiobook': {
    subgenres: ['Dark Romance', 'Fantasy Romance'],
    year: 2026,
  },
  'Harry Potter et le Prince de sang-mêlé | J. K. Rowling | fr | book': {
    publisher: 'Gallimard',
  },
  'Tracer--London Calling | Mariko Tamaki | en | comic': {
    genre: 'science-fiction',
    subgenres: ['Superheroes', 'Video Games'],
    year: 2020,
    synopsis: {
      fr: "À Londres, l'héroïne Tracer découvre qu'une affaire de discrimination envers les omniaques menace de dégénérer. Avec sa compagne Emily, elle enquête pour défendre la paix fragile entre humains et robots.",
    },
    synopsisSource: 'knowledge',
  },
  'A Kingdom This Cursed and Empty | Stacia Stark | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae'],
    year: 2023,
    synopsis: {
      en: 'Prisca has discovered she is the heir to a lost hybrid kingdom and has fled to a deceitful fae court. Heartbroken by the truth about Lorian, she sets her feelings aside to work with the fae, gather allies and search for an hourglass the gods once gave the hybrids, as war draws near.',
    },
    synopsisSource: 'web',
  },
  'The Wedding People | Alison Espach | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Contemporary Fiction', 'Wedding'],
    year: 2024,
    synopsis: {
      en: "Phoebe Stone arrives at a grand hotel in Newport, Rhode Island, intending to end her life, only to find the place booked for an extravagant week-long wedding. Drawn into the bride's preparations, she finds herself among strangers who slowly give her reasons to keep going.",
    },
    synopsisSource: 'knowledge',
  },
  'The Innovators | Walter Isaacson, Walter Isaacson - introduction | en | audiobook': {
    subgenres: ['History of Technology', 'Biography'],
    year: 2014,
  },
  'Les ignorants | Étienne Davodeau | fr | bande-dessinee': {
    publisher: 'Futuropolis',
  },
  'Avalon Tower | C.N. Crawford, Alex Rivers | en | audiobook': {
    subgenres: ['Romantasy', 'Spy Fiction'],
    year: 2024,
  },
  'Half City | Kate Golden | en | audiobook': {
    subgenres: ['Romantasy', 'Academy'],
    year: 2024,
  },
  'Ils étaient dix | Agatha Christie | fr | audiobook': {
    subgenres: ['Roman à énigme', 'Huis clos', 'Classique'],
    year: 1939,
  },
  'La Genèse | Denis Bajram | fr | bande-dessinee': {
    publisher: 'SOLEIL',
  },
  'The Tattooist of Auschwitz | Heather Morris | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Holocaust', 'World War II'],
    year: 2018,
    synopsis: {
      en: "In 1942, Slovakian Jew Lale Sokolov is deported to Auschwitz-Birkenau and made the camp's tattooist, inking numbers on the arms of fellow prisoners. There he meets Gita, a young woman he tattoos and falls in love with, and vows that they will both survive.",
    },
    synopsisSource: 'knowledge',
  },
  "Say You'll Remember Me | Abby Jimenez | en | book": {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Second Chance'],
    year: 2025,
    synopsis: {
      en: 'Samantha brings a sick kitten to veterinarian Xavier, who tells her it cannot be saved, and their prickly first meeting turns into an attraction neither expected. But Xavier is healing from an abusive childhood and Samantha is caring for her mother with dementia across the country, and keeping a long-distance love alive proves hard.',
    },
    synopsisSource: 'web',
  },
  'Boy Parts | Eliza Clark | en | audiobook': {
    subgenres: ['Dark Comedy', 'Literary Horror'],
    year: 2020,
  },
  "L'unité, 1942-1944 | Charles de Gaulle | fr | book": {
    publisher: 'Pocket',
  },
  'Souls in Ruin | Jacqueline White | en | audiobook': {
    subgenres: ['Dark Romance', 'Paranormal Romance'],
  },
  'La Peur du Sage | Patrick Rothfuss | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2011,
  },
  'Just For The Summer | Abby Jimenez | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Contemporary Romance'],
    year: 2024,
    synopsis: {
      en: 'Justin has a curse: every woman he dates finds her soulmate right after they break up. When he meets Emma, who has the same problem, they agree to date and then break up so both can find true love, but a summer together on an island in Minnesota changes their plans.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9781538704431',
    publisher: 'Grand Central Publishing',
  },
  'Love Marriage | Monica Ali | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Drama', 'Contemporary Fiction'],
    year: 2022,
    synopsis: {
      en: 'Yasmin Ghorami, a young doctor from a British-Bangladeshi family, is engaged to Joe, the son of a famous feminist writer. As the two families prepare for the wedding, long-buried secrets and cultural tensions surface and put her certainties to the test.',
    },
    synopsisSource: 'knowledge',
  },
  'Les Montagnes Hallucinées | H. P. Lovecraft | fr | audiobook': {
    subgenres: ['Horreur cosmique', 'Classique'],
    year: 1936,
  },
  'Memphis | Tara M Stringfellow | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Saga', 'African American Fiction'],
    year: 2022,
    synopsis: {
      en: 'Spanning seventy years in Memphis, Tennessee, three generations of women in the North family face violence, loss and injustice while holding on to each other. Their stories trace a legacy of resilience passed from mother to daughter.',
    },
    synopsisSource: 'knowledge',
  },
  'Northanger Abbey | Jane Austen | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Classic', 'Gothic Parody', 'Romance'],
    year: 1817,
    synopsis: {
      en: 'Catherine Morland, a young reader devoted to Gothic novels, is invited to Bath and then to Northanger Abbey, home of the Tilney family. Her overactive imagination leads her to suspect dark secrets there, while she learns to tell the difference between fiction and the real world of friendship and love.',
    },
    synopsisSource: 'knowledge',
  },
  'Les Dépossédés | Ursula K. Le Guin | fr | audiobook': {
    subgenres: ['Utopie', 'Classique'],
    year: 1974,
  },
  'Enchantra | Kaylie Smith | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2025,
  },
  'La Machine à présages | Terry Goodkind | fr | audiobook': {
    subgenres: ['Fantasy épique'],
    year: 2011,
  },
  'An Academic Affair: a rivals to lovers workplace romance heating up the classroom | Jodi McAlister | en | book':
    {
      genre: 'romance',
      subgenres: ['Rivals to Lovers', 'Academic Romance'],
      year: 2025,
      synopsis: {
        en: 'English academics Sadie Shaw and Jonah Fisher have been rivals for fifteen years. When a university offers a partner hire, Sadie hatches a plan to land them both the job: all they have to do is get legally married, and keeping up the fake relationship proves harder than they expected.',
      },
      synopsisSource: 'web',
    },
  'La Nuit des hiboux | Scott Snyder, Greg Capullo | fr | comic': {
    publisher: 'Urban Comics',
  },
  "L'Exode | Denis Bajram | fr | bande-dessinee": {
    publisher: 'Casterman',
  },
  "Le Chant d'Anoroer | Fabrice David, Éric Bourgier | fr | bande-dessinee": {
    publisher: 'SOLEIL',
  },
  'Les secrets de Castelcerf | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2003,
  },
  'A Forsaken Prophecy | Stacey McEwan | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    synopsis: {
      en: 'Nina Harrow, Patrick Colson and Theo have been captured by the ruling Artisans, and the rebellion of the non-magical Crafters has suffered a heavy blow. Caught in a war between magical factions, Patrick and Nina decode an ancient prophecy and set off in search of an endless supply of idium that could decide the war, if it is more than a myth.',
    },
    synopsisSource: 'web',
    isbn13: '9781761428531',
    publisher: 'Simon & Schuster NZ',
  },
  'Le poison de la vengeance | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 1997,
  },
  'Glint | Raven Kennedy | fr | book': {
    publisher: 'Hugo roman',
  },
  'Training the Heart | Paisley Hope | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Cowboy Romance'],
    year: 2024,
    synopsis: {
      en: 'Horse trainer Ivy Spencer takes a job at Silver Pines Ranch to prepare a racehorse for the Kentucky Derby. Her boss, the ranch owner Wade Ashby, has kept his heart guarded since a difficult divorce, but the attraction between the grumpy owner and the sunny trainer grows quickly.',
    },
    synopsisSource: 'web',
  },
  'Hamlet, Othello, Macbeth | Shakespeare | fr | book': {
    subgenres: ['Tragédie', 'Théâtre élisabéthain', 'Classique'],
    synopsis: {
      fr: "Trois des grandes tragédies de Shakespeare réunies : Hamlet, le prince de Danemark tourmenté par le meurtre de son père ; Othello, le général maure poussé à la jalousie par Iago ; et Macbeth, que l'ambition et les prophéties des sorcières mènent au crime et à la ruine.",
    },
    synopsisSource: 'knowledge',
  },
  'Rewind It Back | Liz Tomforde | en | audiobook': {
    subgenres: ['Sports Romance', 'Second Chance'],
    year: 2024,
  },
  'We Should All Be Feminists | Chimamanda Ngozi Adichie | en | book': {
    genre: 'essay',
    subgenres: ['Feminism', 'Essay'],
    year: 2014,
    synopsis: {
      en: 'Adapted from her TEDx talk, Chimamanda Ngozi Adichie offers a personal and accessible definition of feminism for the twenty-first century, drawing on her own experiences in Nigeria and the United States to argue that gender equality concerns everyone.',
    },
    synopsisSource: 'knowledge',
  },
  'The Silversmith | LJ Claren | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae'],
    year: 2025,
    synopsis: {
      en: 'Ary is destined to save her world: to fulfil the prophecy she must marry a commander and destroy a dark sorcerer. But as a power awakens inside her, she is drawn into a dangerous love that could ruin everything she is meant to protect.',
    },
    synopsisSource: 'web',
    isbn13: '9781538782170',
    publisher: 'Forever',
  },
  'Les Gens des collines | Chris Offutt | fr | book': {
    publisher: 'Gallmeister',
  },
  'Le Rouge et le noir | Stendhal | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Roman réaliste', 'Classique'],
    year: 1830,
  },
  'La suprématie des Veilleurs | Dem Mikhailov | fr | audiobook': {
    year: 2018,
  },
  'La voie magique | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 1997,
  },
  'L’Éveil | Caroline Peckham, Susanne Valenti | fr | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Académie de magie', 'Bully Romance'],
    year: 2019,
    synopsis: {
      fr: "Élevées dans un monde sans magie, les jumelles Tory et Darcy Vega découvrent le jour de leurs dix-huit ans qu'elles sont les héritières disparues du trône de Solaria. Admises à la Zodiac Academy, elles se heurtent aux quatre Héritiers qui gouvernent l'école et comptent bien les en chasser.",
    },
    synopsisSource: 'knowledge',
  },
  'La Mort immortelle | Liu Cixin | fr | book': {
    publisher: 'Actes Sud',
  },
  'A Bond So Fierce and Fragile | Sophia St. Germain | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2025,
  },
  'Berserk | Kentaro Miura | fr | manga': {
    publisher: 'Glénat',
  },
  'Duskbound | Bree Grenwich, Parker Lennox | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2025,
    synopsis: {
      en: 'The second book of the Esprithean trilogy. Fia, a member of the Sídhe Guard, is taken prisoner by the shadowy Kálfar, a people from a dying realm who believe her powers are tied to their survival. Drawn to their brooding commander, she discovers a power she never knew she had and must face trials that could kill her or remake her.',
    },
    synopsisSource: 'web',
    isbn13: '9798991112833',
    publisher: 'ONYX Publishing',
  },
  "La Chute d'Hypérion | Dan Simmons | fr | book": {
    publisher: 'POCKET',
  },
  'Dungeon Crawler Carl | Matt Dinniman | fr | book': {
    publisher: 'Lorestone',
  },
  'La Mort blanche | Frank Herbert | fr | book': {
    publisher: 'LGF',
  },
  'La Guerre | Bastien Vivès | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Haunting Adeline | H. D. Carlton | en | book': {
    genre: 'romance',
    subgenres: ['Dark Romance', 'Stalker Romance'],
    year: 2021,
    synopsis: {
      en: "Adeline Reilly moves into her great-grandmother's old manor and begins reading her diaries, only to discover that a masked stalker is watching her every move. As the threat grows more intimate, the mysteries of the house and of her own family close in around her.",
    },
    synopsisSource: 'knowledge',
  },
  'Beneath | Ariel Sullivan | en | book': {
    genre: 'science-fiction',
    subgenres: ['Dystopian Romance', 'Thriller'],
    synopsis: {
      en: "A prequel set thousands of years before the Illum seized power, following a different cast as the world that will become Emeline's is shaped by rebellion, love and betrayal.",
    },
    synopsisSource: 'web',
    isbn13: '9781035072316',
    publisher: 'Macmillan Publishers New Zealand Ltd',
  },
  "L'Homme-rune | Peter V. Brett | fr | audiobook": {
    subgenres: ['Dark Fantasy', 'Démons'],
    year: 2008,
  },
  '20th Century Boys | Naoki Urasawa, Takashi Nagasaki | fr | manga': {
    publisher: 'PANINI',
  },
  'Haut et court | Joe Abercrombie | fr | audiobook': {
    subgenres: ['Grimdark', 'Fantasy épique'],
    year: 2007,
  },
  'Impitoyable Faë | Caroline Peckham, Susanne Valenti, Literary Queens, Christelle Livoury | fr | book':
    {
      genre: 'fantasy',
      subgenres: ['Romantasy', 'Académie de magie', 'Bully Romance'],
      year: 2019,
      synopsis: {
        fr: 'Les jumelles Vega tentent de survivre à leur première année à la Zodiac Academy malgré les Héritiers décidés à les faire échouer. Entre épreuves de magie, rivalités et attirances dangereuses, elles découvrent peu à peu la vérité sur la mort de leurs parents.',
      },
      synopsisSource: 'knowledge',
    },
  'If It Makes You Happy | Julie Olivia | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Grumpy Sunshine'],
    year: 2024,
    synopsis: {
      en: "In 1997, Michelle Cadell moves to Vermont to run her late mother's inn until her sister can take over. Cliff Burke, who owns the bakery next door, is instantly taken by his sophisticated new neighbour, and their friendship slowly turns into something that changes how both of them see their futures.",
    },
    synopsisSource: 'web',
  },
  'Le Nom du Vent | Patrick Rothfuss | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2007,
  },
  'Les Androïdes rêvent-ils de moutons électriques ? | Philip K. Dick | fr | book': {
    publisher: "J'AI LU",
  },
  'Le Sommet des Dieux | Jirō Taniguchi, Baku Yumemakura | fr | manga': {
    publisher: 'KANA',
  },
  'Angola | Fabien Nury | fr | bande-dessinee': {
    publisher: 'DARGAUD',
  },
  'Bad Bishop | L.J. Shen | en | book': {
    genre: 'romance',
    subgenres: ['Dark Romance', 'Enemies to Lovers'],
    year: 2024,
    synopsis: {
      en: "Tiernan Callaghan, a ruthless Irish mob boss, is tortured by the Ferrante brothers of the New York Camorra and takes revenge on their family. Married to Lila Ferrante, the don's youngest daughter, who has hidden behind a long ruse to avoid being used as a pawn, he takes her to the South Bronx, where their arranged marriage becomes a battle of wills.",
    },
    synopsisSource: 'web',
  },
  'Flight | Lynn Steger Strong | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Drama', 'Contemporary Fiction'],
    year: 2022,
    synopsis: {
      en: "In the first Christmas after their mother's death, three adult siblings and their families gather in upstate New York to decide what to do with her house. Over three days, their old resentments and present struggles collide, while a crisis involving a young girl tests what they owe to each other.",
    },
    synopsisSource: 'knowledge',
  },
  '20th Century Boys | Naoki Urasawa | fr | manga': {
    genre: 'science-fiction',
    subgenres: ['Seinen', 'Thriller', 'Mystère'],
    year: 2000,
    publisher: 'PANINI',
  },
  'Un monde meilleur | Julien Centaure | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
  },
  'Heir of Fire | Sarah J. Maas | en | audiobook': {
    subgenres: ['Epic Fantasy', 'Assassins'],
    year: 2014,
  },
  "Le Conte de l'assassin | Jean-Philippe Jaworski | fr | book": {
    publisher: 'Les Moutons électriques',
  },
  'La Peur du Sage - Seconde partie | Patrick Rothfuss | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2011,
  },
  'Dungeon Life: An Isekai LitRPG | Khenal | en | audiobook': {
    subgenres: ['LitRPG', 'Dungeon Core'],
    year: 2020,
  },
  'Pinocchio | Winshluss | fr | bande-dessinee': {
    publisher: 'REQUINS MARTEAU',
  },
  "L'Aube de Fondation | Isaac Asimov | fr | book": {
    publisher: 'Presses De La Cité',
  },
  'Le Seigneur de la Tour | Anthony Ryan | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dark Fantasy'],
    year: 2013,
  },
  'Once Upon a Broken Heart | Stephanie Garber | en | book': {
    genre: 'fantasy',
    subgenres: ['Young Adult', 'Fairy Tale', 'Romantasy'],
    year: 2021,
    synopsis: {
      en: 'Evangeline Fox, heartbroken when the boy she loves is about to marry another, makes a deal with Jacks, the charming and dangerous Prince of Hearts. His help comes at the price of three kisses to be given whenever he chooses, and the bargain sweeps her into a dangerous magical world.',
    },
    synopsisSource: 'knowledge',
  },
  'USS Nebraska | Xavier Dorison, Christophe Bec | fr | book': {
    publisher: 'Les Humanoïdes Associés',
  },
  'Le Maître du Haut Château | Philip K. Dick | fr | book': {
    publisher: "J'AI LU",
  },
  'Dans les profondeurs du temps | Adrian Tchaikovsky | fr | book': {
    publisher: 'DENOEL',
  },
  'Bunny vs Monkey: The Great Big Glitch! | Jamie Smart | en | audiobook': {
    genre: 'humor',
    subgenres: ["Children's", 'Comic Adventure'],
    year: 2024,
  },
  'Turncloak | L. K. Steven | en | book': {
    genre: 'fantasy',
    subgenres: ['Dark Fantasy', 'Romantasy'],
    year: 2026,
    synopsis: {
      en: 'Saffron is still undercover among the Bloodmoons when their new kingpin, Levan Celadon, discovers who she really is. Her only way out is to awaken her dormant Timeweaver power and undo her worst mistakes, while a grieving rookie detective is drawn into the hunt for a missing prophecy that could decide the fate of Atherin.',
    },
    synopsisSource: 'web',
  },
  'Il était une fois en France | Fabien Nury, Sylvain Vallée | fr | book': {
    genre: 'historical-fiction',
    subgenres: ['Bande dessinée historique', 'Seconde Guerre mondiale'],
    year: 2007,
  },
  'We Are All Completely Beside Ourselves | Karen Joy Fowler | en | book': {
    publisher: "G.P. Putnam's Sons",
  },
  'Heat of the Everflame | Penn Cole | fr | book': {
    publisher: 'Calix',
  },
  "The Rachel Incident | Caroline O'Donoghue | en | book": {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Comedy'],
    year: 2023,
    synopsis: {
      en: 'In Cork during the recession, student Rachel befriends her charismatic colleague James at a bookshop, and the two move in together. When Rachel falls for her married professor, her plan to win him sets off a chain of events that will change all of their lives.',
    },
    synopsisSource: 'knowledge',
  },
  'The Spanish Love Deception | Elena Armas | en | book': {
    genre: 'romance',
    subgenres: ['Fake Dating', 'Workplace Romance'],
    year: 2021,
    synopsis: {
      en: "Catalina Martín needs a date for her sister's wedding in Spain, and her tall, arrogant colleague Aaron Blackford offers to come. With the whole family watching, she must convince everyone that the man she can barely stand is her boyfriend.",
    },
    synopsisSource: 'knowledge',
  },
  'Le Serpent et le Descendant de la Nuit | Carissa Broadbent | fr | book': {
    publisher: 'MxM Bookmark',
  },
  'Shadow Princess | Caroline Peckham, Susanne Valenti | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Academy', 'Bully Romance'],
    year: 2020,
    synopsis: {
      fr: "Quatrième tome de Zodiac Academy : après les révélations sur leurs ennemis, Tory et Darcy Vega doivent survivre à la menace grandissante de Lionel Acrux et des forces de l'ombre. Les alliances se recomposent à l'académie tandis que la guerre pour le trône se prépare.",
    },
    synopsisSource: 'knowledge',
  },
  'Le chuchoteur | Donato Carrisi | fr | audiobook': {
    subgenres: ['Thriller psychologique', 'Tueur en série'],
    year: 2009,
  },
  'Seth | Xavier Dorison, Fabien Nury | fr | book': {
    publisher: 'Dargaud',
  },
  'La Cité des sauvages | Frédéric Maffre | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'ALCHEMISED | SenLinYu | en | book': {
    year: 2025,
    synopsis: {
      fr: "Dans un monde ravagé par la guerre, Helena Marino, guérisseuse du camp vaincu, est faite prisonnière et livrée à Kaine Ferron, un nécromancien redouté au service des vainqueurs. Captive dans son manoir, elle doit retrouver les souvenirs qu'on lui a pris, au cœur d'un jeu dangereux entre deux ennemis.",
    },
    synopsisSource: 'knowledge',
  },
  'Ultima Thulé | Jean-Pierre Pécau | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Tyrann | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1951,
  },
  'Le Sommet des dieux | Baku Yumemakura | fr | audiobook': {
    subgenres: ['Alpinisme', "Roman d'aventure"],
    year: 1997,
  },
  'Iron Gold | Pierce Brown | en | audiobook': {
    subgenres: ['Space Opera', 'Military Science Fiction'],
    year: 2018,
  },
  "The Handmaid's Tale | Margaret Atwood | en | book": {
    publisher: 'Vintage Books',
  },
  'Labyrinthes | Franck Thilliez | fr | book': {
    publisher: 'Fleuve noir',
  },
  'Dawn of the North | Demi Winters | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2024,
    synopsis: {
      en: 'The third book of the Ashen series. Silla, presenting herself as the lost princess Eisa Volsik, holds back the shard of Myrkur inside her while a mist that turns the living into draugur escapes the Western Woods. Held captive on the isle of Zagadka, her sister Saga fights to return to Íseldur and faces an impossible choice when King Ivar turns on the Zagadkians.',
    },
    synopsisSource: 'web',
    isbn13: '9780593975657',
    publisher: 'Delacorte Press',
  },
  "La chute d'Hypérion | Dan Simmons | fr | audiobook": {
    subgenres: ['Space opera', 'Classique'],
    year: 1990,
  },
  'The Fake Mate | Lana Ferguson | en | book': {
    genre: 'romance',
    subgenres: ['Paranormal Romance', 'Shifters', 'Fake Dating'],
    year: 2023,
    synopsis: {
      en: 'Omega ER doctor Mackenzie Carter has hidden her designation for years with suppressants. When an anonymous complaint threatens the career of her gruff alpha colleague Noah Taylor, they agree to pretend to be mates, but the fake arrangement turns very real.',
    },
    synopsisSource: 'web',
  },
  'Antinéa | Jean-Pierre Pécau, Léo Pilipovic | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'The Gate of the Feral Gods | Matt Dinniman | en | audiobook': {
    year: 2021,
  },
  'Le Fruit de la connaissance | Denis Bajram | fr | book': {
    publisher: 'Soleil Productions',
  },
  '1984 | George Orwell | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Dystopie', 'Classique'],
    year: 1949,
  },
  'Dans les mailles du pouvoir | Michael Atamanov | fr | audiobook': {
    year: 2020,
  },
  "Un palais de flammes d'argent | Sarah J. Maas | fr | book": {
    publisher: 'La Martiniere Jeunesse',
  },
  "The Assassin's Blade | Sarah J. Maas | en | audiobook": {
    subgenres: ['Fantasy', 'Assassins'],
    year: 2014,
  },
  'La femme de ménage voit tout | Freida McFadden | fr | book': {
    genre: 'thriller',
    subgenres: ['Thriller psychologique', 'Suspense'],
    year: 2024,
    synopsis: {
      fr: "Millie travaille désormais comme femme de ménage chez un couple d'un immeuble chic de Manhattan, où l'épouse ne quitte jamais la chambre d'amis. Fidèle à elle-même, elle soupçonne vite que quelque chose ne tourne pas rond et décide de découvrir ce qui se cache derrière cette porte.",
    },
    synopsisSource: 'knowledge',
  },
  'Premier sang | Joe Abercrombie | fr | audiobook': {
    subgenres: ['Grimdark', 'Fantasy épique'],
    year: 2006,
  },
  "Solar : les mystères de l'étoile rebelle | Colin Stuart | fr | audiobook": {
    subgenres: ['Astrophysique', 'Vulgarisation'],
  },
  'Les Brigades fantômes | John Scalzi | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2006,
  },
  'Still Into You | Erin Connor | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Second Chance'],
    year: 2026,
    synopsis: {
      en: 'Freelance music journalist Sloane Donavan lands the interview that could get her a staff job: a profile of Final Revelations, whose lead singer, Dax Nakamura, is her ex. The band wants to clean up its image, her editor wants gossip, and their old feelings come back on the road.',
    },
    synopsisSource: 'web',
  },
  'The Endless War | Danielle L. Jensen | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2024,
    synopsis: {
      en: 'Newly crowned king of Maridrina, Keris watches his forbidden relationship with Zarrah exposed. Imprisoned by the Empress, Zarrah must prove her loyalty or die as a traitor, and the only way Keris can save her is to ally with the kingdom he nearly destroyed.',
    },
    synopsisSource: 'web',
  },
  "L'Héritière du Feu | Sarah J. Maas | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2014,
  },
  'The Lies of Lena | Kylie Snow | en | book': {
    genre: 'thriller',
    subgenres: ['Psychological Thriller'],
    year: 2026,
    synopsis: {
      en: 'Lena is a Mage in a kingdom that hunts Mages, and survival has always meant hiding what she is. When the queen takes an interest in her and she is drawn into the royal court and towards Prince Silas, her secrets become harder to keep.',
    },
    synopsisSource: 'web',
    isbn13: '9781538781074',
    publisher: 'Forever',
  },
  'Dans la toile du temps | Adrian Tchaikovsky | fr | book': {
    publisher: 'Folio',
  },
  'Le Diable dans la boîte | Mike Mignola | fr | comic': {
    genre: 'horror',
    subgenres: ['Fantastique', 'Super-héros'],
    year: 1998,
    synopsis: {
      fr: "Hellboy, l'enquêteur paranormal du BPRD, affronte démons, sorcières et créatures du folklore dans une série d'histoires courtes. Mike Mignola mêle horreur gothique, légendes et action dans son style graphique inimitable.",
    },
    synopsisSource: 'knowledge',
  },
  'The Road of Bones | Demi Winters | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2023,
    synopsis: {
      en: "In Íseldur, a land conquered seventeen years ago by the Urkan warlord Ivar Ironheart, Silla flees the queen's assassins along the deadly Road of Bones. To reach Kopa alive she must rely on a band of mercenaries and on a warrior she should never trust, let alone fall for.",
    },
    synopsisSource: 'web',
  },
  'Seconde Fondation | Isaac Asimov | fr | audiobook': {
    subgenres: ['Space opera', 'Classique'],
    year: 1953,
  },
  'Les Deux Tours | J. R. R. Tolkien | fr | book': {
    publisher: 'Christian Bourgois editeur',
  },
  'Monster | Naoki Urasawa | fr | book': {
    genre: 'thriller',
    subgenres: ['Seinen', 'Thriller psychologique'],
    year: 1994,
  },
  'Until I Die | Deidra Duncan | en | book': {
    genre: 'thriller',
    subgenres: ['Psychological Thriller'],
    year: 2025,
    synopsis: {
      en: 'After the Fracture, the United States has fallen to the New American Order. Sophia is already committed to the Defiance resistance; Lucas is a secret informant. As they grow closer, two enemies risk everything for justice and for each other.',
    },
    synopsisSource: 'web',
  },
  'The Wings That Bind | Briar Boleyn | en | audiobook': {
    subgenres: ['Romantasy', 'Vampires', 'Academy'],
    year: 2024,
  },
  'The Memory Police | Yoko Ogawa | en | book': {
    genre: 'science-fiction',
    subgenres: ['Dystopia', 'Japanese Literature'],
    year: 1994,
    synopsis: {
      en: 'On an unnamed island, objects begin to disappear: first hats, then birds, roses and photographs, and with them the memory of what they were. The feared Memory Police hunt down those who still remember, and a young novelist decides to hide her editor, who has not forgotten.',
    },
    synopsisSource: 'knowledge',
  },
  'Labyrinthes | Franck Thilliez | fr | audiobook': {
    subgenres: ['Thriller psychologique', 'Mise en abyme'],
    year: 2022,
  },
  'Le Trône de Crâne | Peter V. Brett, Claire Kreutzberger | fr | audiobook': {
    subgenres: ['Dark Fantasy', 'Démons'],
    year: 2015,
  },
  'Il était deux fois | Franck Thilliez | fr | audiobook': {
    subgenres: ['Thriller psychologique', 'Mise en abyme'],
    year: 2020,
  },
  'A Queen This Fierce and Deadly | Stacia Stark | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae'],
    year: 2024,
    synopsis: {
      en: 'The final book of the Kingdom of Lies. Prisca, a queen with forbidden time magic, leads her fractured kingdom into the last war against the tyrant Regner, while his allies turn on each other and the cost of her power grows.',
    },
    synopsisSource: 'web',
  },
  'I Went to See My Father | Kyung-Sook Shin | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family', 'Korean Literature'],
    year: 2021,
    synopsis: {
      en: 'When her mother is hospitalised, Hun returns to her family home in the Korean countryside to look after her ageing father. Through their days together and the stories she uncovers, she discovers the life of a quiet man shaped by war, poverty and love for his children.',
    },
    synopsisSource: 'knowledge',
  },
  'Manhole | Tetsuya Tsutsui | fr | manga': {
    publisher: 'KI-OON',
  },
  'Testeur de contenu | Michael Atamanov | fr | audiobook': {
    year: 2019,
  },
  'La Route du Diable | Franck Thilliez | fr | book': {
    publisher: 'Fleuve éditions',
  },
  'Solo Leveling | Chugong | fr | audiobook': {
    year: 2016,
  },
  'Julius I | Xavier Dorison, Alex Alice, Robin Recht | fr | bande-dessinee': {
    pageCount: 79,
  },
  'A Tale of Two Cities | Charles Dickens | en | book': {
    genre: 'historical-fiction',
    subgenres: ['French Revolution', 'Classic'],
    year: 1859,
    synopsis: {
      en: 'Set between London and Paris before and during the French Revolution, the novel follows Doctor Manette, freed after eighteen years in the Bastille, his daughter Lucie, her husband Charles Darnay and the dissolute lawyer Sydney Carton, whose love for Lucie leads to the ultimate sacrifice.',
    },
    synopsisSource: 'knowledge',
  },
  "Sapiens. Une brève histoire de l'humanité | Yuval Noah Harari | fr | audiobook": {
    subgenres: ['Histoire', 'Anthropologie'],
    year: 2011,
  },
  'Loathe To Love You | Ali Hazelwood | en | book': {
    genre: 'romance',
    subgenres: ['STEM Romance', 'Novellas'],
    year: 2023,
    synopsis: {
      en: 'Three novellas about three friends and scientists, Mara, Sadie and Hannah, each of whom ends up falling for the man she thought she could not stand.',
    },
    synopsisSource: 'web',
  },
  'The Pumpkin Spice Café | Laurie Gilmore | en | book': {
    genre: 'romance',
    subgenres: ['Cozy Romance', 'Small Town Romance'],
    year: 2023,
    synopsis: {
      en: 'Jeanie inherits a café in the small town of Dream Harbor and leaves the city to run it, ready for a fresh start. Logan, the grumpy farmer who supplies her, is determined to keep his distance, but autumn in Dream Harbor has other plans for them.',
    },
    synopsisSource: 'knowledge',
  },
  'Don Quichotte | Miguel de Cervantes | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Roman picaresque', 'Classique'],
    year: 1605,
    synopsis: {
      en: 'Having read too many tales of chivalry, an ageing gentleman of La Mancha renames himself Don Quixote and sets out as a knight-errant, with the peasant Sancho Panza as his squire. Mistaking windmills for giants and inns for castles, he blunders from one adventure to the next in a world that no longer believes in knights.',
    },
    synopsisSource: 'knowledge',
  },
  'Fairydale | Veronica Lancet | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2022,
  },
  'Le haut seigneur | Trudi Canavan | fr | audiobook': {
    subgenres: ['Fantasy', 'Magie'],
    year: 2003,
  },
  'Harry Potter et la Coupe de feu | J. K. Rowling | fr | book': {
    publisher: 'GALLIMARD JEUNE',
  },
  'Circe | Madeline Miller | en | book': {
    genre: 'fantasy',
    subgenres: ['Greek Mythology', 'Retelling'],
    year: 2018,
    synopsis: {
      en: 'Circe, the daughter of the sun god Helios, is banished to the island of Aiaia after discovering her power of witchcraft. There she crosses paths with Hermes, Daedalus, the Minotaur and Odysseus, and must choose between the world of the gods that rejected her and the mortals she has come to love.',
    },
    synopsisSource: 'knowledge',
  },
  "La Porte d'Abaddon | James S. A. Corey | fr | book": {
    publisher: 'Actes Sud',
  },
  'A Tongue So Sweet and Deadly | Sophia St. Germain | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2023,
  },
  'La Reine des Ombres, deuxième partie | Sarah J. Maas | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2015,
    synopsis: {
      fr: "Celaena, désormais Aelin Galathynius, revient à Rifthold pour libérer son royaume et se venger de ceux qui l'ont trahie. Entre la guilde des assassins, les rebelles et le roi d'Adarlan, elle doit rassembler ses alliés avant que la guerre n'éclate.",
    },
    synopsisSource: 'knowledge',
  },
  'Fourth Wing (French Edition) | Rebecca Yarros | fr | audiobook': {
    subgenres: ['Romantasy', 'Dragons'],
    year: 2023,
  },
  'La Loi du plus fort | Wilfrid Lupano, Paul Salomone | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Conform | Ariel Sullivan | en | book': {
    genre: 'science-fiction',
    subgenres: ['Dystopian Romance', 'Thriller'],
    year: 2025,
    synopsis: {
      en: 'Emeline lives in a world ruled by the Illum, where stubbornness is dangerous. Caught between the regime and a growing rebellion, she finds herself torn between two men and two sides of a war that will decide her future.',
    },
    synopsisSource: 'web',
  },
  'La Peur du sage - Première partie | Patrick Rothfuss | fr | book': {
    publisher: 'Bragelonne',
  },
  'Le Guide du voyageur galactique | Douglas Adams | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Humour', 'Space opera', 'Classique'],
    year: 1979,
    synopsis: {
      fr: "Quelques secondes avant la destruction de la Terre pour laisser place à une voie express hyperspatiale, Arthur Dent est sauvé par son ami Ford Prefect, qui se révèle être un extraterrestre. Muni d'une serviette et du Guide du voyageur galactique, il se lance dans un périple absurde à travers l'univers.",
    },
    synopsisSource: 'knowledge',
  },
  'Le Rouge et le Noir | Stendhal | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Roman réaliste', 'Classique'],
    year: 1830,
  },
  "L'Ogive du Jugement Dernier | Matt Dinniman | fr | book": {
    publisher: 'Lorestone',
  },
  "L'éveil d'Endymion | Dan Simmons | fr | audiobook": {
    subgenres: ['Space opera', 'Classique'],
    year: 1997,
  },
  'Dire Bound | Sable Sorensen | en | audiobook': {
    subgenres: ['Romantasy', 'Shifters'],
    year: 2025,
  },
  'One Golden Summer | Carley Fortune | en | book': {
    genre: 'romance',
    subgenres: ['Summer Romance', 'Second Chance'],
    year: 2024,
    synopsis: {
      en: "Alice Everly returns to the lake cottage where her family spent their summers to photograph her grandmother's sixtieth wedding anniversary. There she meets Charlie Florek, the surly brother of the man she once had a crush on, and the summer that follows changes everything she thought she wanted.",
    },
    synopsisSource: 'knowledge',
  },
  'Great Circle | Maggie Shipstead | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Aviation', 'Dual Timeline'],
    year: 2021,
    synopsis: {
      en: "Marian Graves, a daredevil pilot raised in Montana, disappears in 1950 while attempting to fly around the globe from pole to pole. A century later, Hollywood actress Hadley Baxter is cast to play her in a film, and her own life becomes entwined with the mystery of Marian's.",
    },
    synopsisSource: 'knowledge',
  },
  'Sur les ailes du succès | Michael Atamanov | fr | audiobook': {
    year: 2020,
  },
  "Le Secret de l'Espadon | Edgar P. Jacobs | fr | bande-dessinee": {
    publisher: 'BLAKE MORTIMER',
  },
  'Wild Love | Elsie Silver | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Single Dad'],
    year: 2024,
    synopsis: {
      en: 'Ford has traded the city for a quieter life in Rose Hill, where he plans to open a recording studio, until a twelve-year-old girl turns up claiming to be his daughter. Rosie Belmont is the one person he should not fall for, and the one he cannot resist.',
    },
    synopsisSource: 'web',
  },
  '22/11/63 | Stephen King | fr | book': {
    publisher: 'Albin Michel',
  },
  'Keeping 13 | Chloe Walsh | en | book': {
    genre: 'romance',
    subgenres: ['New Adult', 'Sports Romance'],
    year: 2019,
    synopsis: {
      en: 'Johnny Kavanagh and Shannon Lynch continue their story at Tommen College, as their relationship deepens and Johnny prepares for a career in professional rugby. But the violence Shannon suffers at home has not ended, and the truth threatens to come out.',
    },
    synopsisSource: 'knowledge',
  },
  'Hello Beautiful | Ann Napolitano | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Saga', 'Sisters'],
    year: 2023,
    synopsis: {
      en: 'William Waters, a lonely young basketball player, marries Julia Padavano and joins her close-knit family of four sisters in Chicago. When a tragedy strikes, the bonds between the sisters are tested over decades, until they must decide whether love can bring them back together.',
    },
    synopsisSource: 'knowledge',
  },
  'Everything Is Obvious: Once You Know the Answer | Duncan J. Watts | fr | book': {
    publisher: 'Crown Business',
  },
  'If Not For My Baby | Kate Golden | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance'],
    year: 2025,
    synopsis: {
      en: "Clementine Clark set aside her dreams of singing and of love to care for her ailing mother in Texas. When she is offered a place as a backing vocalist on Irish star Halloran's first American tour, the job could change everything, and so could he.",
    },
    synopsisSource: 'web',
  },
  'The True Love Experiment | Christina Lauren | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Reality TV'],
    year: 2023,
    synopsis: {
      en: 'Fizzy Chen, a bestselling romance novelist who has lost her faith in love, agrees to star in a reality show built around a matchmaking app. Its producer, Connor Prince, a divorced single dad, finds himself falling for the woman he is supposed to match with someone else.',
    },
    synopsisSource: 'knowledge',
  },
  'The Bright Years | Sarah Damoff | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Drama', 'Addiction'],
    year: 2025,
    synopsis: {
      en: 'In 1958, young Ryan escapes with his mother from his abusive, alcoholic father. Across six decades and three generations, the novel follows Ryan, his wife Lillian and their daughter, as addiction shapes and breaks a Texas family and grace slowly restores it.',
    },
    synopsisSource: 'web',
  },
  'Savannah | SunriseCV | fr | book': {
    publisher: 'Lorestone',
  },
  'And Now, Back to You | B.K. Borison | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Second Chance'],
    year: 2026,
    synopsis: {
      en: 'Radio meteorologist Jackson Clark is rigid and brilliant; TV forecaster Delilah Stewart is chaotic and pun-loving, and works for a rival station. When a storm forces them to share a room at a mountain lodge, the rivalry between them starts to turn into something else.',
    },
    synopsisSource: 'web',
    isbn13: '9780593953143',
    publisher: 'Berkley',
  },
  'La Stratégie Ender | Orson Scott Card | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Science-fiction militaire', 'Classique'],
    year: 1985,
    synopsis: {
      fr: "Pour préparer l'humanité à une nouvelle invasion extraterrestre, l'armée recrute des enfants surdoués et les forme dans une école de guerre en orbite. Le jeune Ender Wiggin, six ans, est le plus prometteur d'entre eux, et ses instructeurs sont prêts à tout pour faire de lui le commandant dont ils ont besoin.",
    },
    synopsisSource: 'knowledge',
  },
  'Consider Me | Becka Mack | en | audiobook': {
    subgenres: ['Sports Romance', 'Hockey Romance'],
    year: 2023,
  },
  'Lost Souls Meet Under a Full Moon | Mizuki Tsujimura | en | book': {
    genre: 'fantasy',
    subgenres: ['Magical Realism', 'Japanese Literature'],
    year: 2023,
    synopsis: {
      en: 'A young man works as a tsunagu, a go-between who can arrange a single meeting between the living and the dead. In linked stories, the people who come to him meet the dead they lost once more, on a night under the full moon.',
    },
    synopsisSource: 'web',
  },
  'Elle et lui | George Sand | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Roman autobiographique', 'Classique'],
    year: 1859,
    synopsis: {
      en: "Thérèse, a painter, and Laurent, a gifted but tormented young artist, fall into a passionate and destructive love affair that takes them from Paris to Italy. George Sand's novel draws on her own relationship with Alfred de Musset to portray the impossible love between two artists.",
    },
    synopsisSource: 'knowledge',
  },
  'Ubik | Philip K. Dick | fr | audiobook': {
    subgenres: ['Science-fiction', 'Réalité altérée', 'Classique'],
    year: 1969,
  },
  'Confession express | Philippe Tome, Bruno Gazzotti | fr | bande-dessinee': {
    publisher: 'Dupuis',
  },
  'Les nettoyeurs | Julien Centaure | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
  },
  'The Serpent and the Wolf | Rebecca Robinson | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2024,
    synopsis: {
      en: 'Vaasa has just lost her mother to a dark magic that has now awakened inside her. Married off by her brother to Reid of Mireh, a ruthless foreign leader, she strikes a bargain with him: help him win power, and she can walk free. But Reid seems to know more about her magic than he says.',
    },
    synopsisSource: 'web',
  },
  'A Forbidden Alchemy | Stacey McEwan | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2024,
  },
  'Défaillances Systèmes | Martha Wells, Mathilde Montier | fr | audiobook': {
    subgenres: ['Space opera', 'Intelligence artificielle'],
    year: 2017,
  },
  'Lights Out | Navessa Allen | en | book': {
    genre: 'romance',
    subgenres: ['Dark Romance', 'Romantic Comedy'],
    year: 2024,
    synopsis: {
      en: 'Josie Lockwood, a nurse who lives alone, notices signs that someone has been inside her home. The man watching her is Alex Vasquez, a hacker who will do anything to keep her safe and to make her his.',
    },
    synopsisSource: 'web',
  },
  'Overwatch | Andrew Robinson | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
  },
  'Les Faux Dieux | Graham McNeill | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Warhammer 40,000'],
    year: 2006,
  },
  'Antarctica | Claire Keegan | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Short Stories', 'Irish Literature'],
    year: 1999,
    synopsis: {
      en: 'In her first collection of stories, Claire Keegan explores loneliness, desire and the hidden violence of everyday life, from rural Ireland to the American South. A married woman goes away for a weekend to find out what it is like to sleep with another man, setting the unsettling tone of the book.',
    },
    synopsisSource: 'knowledge',
  },
  'Heartless Sky | Caroline Peckham, Susanne Valenti | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Academy', 'Bully Romance'],
    year: 2022,
    synopsis: {
      fr: 'Septième tome de Zodiac Academy : séparés par la guerre et les trahisons, Tory, Darcy et les Héritiers luttent pour survivre aux forces de Lionel Acrux. Chaque victoire se paie cher alors que le destin de Solaria se joue.',
    },
    synopsisSource: 'knowledge',
  },
  'This Inevitable Ruin | Matt Dinniman | en | audiobook': {
    year: 2024,
  },
  'La Lumière des Jedi | Charles Soule, Lucile Galliot - traductrice, Sandy Julien - traductrice | fr | audiobook':
    {
      subgenres: ['Star Wars', 'Space opera'],
      year: 2021,
    },
  'Adieux et retrouvailles | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2009,
  },
  "L'arbre des possibles et autres histoires | Bernard Werber | fr | audiobook": {
    subgenres: ['Nouvelles', 'Science-fiction philosophique'],
    year: 2002,
  },
  'Nous sommes Légion (nous sommes Bob) | Dennis E. Taylor | fr | audiobook': {
    subgenres: ['Space opera', 'Humour'],
    year: 2016,
  },
  'La rage des dragons | Evan Winter | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Fantasy africaine'],
    year: 2017,
  },
  "L'Intelligence artificielle ou l'enjeu du siècle | Éric Sadin | fr | book": {
    publisher: 'ECHAPPEE',
  },
  'Le Carré des indigents | Hugues Pagan | fr | audiobook': {
    subgenres: ['Polar', 'Roman noir'],
    year: 2017,
  },
  'La Reine sans Couronne | Sarah J. Maas | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2013,
  },
  'Yours Truly | Abby Jimenez | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Contemporary Romance'],
    year: 2023,
    synopsis: {
      en: 'Doctor Briana Ortiz is going through a divorce and competing for a promotion when the new doctor, Jacob Maddox, arrives at her hospital. After a bad first meeting, he writes her a letter to apologise, and their correspondence turns into a fake relationship that quickly becomes real.',
    },
    synopsisSource: 'knowledge',
  },
  'Overwatch | Michael Chu, Matt Burns | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
    year: 2022,
  },
  "L'Empire des tempêtes | Sarah J. Maas | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2016,
    synopsis: {
      fr: "Aelin Galathynius a reconquis son héritage mais doit maintenant rallier des alliés pour affronter le roi-démon Erawan et ses armées. Entre royaumes méfiants et anciens ennemis, la reine de Terrasen se prépare à une guerre dont l'issue décidera du sort du monde.",
    },
    synopsisSource: 'knowledge',
  },
  'The Vulnerables | Sigrid Nunez | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Pandemic', 'Contemporary Fiction'],
    year: 2023,
    synopsis: {
      en: "During the first lockdown in New York, a writer agrees to look after a friend's parrot in a luxury apartment and finds herself sharing the space with a young man who has dropped out of college. Between memories, reflections on solitude and unexpected companionship, the novel captures a time of uncertainty.",
    },
    synopsisSource: 'knowledge',
    isbn13: '9780349018102',
    publisher: 'Little, Brown Book Group Limited',
  },
  'Outsphere (French Edition) | Guy-Roger Duvert | fr | audiobook': {
    subgenres: ['Space opera', 'Exploration'],
    year: 2020,
  },
  'Mate | Ali Hazelwood | en | book': {
    genre: 'romance',
    subgenres: ['Paranormal Romance', 'Shifters'],
    year: 2025,
    synopsis: {
      en: 'Serena Paris, a journalist who is half human and half Were, has spent her life hiding from the packs. When her past catches up with her, Koen Alexander, the Alpha of the Northwest pack, becomes her protector, and the bond between them becomes impossible to ignore.',
    },
    synopsisSource: 'web',
  },
  'La Reine de feu | Anthony Ryan | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dark Fantasy'],
    year: 2014,
  },
  'La Terre creuse | Jean-Pierre Pécau, Léo Pilipovic | fr | bande-dessinee': {
    publisher: 'DELCOURT',
  },
  'THE PRINCE | Nicolo Machiavelli | en | book': {
    genre: 'essay',
    subgenres: ['Political Philosophy', 'Classic'],
    year: 1532,
    synopsis: {
      en: "Written for Lorenzo de' Medici, Machiavelli's treatise advises how a prince can acquire and hold power. Drawing on the history of Italy and antiquity, it argues that a ruler must sometimes set morality aside, and that it is safer to be feared than loved.",
    },
    synopsisSource: 'knowledge',
  },
  'Shangri-La | Mathieu Bablet | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Dystopie', 'Space opera'],
    year: 2016,
  },
  "L'Empire ultime | Brandon Sanderson | fr | audiobook": {
    subgenres: ['Fantasy épique', 'Système de magie'],
    year: 2006,
  },
  'Gleam | Raven Kennedy | fr | book': {
    publisher: 'Hugo roman',
  },
  'Les Germes de la destruction | Mike Mignola, John Byrne | fr | comic': {
    publisher: 'Delcourt',
  },
  'La nuit des temps | René Barjavel | fr | audiobook': {
    subgenres: ["Romance d'anticipation", 'Classique'],
    year: 1968,
  },
  "L'apprentie du magicien | Trudi Canavan | fr | audiobook": {
    subgenres: ['Fantasy', 'Magie'],
    year: 2010,
  },
  'Seconde Fondation | Isaac Asimov | fr | book': {
    publisher: 'Denoël',
  },
  "L'Île des âmes | Piergiorgio Pulixi | fr | book": {
    publisher: 'Éditions Gallmeister',
  },
  'Sweet Tooth: The Return | Jeff Lemire | fr | comic': {
    publisher: 'Urban comics',
  },
  'Gold | Raven Kennedy | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2023,
    synopsis: {
      en: 'The fifth book of the Plated Prisoner. Auren, whose touch turns things to gold, faces the past and the man who kept her caged for years, while the war between the kingdoms reaches its turning point.',
    },
    synopsisSource: 'web',
    isbn13: '9781464224454',
    publisher: 'Sourcebooks, Incorporated',
  },
  'Poison City | Tetsuya Tsutsui | fr | manga': {
    publisher: 'Ki-oon',
  },
  'Nakano Thrift Shop | Hiromi Kawakami | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Japanese Literature', 'Slice of Life'],
    year: 2005,
    synopsis: {
      en: "Hitomi works in a small second-hand shop in Tokyo run by the eccentric Mr Nakano. Among the shop's odd customers and its quiet routines, she slowly grows closer to Takeo, a shy colleague, in a gentle story of love and everyday life.",
    },
    synopsisSource: 'knowledge',
  },
  'Une aventure de LitRPG | Zogarth | fr | audiobook': {
    year: 2020,
  },
  'Glint | Raven Kennedy | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2021,
    synopsis: {
      en: "Auren is now held captive by Commander Rot and the Fourth Kingdom's army as they march toward King Midas. Away from her golden cage for the first time, she begins to question everything she believed about Midas and about herself.",
    },
    synopsisSource: 'knowledge',
  },
  "Le Maître d'armes | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee": {
    publisher: 'DELCOURT',
  },
  'Dungeon Crawler Carl | Matt Dinniman | en | audiobook': {
    subgenres: ['LitRPG', 'Dark Comedy'],
    year: 2020,
  },
  'Les Araignées | Jean-Pierre Pécau, Damour, Vincent Froissard | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'The Crimson Moth | Kristen Ciccarelli | en | audiobook': {
    subgenres: ['Romantasy', 'Historical Fantasy'],
    year: 2024,
  },
  'Nightshade | Autumn Woods | en | audiobook': {
    subgenres: ['Dark Romance', 'Academy'],
    year: 2025,
  },
  'Persuasion | Jane Austen | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Classic', 'Romance'],
    year: 1817,
    synopsis: {
      en: 'Eight years ago, Anne Elliot was persuaded to break off her engagement to the young naval officer Frederick Wentworth. Now he returns as a wealthy captain, and Anne, still in love with him, must watch as he seems to court another woman.',
    },
    synopsisSource: 'knowledge',
  },
  'Exit Strategy | Martha Wells | en | book': {
    publisher: 'Doherty Associates, LLC, Tom',
  },
  "Harry Potter et l'Enfant Maudit - Parties Un et Deux | J.K. Rowling, Jack Thorne, John Tiffany | fr | book":
    {
      genre: 'fantasy',
      subgenres: ['Théâtre', 'Magie'],
      year: 2016,
      synopsis: {
        fr: "Dix-neuf ans après la bataille de Poudlard, Harry Potter est employé au ministère de la Magie et père de trois enfants. Son fils Albus, qui supporte mal le poids de l'héritage familial, se lie avec Scorpius Malefoy et entreprend avec lui un voyage dans le temps aux conséquences imprévues.",
      },
      synopsisSource: 'knowledge',
    },
  'Sur la piste de Madison | Wilfrid Lupano, Paul Salomone | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Our Perfect Storm | Carley Fortune | en | audiobook': {
    subgenres: ['Summer Romance', 'Second Chance'],
    year: 2025,
  },
  'Creativity, Inc. | Ed Catmull, Amy Wallace | fr | book': {
    publisher: 'Random House',
  },
  'Life in the United Kingdom | Jenny Wales | en | book': {
    genre: 'other',
    subgenres: ['Citizenship', 'Study Guide'],
    year: 2013,
    synopsis: {
      en: 'The official handbook for the Life in the UK test, covering British history, values, traditions and institutions that applicants for settlement or citizenship are expected to know.',
    },
    synopsisSource: 'knowledge',
  },
  'Oscar et la Dame rose | Éric-Emmanuel Schmitt | fr | book': {
    publisher: 'Albin Michel',
  },
  'A Game of Thrones | George R. R. Martin | en | book': {
    genre: 'fantasy',
    subgenres: ['Epic Fantasy', 'Political Intrigue'],
    year: 1996,
    synopsis: {
      en: 'In the Seven Kingdoms of Westeros, Lord Eddard Stark is summoned south to serve as Hand of the King, while across the sea the exiled Targaryen heirs plot their return. As noble houses scheme for the Iron Throne, an ancient threat awakens beyond the Wall.',
    },
    synopsisSource: 'knowledge',
  },
  'Fury Bound | Sable Sorensen | en | audiobook': {
    subgenres: ['Romantasy', 'Shifters'],
    year: 2025,
  },
  'Fahrenheit 451 | Ray Bradbury | fr | audiobook': {
    subgenres: ['Dystopie', 'Classique'],
    year: 1953,
  },
  'Dans le berceau du temps | Adrian Tchaikovsky | fr | book': {
    publisher: 'Denoël',
  },
  'Le Seigneur de la mer | C. S. Forester | fr | book': {
    publisher: 'Gallimard',
  },
  'Roots of Darkness | Demi Winters | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2024,
    synopsis: {
      en: 'A companion novella to the Ashen series. Hekla and the Bloodaxe Crew travel to Istré to fight a deadly mist that turns people into draugur, under a new temporary leader, Eyvind Hakonsson, who turns out to be the red-cloaked warrior she spent a night with.',
    },
    synopsisSource: 'web',
    isbn13: '9798217299836',
    publisher: 'Dell',
  },
  'Le prophète blanc | Robin Hobb | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Récit initiatique'],
    year: 2003,
  },
  'Talking at Night | Claire Daverley | en | book': {
    genre: 'romance',
    subgenres: ['Literary Romance', 'Grief'],
    year: 2023,
    synopsis: {
      en: 'Will and Rosie meet as teenagers and fall into long late-night phone calls. Over the years that follow, loss, missed chances and other people keep them apart, but they never stop talking.',
    },
    synopsisSource: 'web',
  },
  'Fille de cendre | Ilaria Tuti | fr | book': {
    genre: 'thriller',
    subgenres: ['Polar', 'Thriller'],
    year: 2021,
    synopsis: {
      fr: "Le tueur en série Giacomo Mainardi, incarcéré depuis vingt-sept ans, demande à voir la commissaire Teresa Battaglia : il détient des informations capitales sur une enquête en cours. Mais le secret qui la lie à cet homme risque d'éclater au grand jour.",
    },
    synopsisSource: 'web',
    pageCount: 409,
  },
  'Pablo and Splash | Sheena Dempsey | en | audiobook': {
    subgenres: ["Children's", 'Picture Book'],
    year: 2024,
  },
  'A Dawn of Onyx | Kate Golden | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2023,
    synopsis: {
      en: "Arwen, a healer from a quiet village, is taken prisoner in the Onyx Kingdom while war rages with the Lumerians. She bargains for her family's safety and finds herself drawn to the dark, cold king who holds her fate.",
    },
    synopsisSource: 'web',
  },
  'Storm Breaker | Nisha J. Tuli | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy'],
    year: 2026,
    synopsis: {
      en: 'Poet Graves, daughter of one of the four ruling houses of New Manhattan, is expected to become a society wife. Instead she secretly joins the Storm Guard cadets, who fight the deadly storms that batter the city and killed her brother, and meets a mysterious outsider with secrets of his own.',
    },
    synopsisSource: 'web',
    isbn13: '9781682816684',
    publisher: 'Entangled Publishing, LLC',
  },
  'Amid Clouds and Bones | Ella Fields | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2022,
  },
  'Love and Other Words | Christina Lauren | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Second Chance'],
    year: 2018,
    synopsis: {
      en: 'Macy Sorensen once spent every weekend of her teenage years with Elliot Petropoulos, her best friend and first love, until a tragedy pulled them apart. Eleven years later, now engaged to someone else, she runs into him again and must face what happened between them.',
    },
    synopsisSource: 'knowledge',
  },
  "La Part de l'autre | Éric-Emmanuel Schmitt | fr | book": {
    publisher: 'Albin Michel',
  },
  'Le Réveil | Guy-Roger Duvert | fr | audiobook': {
    subgenres: ['Space opera', 'Exploration'],
    year: 2021,
  },
  'Alchemised | SenLinYu | en | audiobook': {
    subgenres: ['Dark Fantasy', 'Romantasy'],
    year: 2025,
  },
  'Bunny vs Monkey: The Impossible Pig! | Jamie Smart | en | audiobook': {
    genre: 'humor',
    subgenres: ["Children's", 'Comic Adventure'],
  },
  'The Nanny | Lana Ferguson | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Single Dad'],
    year: 2022,
    synopsis: {
      en: "Cassie, who once had a secret career online, applies to be the nanny for widower Aiden Reid's daughter. Aiden recognises her at once, and their attraction grows dangerously fast.",
    },
    synopsisSource: 'web',
  },
  'Les Jeux de Némésis | James S. A. Corey | fr | book': {
    publisher: 'Actes Sud',
  },
  'Glow | Raven Kennedy | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2022,
    synopsis: {
      en: 'The fourth book of the Plated Prisoner. Auren, whose touch turns things to gold, is caught between King Midas and King Rot, and must decide who she can trust as she discovers the full extent of her power.',
    },
    synopsisSource: 'web',
  },
  'Le Carré des indigents | Hugues Pagan | fr | book': {
    publisher: 'Éditions Payot &amp; Rivages',
  },
  'Le Nom du Vent - Seconde partie | Patrick Rothfuss | fr | book': {
    year: 2007,
  },
  "L'Eveil du Léviathan | James S. A. Corey | fr | audiobook": {
    subgenres: ['Space opera', 'Hard science'],
    year: 2011,
  },
  'Mr Miracle | Tom King, Mitch Gerads | fr | comic': {
    publisher: 'Urban comics',
  },
  'La Reine des Ombres, première partie | Sarah J. Maas | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2015,
    synopsis: {
      fr: "Celaena, désormais Aelin Galathynius, revient à Rifthold pour libérer son royaume et se venger de ceux qui l'ont trahie. Entre la guilde des assassins, les rebelles et le roi d'Adarlan, elle doit rassembler ses alliés avant que la guerre n'éclate.",
    },
    synopsisSource: 'knowledge',
  },
  'Carbone & Silicium | Mathieu Bablet | fr | bande-dessinee': {
    genre: 'science-fiction',
    subgenres: ['Robots', 'Intelligence artificielle'],
    year: 2020,
    synopsis: {
      fr: "En 2046, deux intelligences artificielles, Carbone et Silicium, naissent dans les laboratoires d'une multinationale pour s'occuper d'une population vieillissante. Sur plus d'un siècle et demi, leur quête de liberté et d'identité les sépare et les réunit à travers un monde bouleversé par la crise climatique.",
    },
    synopsisSource: 'knowledge',
    isbn13: '9791033511960',
    publisher: 'Ankama',
    pageCount: 267,
  },
  'Les Champs de la Lune | Catherine Dufour | fr | audiobook': {
    subgenres: ['Science-fiction', 'Littérature'],
  },
  'Into the Blue | Emma Brodie | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Family Drama', 'Summer Read'],
    year: 2026,
    synopsis: {
      en: "Cast together in an improvised show during the 2007 writers' strike, AJ and Noah fall for each other on and off screen. Over a decade of fame, fandom, breakups and a secret Noah has been carrying, their love story plays out between Los Angeles, New York and Broadway.",
    },
    synopsisSource: 'web',
    isbn13: '9798217093700',
    publisher: 'Ballantine books',
  },
  'Le Come-back du siècle | Warren Ellis, Darick Robertson | fr | comic': {
    publisher: 'Panini comics',
  },
  'Cursed Fates | Caroline Peckham, Susanne Valenti | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Academy', 'Bully Romance'],
    year: 2021,
    synopsis: {
      fr: "Cinquième tome de Zodiac Academy : la menace de Lionel Acrux et de la reine des Nymphes grandit, et les jumelles Vega doivent faire face à de terribles pertes. Les liens entre elles et les Héritiers sont mis à rude épreuve alors que les étoiles semblent s'acharner contre eux.",
    },
    synopsisSource: 'knowledge',
  },
  'Sound Chef - Votre première recette offerte | auteurs divers | fr | audiobook': {
    subgenres: ['Cuisine', 'Fiction audio'],
  },
  'La Cité des permutants | Greg Egan | fr | book': {
    publisher: "Le Bélial'",
  },
  'Kissed by the Gods | Caty Rogan | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Mythology'],
    year: 2025,
    synopsis: {
      en: "When soldiers come for her brother, Leina's divine fury erupts in a massacre. Instead of being executed, she is taken by Ryot, a gods-blessed warrior, to a brutal military fortress, where her survival depends on learning to ride a winged horse and on hiding the power a goddess gave her.",
    },
    synopsisSource: 'web',
    isbn13: '9781967285020',
    publisher: 'Caty Rogan',
  },
  'Un palais de colère et de brume | Sarah J. Maas | fr | book': {
    publisher: 'LA MARTINIÈRE JEUNESSE',
  },
  'Le débat des dames | Jean-Philippe Jaworski | fr | audiobook': {
    subgenres: ['Fantasy', 'Intrigues politiques'],
    year: 2023,
  },
  'Les Hommes-couleurs | Cloé Korman | fr | book': {
    publisher: 'SEUIL',
  },
  'Between Tides & Thunder | Leena Kazak | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy'],
    year: 2026,
    synopsis: {
      en: 'Princess Mayah, a healer from the frozen kingdom of Tundrayn, is forced into a political marriage in the enemy kingdom of Arbinj. Hiding a forbidden gift and torn between her people, her childhood love and the prince she is bound to, she must choose whom to betray.',
    },
    synopsisSource: 'web',
  },
  'La femme de ménage | Freida McFadden | fr | book': {
    genre: 'thriller',
    subgenres: ['Thriller psychologique', 'Suspense'],
    year: 2022,
    synopsis: {
      fr: 'Tout juste sortie de prison et prête à tout pour un nouveau départ, Millie est engagée comme femme de ménage chez les Winchester, une riche famille de Long Island. Mais Nina, la maîtresse de maison, se montre de plus en plus étrange et cruelle, et Millie comprend que cette maison cache de lourds secrets.',
    },
    synopsisSource: 'knowledge',
  },
  "L'ingénieux hidalgo Don Quichotte de la Manche | Miguel de Cervantes Saavedra | fr | book": {
    genre: 'literary-fiction',
    subgenres: ['Roman picaresque', 'Classique'],
    year: 1605,
    synopsis: {
      en: 'Having read too many tales of chivalry, an ageing gentleman of La Mancha renames himself Don Quixote and sets out as a knight-errant, with the peasant Sancho Panza as his squire. Mistaking windmills for giants and inns for castles, he blunders from one adventure to the next in a world that no longer believes in knights.',
    },
    synopsisSource: 'knowledge',
  },
  "Le Crime de l'hôtel Saint-Florentin | Jean-François Parot | fr | book": {
    publisher: 'Lattès',
  },
  'Pluto | Naoki Urasawa, Osamu Tezuka | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Seinen', 'Robots', 'Polar'],
    year: 2003,
  },
  "Au sud de la frontière, à l'ouest du soleil | Haruki Murakami | fr | book": {
    publisher: 'Belfond',
  },
  'La Guerre du Jour | Peter V. Brett, Claire Kreutzberger | fr | audiobook': {
    subgenres: ['Dark Fantasy', 'Démons'],
    year: 2013,
  },
  'Dans les profondeurs du temps | Adrian Tchaikovsky | fr | audiobook': {
    year: 2019,
  },
  'Seul dans la ville | Warren Ellis, Darick Robertson | fr | comic': {
    publisher: 'Panini comics',
  },
  "Les Courants de l'Espace | Isaac Asimov | fr | audiobook": {
    subgenres: ['Space opera', 'Classique'],
    year: 1952,
  },
  'Dans le berceau du temps | Adrian Tchaikovsky | fr | audiobook': {
    year: 2022,
  },
  'Le livre de recettes de l’anarchiste | Matt Dinniman | fr | audiobook': {
    year: 2021,
  },
  'Heir of Illusion | Madeline Taylor | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy'],
    year: 2025,
    synopsis: {
      en: 'Ivy is a fae assassin bound by a cursed collar to the will of King Baylor. Forced into an alliance with her enemy to find a weapon of great power, she uncovers a dark threat to the kingdom on an isle where nothing is what it seems.',
    },
    synopsisSource: 'web',
  },
  'De la Lune à la Terre | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  "L'axe du loup | Sylvain Tesson | fr | book": {
    subgenres: ['Récit de voyage', 'Aventure'],
    year: 2004,
  },
  'Vows of Blood and Deception | Aria Ashbrook | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy'],
    year: 2026,
    synopsis: {
      en: 'Rose Kultavaris has won the victory that should have restored everything she lost, only to discover that survival brings new dangers. As secrets about her bloodline and her powers come to light, the vows she made threaten to destroy her.',
    },
    synopsisSource: 'web',
    isbn13: '9781916833951',
    publisher: 'Hellhound Press Limited',
  },
  'La Fin de tout | John Scalzi | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2015,
  },
  'The Promise of Happiness | Justin Cartwright | en | book': {
    publisher: 'Bloomsbury Publishing Plc',
  },
  "The Road Trip | Beth O'Leary | en | book": {
    genre: 'romance',
    subgenres: ['Second Chance Romance', 'Road Trip'],
    year: 2021,
    synopsis: {
      en: "Addie and her sister are driving to a friend's wedding in Scotland when their car is hit by one belonging to Dylan, Addie's ex, whom she has not seen in two years. With no other way to get there, they all share the road trip, and the story of how the couple fell apart is slowly revealed.",
    },
    synopsisSource: 'knowledge',
  },
  'Les Trois Lumières | Jean-Pierre Pécau, Damour | fr | bande-dessinee': {
    publisher: 'Delcourt',
    pageCount: 55,
  },
  "La Tour de l'aube | Sarah J. Maas | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2017,
    synopsis: {
      fr: "Chaol Westfall, gravement blessé, se rend sur le continent méridional pour se faire soigner par les guérisseuses de la Torre Cesme, accompagné de Nesryn Faliq. Il espère aussi convaincre le khagan de soutenir la guerre contre Erawan, mais d'anciens secrets l'attendent dans cette terre lointaine.",
    },
    synopsisSource: 'knowledge',
  },
  'Iron & Embers | Helen Scheuerer | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2023,
    synopsis: {
      en: 'Wren, an apprentice healer in the fortress of Thezmarr, dreams of joining the legendary guardians who protect the realm from shadow wraiths. When she secretly enters their trials, she must prove herself against warriors who want her gone, including the brooding Torj.',
    },
    synopsisSource: 'web',
  },
  'Nightshade | Keri Lake | en | audiobook': {
    subgenres: ['Dark Romance', 'Gothic Romance'],
    year: 2023,
  },
  'Honey in the Wound | Jiyoung Han | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Korean Diaspora', 'Family'],
    year: 2026,
    synopsis: {
      en: 'Born in the Korean mountains, the women of one family hide secret powers that help them survive. Through Young-Ja, who loses her family to Japanese soldiers and joins the resistance, the novel spans nearly a century of Korean history under colonial rule, from Manchuria to Seoul and Tokyo.',
    },
    synopsisSource: 'web',
    isbn13: '9781786587312',
    publisher: 'Allen & Unwin Aotearoa New Zealand',
  },
  'Rites of the Starling | Devney Perry | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2025,
  },
  'The Wolf King | Lauren Palphreyman | fr | book': {
    publisher: 'Chatterley',
  },
  'Gogmagog | Jeff Noon, Steve Beard | fr | book': {
    pageCount: 323,
  },
  "La fraternité de l'anneau | J.R.R. Tolkien | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy épique', 'Classique'],
    year: 1954,
  },
  'Blue Sisters | Coco Mellors | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Sisters', 'Family Drama'],
    year: 2024,
    synopsis: {
      en: 'The three Blue sisters, Avery, Bonnie and Lucky, are scattered across New York, London and Paris, a year after the death of their youngest sister, Nicky. When the family apartment is about to be sold, they return to New York and must confront their grief and their own demons.',
    },
    synopsisSource: 'knowledge',
  },
  "Harry Potter à l'école des sorciers | J. K. Rowling | fr | book": {
    publisher: 'Editions Gallimard',
  },
  'La Voix du sang | Anthony Ryan | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dark Fantasy'],
    year: 2011,
  },
  'La guilde des magiciens | Trudi Canavan | fr | audiobook': {
    subgenres: ['Fantasy', 'Magie'],
    year: 2001,
  },
  'Shadow and bone | Leigh Bardugo | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy jeunesse', 'Magie'],
    year: 2012,
  },
  'Dernier combat | Joe Abercrombie | fr | book': {
    pageCount: 877,
  },
  'The Ever Queen | LJ Andrews | en | book': {
    genre: 'romance',
    subgenres: ['Romantasy', 'Fae'],
    year: 2024,
    synopsis: {
      en: 'The sequel to The Ever King. Livie and Erik, the Ever King of the seas, face the curse and the enemies that threaten their kingdoms, while the bond between them is put to the test.',
    },
    synopsisSource: 'web',
    isbn13: '9781039456006',
  },
  'All The Lies | S.T. Abby | en | book': {
    genre: 'thriller',
    subgenres: ['Dark Romance', 'Psychological Thriller'],
    year: 2016,
    synopsis: {
      en: 'The fourth book of the Mindf*ck series. Lana Myers continues her dark quest to avenge her past, while the profiler drawn into her world must decide how far he will follow her.',
    },
    synopsisSource: 'web',
    pageCount: 141,
    publisher: 'Selfpublished',
  },
  'Tomorrow, and Tomorrow, and Tomorrow | Gabrielle Zevin | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Video Games', 'Friendship'],
    year: 2022,
    synopsis: {
      en: 'Sam and Sadie meet as children in a hospital game room in 1987 and reconnect years later as students in Cambridge, Massachusetts. Together they create a hit video game and become stars of the industry, but over three decades their friendship and partnership are tested by success, betrayal and tragedy.',
    },
    synopsisSource: 'knowledge',
  },
  'Grass for His Pillow | Lian Hearn | en | book': {
    publisher: 'Riverhead Trade',
  },
  'Le Vieil homme et la guerre | John Scalzi | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2005,
  },
  'Tuez en paix | Philippe Tome | fr | bande-dessinee': {
    publisher: 'Dupuis',
  },
  'All Systems Red | Martha Wells | en | book': {
    publisher: 'Tor',
  },
  'Harry Potter et la Chambre des secrets | J. K. Rowling | fr | book': {
    publisher: 'Editions Gallimard',
  },
  'Jaded | Ela Lee | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Contemporary Fiction', 'Workplace'],
    year: 2024,
    synopsis: {
      en: 'Jade, a young lawyer in London, has done everything right and achieved the success her parents wanted for her. When a shocking event upends her life, she has to rebuild herself with the help of her friends, in a recovery that is far from linear.',
    },
    synopsisSource: 'web',
  },
  'Holding the Reins | Paisley Hope | en | audiobook': {
    subgenres: ['Small Town Romance', 'Cowboy Romance'],
    year: 2024,
  },
  'Requirements | SunriseCV | en | audiobook': {
    subgenres: ['LitRPG', 'Progression Fantasy'],
  },
  'Revers de fortune | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Un palais de glace et de lumière | Sarah J. Maas | fr | book': {
    publisher: 'La Martinière Jeunesse',
  },
  'Empire of Storms | Sarah J. Maas | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2016,
  },
  'The Unselected Journals of Emma M. Lion | Beth Brower | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Victorian', 'Humor'],
    year: 2023,
    synopsis: {
      en: "London, 1883. Emma M. Lion is back in St. Crispian's when her formidable Aunt Eugenia orders her into the social Season to help her cousin Arabella find a husband, while her eccentric cousin Archibald keeps scheming to sabotage her studious, independent life.",
    },
    synopsisSource: 'web',
    isbn13: '9781957492018',
    pageCount: 314,
    publisher: 'Rhysdon Press',
    coverUrl: 'https://covers.openlibrary.org/b/id/14825246-L.jpg',
  },
  'Metal Slinger | Rachel Schneider | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2022,
  },
  'Le 46e État | Xavier Dorison, Fabien Nury | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'La mort immortelle | Liu Cixin | fr | audiobook': {
    subgenres: ['Hard science', 'Space opera'],
    year: 2010,
  },
  'Fondation | Isaac Asimov | fr | book': {
    publisher: 'Denoël',
  },
  'La Terre promise | Denis Bajram | fr | bande-dessinee': {
    publisher: 'Casterman',
  },
  'A Dance of Lies | Brittney Arena | en | audiobook': {
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2024,
  },
  'Enchantra | Kaylie Smith | fr | book': {
    publisher: 'Addictasy',
  },
  'La novice | Trudi Canavan | fr | audiobook': {
    subgenres: ['Fantasy', 'Magie'],
    year: 2002,
  },
  'Des fleurs pour Algernon | Daniel Keyes | fr | book': {
    subgenres: ['Classique', 'Psychologique'],
    year: 1966,
  },
  'Les épreuves de Cydaria | SunriseCV, Antoine Pinchot | fr | audiobook': {
    year: 2022,
  },
  'Jane Eyre | Charlotte Brontë | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Roman gothique', 'Classique'],
    year: 1847,
  },
  "Harry Potter et l'Ordre du Phénix | J. K. Rowling | fr | book": {
    publisher: 'Gallimard',
  },
  'City of Souls and Sinners | Kayla Edwards | en | audiobook': {
    subgenres: ['Paranormal Romance', 'Dark Fantasy'],
    year: 2024,
  },
  'Orbital | Samantha Harvey | en | book': {
    genre: 'science-fiction',
    subgenres: ['Literary Fiction', 'Space'],
    year: 2023,
    synopsis: {
      en: 'Six astronauts aboard the International Space Station circle the Earth sixteen times in a single day. Through their observations, memories and small routines, the novel becomes a meditation on our planet, on time and on what it means to be human.',
    },
    synopsisSource: 'knowledge',
  },
  'Immortels. Une aventure de LitRPG | SunriseCV | fr | book': {
    year: 2021,
  },
  'Player One | Ernest Cline | fr | book': {
    publisher: 'MICHEL LAFON',
  },
  'Shibumi | Trevanian | fr | audiobook': {
    subgenres: ["Thriller d'espionnage", 'Classique'],
    year: 1979,
  },
  "L'Organisation | Tarek, Vincent Pompetti | fr | bande-dessinee": {
    publisher: 'EP éditions',
  },
  'The Takeover | T L Swan | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Workplace Romance'],
    year: 2021,
    synopsis: {
      en: "Claire Anderson fights to save her family's company from the Miles Media takeover led by the ruthless Tristan Miles. The rivalry between them quickly becomes an attraction that neither can afford.",
    },
    synopsisSource: 'web',
    isbn13: '9781799759102',
    publisher: 'Brilliance Audio',
  },
  'Pandore abusée | Peter F. Hamilton | fr | audiobook': {
    subgenres: ['Space opera'],
    year: 2004,
  },
  'The Traitor Queen | Danielle L. Jensen | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2019,
    synopsis: {
      en: "Lara, queen of the Bridge Kingdom, must flee after betraying her husband Aren, then return to fight for the kingdom she has come to love. As her homeland's armies threaten Ithicana, she must win back her husband's trust and her people's loyalty.",
    },
    synopsisSource: 'knowledge',
  },
  'Glow of the Everflame | Penn Cole | fr | book': {
    publisher: 'Calix',
  },
  'Elon Musk | Ashlee Vance | en | audiobook': {
    subgenres: ['Biography', 'Technology'],
    year: 2015,
  },
  "Trois filles d'Ève | Elif Shafak | fr | book": {
    genre: 'literary-fiction',
    subgenres: ['Littérature turque', 'Religion'],
    year: 2016,
    synopsis: {
      fr: "Peri, une femme de la bourgeoisie d'Istanbul, se fait agresser alors qu'elle se rend à un dîner, et une photographie tombée de son sac fait resurgir son passé. Étudiante à Oxford, elle s'était liée à deux amies, la Pécheresse et la Croyante, et à un professeur charismatique dont le cours sur Dieu a bouleversé sa vie.",
    },
    synopsisSource: 'knowledge',
  },
  'Forget Me Not | Julie Soto | en | book': {
    genre: 'romance',
    subgenres: ['Second Chance Romance', 'Wedding'],
    year: 2023,
    synopsis: {
      en: 'Ama Torres, a Sacramento wedding planner who does not believe in marriage, must work on a celebrity wedding with the florist Elliot, her ex. Between the present-day preparations and flashbacks to their past, they discover that some things can survive a complete catastrophe.',
    },
    synopsisSource: 'web',
  },
  'Golden Son | Pierce Brown | en | audiobook': {
    subgenres: ['Space Opera', 'Military Science Fiction'],
    year: 2015,
  },
  'The Ministry of Time | Kaliane Bradley | en | book': {
    genre: 'science-fiction',
    subgenres: ['Time Travel', 'Romance'],
    year: 2024,
    synopsis: {
      en: "A young civil servant in a secret British ministry is assigned to live with and look after Commander Graham Gore, an officer from the doomed 1845 Franklin expedition brought into the twenty-first century by time travel. As their unlikely relationship turns to love, she begins to suspect the ministry's true intentions.",
    },
    synopsisSource: 'knowledge',
  },
  'The Tempest Blade | Danielle L. Jensen | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2026,
    synopsis: {
      en: "The final book of the Bridge Kingdom. Ahnna flees into the wilderness, hunted by James, who wants revenge for his father's death. As the passion they once shared reignites, they discover that their real enemy is the masterminds manipulating them both, while all the nations north and south of the bridge head for war.",
    },
    synopsisSource: 'web',
    isbn13: '9781405968959',
  },
  'Les amants du Spoutnik | Haruki Murakami | fr | book': {
    publisher: 'Belfond',
  },
  'Solo | Oscar Martín | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'The Soulmate Equation | Christina Lauren | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'STEM Romance'],
    year: 2021,
    synopsis: {
      en: 'Jess Davis, a statistician and single mother, takes a DNA-based matchmaking test and is paired with Dr River Peña, the brilliant and grumpy scientist who founded the company. The highest match ever recorded forces them to spend time together, and the science may be right after all.',
    },
    synopsisSource: 'knowledge',
  },
  'The Hating Game | Sally Thorne | en | book': {
    genre: 'romance',
    subgenres: ['Enemies to Lovers', 'Workplace Romance'],
    year: 2016,
    synopsis: {
      en: 'Lucy Hutton and Joshua Templeman are executive assistants to the co-CEOs of a publishing company and loathe each other. When a promotion puts them in direct competition, their games of one-upmanship reveal that the line between hate and love is thinner than they thought.',
    },
    synopsisSource: 'knowledge',
  },
  'Redeeming 6 | Chloe Walsh | fr | book': {
    genre: 'romance',
    subgenres: ['New Adult', 'Romance sportive'],
    year: 2023,
  },
  'Quicksilver | Callie Hart | en | audiobook': {
    subgenres: ['Romantasy', 'Fae'],
    year: 2024,
  },
  'Du côté de chez Swann | Marcel Proust | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Modernisme', 'Classique'],
    year: 1913,
  },
  'Business Casual | B.K. Borison | en | book': {
    genre: 'romance',
    subgenres: ['Workplace Romance', 'Grumpy Sunshine'],
    year: 2024,
    synopsis: {
      en: 'The final book of the Lovelight series. Charlie Milford, a corporate man who cannot resist a bet, ends up in the small town of Inglewild in close quarters with a tattoo artist, surrounded by nosy neighbours and a duckling.',
    },
    synopsisSource: 'web',
  },
  'Crown Me Dead | Liv Zander | en | book': {
    genre: 'romance',
    subgenres: ['Dark Romance', 'Fantasy Romance'],
    year: 2026,
    synopsis: {
      en: "Elara, a gravedigger's daughter, buries the dead for a living while her younger brother shows the first signs of a deadly rot. In a realm where the Heartstring Crown demands the blood of a queen to keep the pestilence at bay, she is drawn into a dark bargain with Vale.",
    },
    synopsisSource: 'web',
    isbn13: '9781955871143',
    publisher: 'Ink Heart Publishing',
  },
  'Indaria | SunriseCV | en | audiobook': {
    subgenres: ['LitRPG', 'Progression Fantasy'],
  },
  'Wandering Souls | Cecile Pin | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Refugees', 'Vietnamese Diaspora'],
    year: 2023,
    synopsis: {
      en: 'After the Vietnam War, Anh and her two younger brothers flee Vietnam by boat and are the only survivors of their family to reach a refugee camp in Hong Kong, before being resettled in Britain. As they build new lives, Anh carries the weight of the loss and the responsibility of raising her siblings.',
    },
    synopsisSource: 'knowledge',
  },
  'Morning Star | Pierce Brown | en | audiobook': {
    subgenres: ['Space Opera', 'Military Science Fiction'],
    year: 2016,
  },
  'Disruption | Stéphane Mallard | fr | audiobook': {
    subgenres: ['Transformation numérique', 'Futurologie'],
    year: 2018,
  },
  'Lives Like Mine | Eva Verde | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family', 'Identity'],
    year: 2021,
    synopsis: {
      en: 'Monica, a mixed-race mother of three, is married to a man who will not stand up to his prejudiced family. When Joe, a flirtatious parent on the school run, enters her life, their friendship pushes her to confront a past of secrets and family estrangement.',
    },
    synopsisSource: 'web',
    isbn13: '9781398502840',
    publisher: 'Simon & Schuster, Limited',
  },
  'Amy & Isabelle | Elizabeth Strout | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Mother and Daughter', 'Small Town'],
    year: 1998,
    synopsis: {
      en: "In a small mill town in Maine, single mother Isabelle Goodrow and her sixteen-year-old daughter Amy live a quiet, guarded life until Amy's affair with her maths teacher comes to light. The scandal forces both women to confront the secrets and shame that have shaped their relationship.",
    },
    synopsisSource: 'knowledge',
  },
  'Crown of Midnight | Sarah J. Maas | en | audiobook': {
    subgenres: ['Epic Fantasy', 'Assassins'],
    year: 2013,
  },
  "The Butcher's Masquerade | Matt Dinniman | en | audiobook": {
    year: 2022,
  },
  'Terre errante | Liu Cixin | fr | audiobook': {
    subgenres: ['Hard science', 'Nouvelles'],
    year: 2000,
  },
  'Le Salut, 1944-1946 | Charles de Gaulle | fr | book': {
    publisher: 'Pocket',
  },
  'Diskø | Mo Malø | fr | book': {
    publisher: 'POINTS',
  },
  'Pars vite et reviens tard | Fred Vargas | fr | book': {
    publisher: 'Viviane Hamy',
  },
  'Le Prince | Nicolas Machiavel | fr | book': {
    genre: 'essay',
    subgenres: ['Philosophie politique', 'Classique'],
    year: 1532,
  },
  'Le tournoi des preux | Jean-Philippe Jaworski | fr | audiobook': {
    subgenres: ['Fantasy', 'Intrigues politiques'],
    year: 2022,
  },
  'Great Big Beautiful Life | Emily Henry | en | book': {
    genre: 'romance',
    subgenres: ['Literary Romance', 'Writers'],
    year: 2025,
    synopsis: {
      en: "Two writers, Alice and Hayden, compete to tell the life story of a reclusive heiress who has kept her secrets for decades. Spending a month on a small island in Georgia with her, they find themselves drawn to each other as the old woman's story unfolds.",
    },
    synopsisSource: 'knowledge',
  },
  'Tower of Dawn | Sarah J. Maas | en | audiobook': {
    subgenres: ['Epic Fantasy', 'Romantasy'],
    year: 2017,
  },
  'La Cour des hiboux | Scott Snyder, Greg Capullo | fr | comic': {
    publisher: 'Urban Comics',
  },
  "L'Éveil du Léviathan | James S. A. Corey | fr | book": {
    publisher: 'Actes Sud',
  },
  'La Route du diable | Franck Thilliez | fr | audiobook': {
    subgenres: ['Thriller psychologique', 'Mise en abyme'],
    year: 2024,
  },
  "Le conte de l'assassin | Jean-Philippe Jaworski | fr | audiobook": {
    subgenres: ['Fantasy', 'Intrigues politiques'],
    year: 2023,
  },
  'We Who Will Die | Stacia Stark | en | audiobook': {
    subgenres: ['Romantasy', 'Gladiators'],
    year: 2024,
  },
  'Luna incognita | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee': {
    publisher: 'DELCOURT',
  },
  'La Dame des Corbeaux | Anthony Ryan | fr | audiobook': {
    subgenres: ['Fantasy épique', 'Dark Fantasy'],
  },
  'You, With a View | Jessica Joyce | en | book': {
    genre: 'romance',
    subgenres: ['Road Trip Romance', 'Second Chance'],
    year: 2023,
    synopsis: {
      en: 'Noelle and Theo were high-school rivals and almost something more. Years later, they are thrown together on a road trip to recreate the journey her grandmother took decades ago, and the old feelings come back.',
    },
    synopsisSource: 'web',
  },
  "Spark of the Everflame: The Kindred's Curse Saga, Book One | Penn Cole | en | book": {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2023,
    synopsis: {
      en: 'Diem Bellator is a healer in a world ruled by the god-like Descended. When her mother disappears and a rebellion rises against the rulers, she is drawn to a mysterious Descended prince and must choose between the crown and the rebels.',
    },
    synopsisSource: 'web',
  },
  'Magnolia Parks | Jessa Hastings | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Second Chance'],
    year: 2021,
    synopsis: {
      en: 'Magnolia Parks, a London socialite, and BJ Ballentine have loved each other since they were children, yet their on-again, off-again relationship keeps breaking apart. Years of betrayals and second chances follow them through their glamorous, complicated circle.',
    },
    synopsisSource: 'web',
    isbn13: '9781398725003',
    publisher: 'Orion Publishing Group, Limited',
  },
  'Mistakes Were Made | Lucy Score | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Romantic Comedy'],
    year: 2024,
    synopsis: {
      en: "Literary agent Zoey Moody loses her job and her home in Manhattan and follows her last client to the small town of Story Lake. Working as the town's publicist and living above Gage Bishop's law office, she falls for a man who wants the commitment she does not think she can give.",
    },
    synopsisSource: 'web',
    isbn13: '9781399726979',
    publisher: 'Hachette Aotearoa New Zealand',
  },
  'Vide qui songe | Peter F. Hamilton | fr | audiobook': {
    subgenres: ['Space opera'],
    year: 2007,
  },
  'Profil perdu | Hugues Pagan | fr | book': {
    publisher: 'Éditions Payot &amp; Rivages',
  },
  'Century Club | Xavier Dorison, Fabien Nury | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'La Dernière colonie | John Scalzi | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2007,
  },
  'On the Road | Jack Kerouac | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Beat Generation', 'Road Novel', 'Classic'],
    year: 1957,
    synopsis: {
      en: 'Sal Paradise, a young writer in New York, sets off across America with his reckless friend Dean Moriarty. Over several trips from coast to coast and down to Mexico, they chase jazz, freedom and experience in the restless years after the Second World War.',
    },
    synopsisSource: 'knowledge',
    pageCount: 310,
    publisher: 'The New American Library',
  },
  'Great Expectations | Charles Dickens | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Classic'],
    year: 1861,
    synopsis: {
      en: 'Pip, an orphan raised by his sister and her blacksmith husband in the Kent marshes, receives a fortune from an unknown benefactor and is sent to London to become a gentleman. His rise exposes him to snobbery, love for the cold Estella and, finally, the truth about where his great expectations came from.',
    },
    synopsisSource: 'knowledge',
    coverUrl: 'https://covers.openlibrary.org/b/id/13322313-L.jpg',
  },
  'Terra | Julien Centaure | fr | book': {
    publisher: 'Inanna éditions',
  },
  'Phantasma | Kaylie Smith | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2023,
    synopsis: {
      en: "Ophelia Grimm enters Phantasma, a deadly competition held in a haunted manor where the winner earns a wish, hoping to save her sister and escape her family's curse. Guided by Blackwell, a charming and mysterious ghost, she must survive nine levels of horrors while resisting her growing attraction to him.",
    },
    synopsisSource: 'knowledge',
  },
  'Throne of Glass | Sarah J. Maas | en | audiobook': {
    subgenres: ['Epic Fantasy', 'Assassins'],
    year: 2012,
  },
  'Les Furtifs | Alain Damasio | fr | book': {
    publisher: 'Educa Books',
  },
  'Overwatch | Matt Burns | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
  },
  'In the Veins of the Drowning | Kalie Cassidy | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Sirens'],
    year: 2025,
    synopsis: {
      en: "Imogen, a Siren who hides what she is in a kingdom that hunts her kind, is promised in an arranged marriage to Captain Evander Ianto, Nemea's most loyal Siren hunter. She soon suspects that her husband-to-be is hiding secrets of his own.",
    },
    synopsisSource: 'web',
  },
  'Heavenly Bodies | Imani Erriu | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Celestial Fantasy'],
    year: 2022,
  },
  'Web of Vows and Vengeance | Aria Ashbrook | en | audiobook': {
    subgenres: ['Romantasy'],
    year: 2026,
  },
  'The Wolf King | Lauren Palphreyman | en | book': {
    genre: 'romance',
    subgenres: ['Paranormal Romance', 'Shifters'],
    year: 2024,
    synopsis: {
      en: "As war breaks out between humans and werewolves, Princess Aurora's political marriage is upended when she is kidnapped by Callum, an alpha of the northern wolf clans. Taken to the Wolf King's stronghold, she is torn between duty to her kingdom and desire for her captor.",
    },
    synopsisSource: 'web',
  },
  'Savor It | Tarah DeWitt | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Road Trip'],
    year: 2024,
    synopsis: {
      en: "Sage Byrd, a high-school teacher and hobby farmer in the small coastal town of Spunes, Oregon, strikes a deal with Fisher, a burned-out chef from the big city. As they prepare for the town's festival competition, the arrangement turns into something more.",
    },
    synopsisSource: 'web',
  },
  'Overwatch | Micky Neilson | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
    year: 2018,
    pageCount: 12,
  },
  'La Voie des ombres | Brent Weeks | fr | audiobook': {
    subgenres: ['Dark Fantasy', 'Assassins'],
    year: 2008,
  },
  'Miami | Fabien Nury | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'Six of crows | Leigh Bardugo | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Casse', 'Jeune adulte'],
    year: 2015,
  },
  'I Love You, I Love You, I Love You | Laura Dockrill | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Love Story', 'Mental Health'],
    year: 2024,
    synopsis: {
      en: 'Ella, a romantic young poet, and Lowe meet as teenagers around the year 2000. Over fifteen years of friendship, near misses and other relationships, Ella must finally face her feelings for him.',
    },
    synopsisSource: 'web',
    isbn13: '9780008586911',
    pageCount: 358,
    publisher: 'HarperCollins Publishers Limited',
  },
  'Un ange trépasse | Philippe Tome | fr | bande-dessinee': {
    publisher: 'Dupuis',
  },
  'Théâtre complet | Jean Racine | fr | book': {
    genre: 'drama',
    subgenres: ['Tragédie classique', 'Théâtre'],
    year: 1844,
    synopsis: {
      en: 'The complete plays of Jean Racine, from Andromaque and Britannicus to Bérénice and Phèdre: tragedies of passion, power and fate that crown French classical theatre of the seventeenth century.',
    },
    synopsisSource: 'knowledge',
  },
  'La Chute de Babylone | Xavier Dorison, Fabien Nury | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'System Collapse | Martha Wells | en | book': {
    publisher: 'Tordotcom',
  },
  'Rain of Shadows and Endings | Melissa Roehrich | en | audiobook': {
    subgenres: ['Romantasy', 'Fae'],
    year: 2021,
  },
  'This Monster of Mine | Shalini Abeysekara | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2025,
    synopsis: {
      en: 'Sarai returns to the scene of the crime that nearly killed her, bent on vengeance, as a Petitor, a prosecutor who can magically detect lies. Assigned to work with Tetrarch Kadra, she finds the murder investigation turning into a political conspiracy and a forbidden attraction.',
    },
    synopsisSource: 'web',
  },
  'La cause des enfants | Françoise Dolto | fr | book': {
    pageCount: 637,
  },
  'Brilliance of the Moon | Lian Hearn | en | book': {
    publisher: 'Riverhead Trade',
  },
  'Pavillon noir ! | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Spark of the Everflame | Penn Cole | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2023,
    synopsis: {
      en: 'Diem Bellator is a healer in a world ruled by the god-like Descended. When her mother disappears and a rebellion rises against the rulers, she is drawn to a mysterious Descended prince and must choose between the crown and the rebels.',
    },
    synopsisSource: 'web',
    pageCount: 416,
    publisher: 'Atria Books',
  },
  'Gagner la guerre | Jean-Philippe Jaworski | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Roman picaresque', 'Intrigues politiques'],
    year: 2009,
    synopsis: {
      fr: "Don Benvenuto Gesufal, assassin au service du podestat Leonide Ducatore, raconte comment il a contribué à la victoire de la République de Ciudalia sur le Sublime Souverain. Mais au lendemain de la guerre, les intrigues politiques s'emballent et Benvenuto se retrouve au cœur de manœuvres qui le dépassent.",
    },
    synopsisSource: 'knowledge',
    isbn13: '9782070464272',
    pageCount: 992,
    publisher: 'GALLIMARD',
  },
  "La Pourpre et l'or | Jean Dufaux, Philippe Delaby | fr | bande-dessinee": {
    publisher: 'Dargaud',
  },
  'The Burgess Boys | Elizabeth Strout | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Family Drama', 'Siblings'],
    year: 2013,
    synopsis: {
      en: "Jim and Bob Burgess, lawyers in New York, are called back to their hometown in Maine when their sister's son is arrested for a hate crime against the Somali community. The crisis reopens old wounds and a childhood accident that has shaped the siblings' lives.",
    },
    synopsisSource: 'knowledge',
  },
  'La cité corrompue | Leigh Bardugo | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Casse', 'Jeune adulte'],
    year: 2016,
  },
  'Anathema | Keri Lake | en | audiobook': {
    subgenres: ['Dark Romance', 'Gothic Horror'],
    year: 2023,
  },
  'Prélude à Fondation | Isaac Asimov | fr | book': {
    publisher: 'Pocket',
  },
  'Ready or Not | Cara Bastone | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'Pregnancy'],
    year: 2024,
    synopsis: {
      en: "Eve, a young woman in Brooklyn, becomes pregnant after a one-night stand. As she works out what comes next, Shep, her best friend's brother, steps in to help, and she discovers that family and love can arrive when you least expect them.",
    },
    synopsisSource: 'web',
    isbn13: '9780593595718',
    publisher: 'Random House Publishing Group',
  },
  'The Risk | S.T. Abby | en | book': {
    genre: 'thriller',
    subgenres: ['Dark Romance', 'Psychological Thriller'],
    year: 2016,
    synopsis: {
      en: 'The first book of the Mindf*ck series. Lana Myers, a woman with a hidden past, leads a double life devoted to revenge on the men who wronged her. When she falls for Logan Bennett, an FBI profiler, their relationship threatens both her mission and his investigation.',
    },
    synopsisSource: 'web',
  },
  "La Tragédie de l'Orque | Pierre Raufast | fr | audiobook": {
    subgenres: ['Science-fiction', 'Humour'],
  },
  "L'Héritier | Pierre Pevel | fr | audiobook": {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2015,
  },
  'Fundamentally | Nussaibah Younis | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Dark Comedy', 'Contemporary Fiction'],
    year: 2024,
    synopsis: {
      en: 'Nadia Khan, a British academic whose life is falling apart, takes a job with the United Nations in Iraq to rehabilitate women returning from ISIS. When she becomes close to Sara, a teenage girl desperate to escape the camp, she begins to bend the rules, with unexpected consequences.',
    },
    synopsisSource: 'knowledge',
  },
  'Dans la toile du temps | Adrian Tchaikovsky | fr | audiobook': {
    year: 2015,
  },
  'The Lessons | Naomi Alderman | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Spirituality'],
    year: 2010,
    synopsis: {
      en: "In Oxford, shy student James is drawn into the circle of charismatic, wealthy Mark Winters and his crumbling house. Over the following years, their friendship and Mark's self-destruction shape James's life.",
    },
    synopsisSource: 'web',
  },
  'Into the Fading Twilight | Catherine Cowles | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Suspense', 'Small Town Romance'],
    synopsis: {
      en: 'Four months after Forest Service investigator Kol Archer found her chained to a tree after more than a year in captivity, Nova Monroe is trying to rebuild her life in Starlight Grove. Living under the same roof as Kol, a single father, she grows closer to him, while someone makes it clear that the danger from her past is not over.',
    },
    synopsisSource: 'web',
    isbn13: '9781911746317',
    publisher: 'Penguin Random House NZ',
  },
  'Writers & Lovers | Lily King | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Writers'],
    year: 2020,
    synopsis: {
      en: 'In 1997, Casey Peabody, thirty-one and grieving her mother, waits tables in Cambridge, Massachusetts, while working on the novel she has been writing for six years. Torn between two very different men and her own ambitions, she fights to hold on to her creative life.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9781529033137',
    pageCount: 288,
    publisher: 'Picador',
  },
  'Milk Teeth | Jessica Andrews | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'Body Image'],
    year: 2022,
    synopsis: {
      en: 'A young woman from the north-east of England moves between London, Barcelona and Paris, trying to decide what her adult life should look like. Through meals, bodies and desire, she learns to feel deserving of love and care despite a childhood shaped by hunger and an absent father.',
    },
    synopsisSource: 'web',
    isbn13: '9781473682825',
    publisher: 'Taylor & Francis Group',
  },
  'Les Princes du Djebel | Fabien Bedouel | fr | bande-dessinee': {
    publisher: '12 bis',
  },
  'Les Grandes espérances | Charles Dickens | fr | book': {
    genre: 'literary-fiction',
    subgenres: ["Roman d'apprentissage", 'Classique'],
    year: 1861,
  },
  'Fangs | K. L. Speer | en | book': {
    genre: 'horror',
    year: 2024,
    synopsis: {
      en: 'The second book of the Bones series. Twelve years after fleeing a devastating crime scene, Ember Cutler, now known as Bones, is abducted at gunpoint by her older brother Wolf and his bounty hunters. Held captive, she must reconcile who she was with who she has become, while the gods take notice of her power.',
    },
    synopsisSource: 'web',
    isbn13: '9798989744046',
    publisher: 'K.L. Speer',
  },
  'Le Mystère de la femme-araignée | Wilfrid Lupano, Paul Salomone | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Le royaume de cendres | Sarah J. Maas | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2018,
    synopsis: {
      fr: "Dernier tome de la saga : Aelin est retenue prisonnière par la reine Maeve tandis que ses alliés tentent de tenir face aux armées d'Erawan. Dispersés aux quatre coins du continent, ils doivent unir leurs forces pour une ultime bataille qui décidera du sort d'Erilea.",
    },
    synopsisSource: 'knowledge',
  },
  'Mort sur le Nil | Agatha Christie | fr | book': {
    publisher: 'Livre de Poche',
  },
  "L'Assassineuse | Sarah J. Maas | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Assassins', 'Jeune adulte'],
    year: 2012,
  },
  'Chasseurs de chimères | Alain Ayroles, Jean-Luc Masbou | fr | bande-dessinee': {
    publisher: 'DELCOURT',
  },
  'Chroniques de Jérusalem | Guy Delisle | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Powerful | Lauren Roberts | fr | book': {
    publisher: 'Olympe',
  },
  'Saving 6 | Chloe Walsh | fr | book': {
    publisher: 'Chatterley',
  },
  'Ma révérence | Wilfrid Lupano, Rodguen | fr | bande-dessinee': {
    publisher: 'DELCOURT',
  },
  "La Chute de l'étoile | Claudia Gray | fr | audiobook": {
    subgenres: ['Star Wars', 'Space opera'],
    year: 2022,
  },
  'Fearful | Lauren Roberts | fr | book': {
    publisher: 'Éditions Gallimard',
  },
  '20th Century Boy | Naoki Urasawa | fr | manga': {
    publisher: 'Kana',
  },
  'In Her Own League | Liz Tomforde | en | audiobook': {
    subgenres: ['Sports Romance', 'Single Dad'],
    year: 2023,
  },
  'Red Rising | Pierce Brown | en | audiobook': {
    subgenres: ['Space Opera', 'Dystopia'],
    year: 2014,
  },
  'Little Deaths | Emma Flint | en | book': {
    genre: 'thriller',
    subgenres: ['Historical Crime', 'Psychological Thriller'],
    year: 2017,
    synopsis: {
      en: 'In 1965 in Queens, New York, Ruth Malone wakes to find her two young children missing; soon they are found dead. A single mother judged for her lifestyle, she becomes the prime suspect, while a young reporter becomes obsessed with the case and with proving her innocence.',
    },
    synopsisSource: 'knowledge',
  },
  'King of Scars | Leigh Bardugo | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Jeune adulte'],
    year: 2019,
  },
  'Le silence | Dennis Lehane | fr | book': {
    publisher: 'Éditions Gallmeister',
  },
  'Le Démon dans ma peau | Jim Thompson | fr | book': {
    publisher: 'Gallimard',
  },
  "L'Homme qui n'aimait pas les armes à feu | Wilfrid Lupano, Paul Salomone | fr | bande-dessinee":
    {
      publisher: 'Delcourt',
    },
  'Chroniques diplomatiques | Abel Lanzac | fr | bande-dessinee': {
    publisher: 'Dargaud',
  },
  'Rebel Witch | Kristen Ciccarelli | fr | book': {
    publisher: 'Pocket Jeunesse',
  },
  'Kingdom of Claw | Demi Winters | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2025,
    synopsis: {
      en: 'The second book of the Ashen series. Silla, who has learned she is the lost princess Eisa Volsik, flees north with Rey Galtung, a mercenary secretly working for the rebels, and confronts the magic awakening inside her. Her sister Saga, a captive at Askaborg Castle, schemes against Queen Signe from within.',
    },
    synopsisSource: 'web',
  },
  'Le règne des loups | Leigh Bardugo | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy', 'Jeune adulte'],
    year: 2021,
  },
  'Reckless | Elsie Silver | en | audiobook': {
    subgenres: ['Sports Romance', 'Cowboy Romance'],
    year: 2023,
  },
  'Le Cœur et le sang | Oscar Martín | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Tempest of Wrath and Vengeance | Melissa Roehrich | en | audiobook': {
    subgenres: ['Romantasy', 'Fae'],
    year: 2023,
  },
  'Mile High | Liz Tomforde | en | audiobook': {
    subgenres: ['Sports Romance', 'Workplace Romance'],
    year: 2023,
  },
  'Days at the Morisaki Bookshop | Satoshi Yagisawa | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Japanese Literature', 'Books and Bookshops'],
    year: 2009,
    synopsis: {
      en: "After a painful breakup, twenty-five-year-old Takako accepts her eccentric uncle Satoru's offer to live above his second-hand bookshop in Jimbocho, Tokyo's book district. Among the dusty shelves and their regulars, she rediscovers a love of reading and a new way of looking at life.",
    },
    synopsisSource: 'knowledge',
  },
  'Seven Days in June | Tia Williams | en | book': {
    genre: 'romance',
    subgenres: ['Second Chance Romance', 'Literary Romance'],
    year: 2021,
    synopsis: {
      en: 'Eva Mercy, a single mother and bestselling erotic novelist, meets Shane Hall, a reclusive literary star, at a panel in New York. Fifteen years earlier, they shared an intense week of love as teenagers, and the seven days that follow force them to confront what happened back then.',
    },
    synopsisSource: 'knowledge',
  },
  'Les Métamorphoses | Publius Ovidius Naso Ovide | fr | book': {
    genre: 'poetry',
    subgenres: ['Mythologie', 'Classique'],
  },
  'Les secrets de la femme de ménage | Freida McFadden | fr | book': {
    genre: 'thriller',
    subgenres: ['Thriller psychologique', 'Suspense'],
    year: 2023,
    synopsis: {
      fr: "Millie travaille désormais comme femme de ménage chez un couple d'un immeuble chic de Manhattan, où l'épouse ne quitte jamais la chambre d'amis. Fidèle à elle-même, elle soupçonne vite que quelque chose ne tourne pas rond et décide de découvrir ce qui se cache derrière cette porte.",
    },
    synopsisSource: 'knowledge',
  },
  'Le Roi maudit et la Couronne sanglante | Carissa Broadbent | fr | book': {
    publisher: 'Lost kingdom',
  },
  'Fourth Wing | Rebecca Yarros | fr | book': {
    publisher: 'Hugo roman',
  },
  'Caïn et Abel | Denis Bajram | fr | book': {
    publisher: 'Soleil Productions',
  },
  'Silver & Smoke | Helen Scheuerer | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2025,
    synopsis: {
      en: 'The third book of the Ashes of Thezmarr. Wren is caught in a forced betrothal to Lord Darian Devereux, whose army could help her take back her kingdom from the usurper Silas, while her heart still belongs to Torj Elderbrock, her soul-bonded Warsword, slowly succumbing to a poison in his veins.',
    },
    synopsisSource: 'web',
  },
  'The Bridge Kingdom | Danielle L. Jensen | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Political Intrigue'],
    year: 2018,
    synopsis: {
      en: 'Princess Lara has been trained since childhood to infiltrate the Bridge Kingdom of Ithicana and bring it down. Married to its king Aren as part of a treaty, she sets about uncovering its defences, but the more she learns about Ithicana and its king, the more her loyalties waver.',
    },
    synopsisSource: 'knowledge',
    pageCount: 354,
  },
  'Le Puits des abîmes | Xavier Dorison, Christophe Bec | fr | bande-dessinee': {
    publisher: 'Les Humanoïdes Associés',
  },
  'A Stage Set for Villains | Shannon J. Spann | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2025,
  },
  "L'homme noir | Robin Hobb | fr | audiobook": {
    subgenres: ['Fantasy épique', 'Dragons'],
    year: 2008,
  },
  'Onyx Storm | Rebecca Yarros | fr | book': {
    publisher: 'Hugo Poche',
  },
  'Fondation et Empire | Isaac Asimov | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Space opera', 'Classique'],
    year: 1952,
    synopsis: {
      fr: "L'Empire galactique s'effondre et la Fondation, créée par Hari Seldon pour abréger l'âge de barbarie, affronte ses premières grandes menaces. Mais l'apparition du Mulet, un mutant capable de manipuler les émotions, échappe à toutes les prévisions de la psychohistoire.",
    },
    synopsisSource: 'knowledge',
  },
  "Les Marguerites de l'hiver | Xavier Dorison | fr | bande-dessinee": {
    publisher: 'CASTERMAN',
  },
  'Scarlet Angel | S.T. Abby | en | book': {
    genre: 'thriller',
    subgenres: ['Dark Romance', 'Psychological Thriller'],
    year: 2015,
    synopsis: {
      en: 'The third book of the Mindf*ck series. Lana Myers, a killer torn between her darkest instincts and her longing for love and redemption, walks a tightrope between her calculated revenge and Logan Bennett, as her secrets threaten to come out.',
    },
    synopsisSource: 'web',
  },
  'La Main droite de la mort | Mike Mignola | fr | comic': {
    publisher: 'DELCOURT',
  },
  'Le Déchronologue | Stéphane Beauverger | fr | audiobook': {
    subgenres: ['Science-fiction', 'Piraterie', 'Voyage dans le temps'],
    year: 2009,
  },
  "L'ombre portée | Hugues Pagan | fr | book": {
    publisher: 'Éditions Payot &amp; Rivages',
  },
  'A Court of Thorns and Roses | Sarah J. Maas | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Fae', 'Retelling'],
    year: 2015,
    synopsis: {
      en: 'Nineteen-year-old huntress Feyre kills a wolf in the woods to feed her family, and a fearsome faerie creature arrives to demand retribution. Taken to the magical land of Prythian, she discovers that her captor, the High Lord Tamlin, hides a curse that threatens his whole world.',
    },
    synopsisSource: 'knowledge',
    isbn13: '9781635575569',
    pageCount: 451,
    publisher: 'Bloomsbury Publishing',
  },
  'Starside | Alex Aster | en | audiobook': {
    subgenres: ['Romantasy', 'Space Fantasy'],
    year: 2025,
  },
  'Broken Dove | Dani Francis | en | audiobook': {
    subgenres: ['Romantasy', 'Dystopian Romance'],
    year: 2025,
  },
  'Heart the Lover | Lily King | en | book': {
    isbn13: '9780802165176',
    pageCount: 256,
    publisher: 'Grove Press',
    coverUrl: 'https://covers.openlibrary.org/b/id/15143628-L.jpg',
  },
  'Blue Arrow Island | Brenda Rothert | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Small Town Romance'],
  },
  'Humanité divisée | John Scalzi | fr | audiobook': {
    subgenres: ['Science-fiction militaire', 'Space opera'],
    year: 2013,
  },
  'Okavango | Caryl Férey | fr | book': {
    publisher: 'Gallimard',
  },
  'La femme de ménage se marie | Freida McFadden | fr | book': {
    genre: 'thriller',
    subgenres: ['Thriller psychologique', 'Novella'],
    year: 2024,
    synopsis: {
      fr: "Millie s'apprête enfin à épouser Enzo, et ses parents, qu'elle n'a pas vus depuis quinze ans, ont promis de venir. Mais quelqu'un l'observe et semble décidé à l'empêcher de prononcer ses vœux.",
    },
    synopsisSource: 'web',
  },
  'Overwatch | Andrew C. Robinson, Joelle Sellner | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
  },
  'The Compound | Aisling Rawle | en | book': {
    genre: 'thriller',
    subgenres: ['Reality TV', 'Dystopia'],
    year: 2025,
    synopsis: {
      en: 'Lily joins a reality television show set on a remote compound in the desert, where contestants compete for rewards and to be the last ones left. As the rules shift and the stakes rise, the game exposes how far each of them will go.',
    },
    synopsisSource: 'web',
  },
  'Premier sang | Joe Abercrombie | fr | book': {
    subgenres: ['Grimdark', 'Fantasy épique'],
    year: 2006,
  },
  'Le Rêve | Émile Zola | fr | book': {
    genre: 'literary-fiction',
    subgenres: ['Naturalisme', 'Classique'],
    year: 1888,
  },
  'Harry Potter and the Prisoner of Azkaban (Full-Cast Edition) | J.K. Rowling | en | audiobook': {
    subgenres: ['Fantasy', 'Full-Cast Audio'],
    year: 1999,
  },
  'Fearless | Lauren Roberts | fr | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dystopie'],
    year: 2025,
  },
  'Fear the Flames | Olivia Rose Darling | en | audiobook': {
    subgenres: ['Romantasy', 'Dragons'],
    year: 2024,
  },
  'Overruled | Lana Ferguson | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Workplace Romance'],
    year: 2024,
  },
  'Blood of Hercules | Jasmine Mas | en | audiobook': {
    subgenres: ['Romantasy', 'Dark Fantasy', 'Academy'],
    year: 2024,
  },
  "L'oiseau de feu | Leigh Bardugo | fr | book": {
    genre: 'fantasy',
    subgenres: ['Fantasy jeunesse', 'Magie'],
    year: 2014,
  },
  'Le Roi dragon | Jean-Pierre Pécau, Léo Pilipovic | fr | bande-dessinee': {
    publisher: 'DELCOURT',
  },
  'Nuuk | Mo Malø | fr | book': {
    publisher: 'Points',
  },
  "Harry Potter et le prisonnier d'Azkaban | J. K. Rowling | fr | book": {
    publisher: 'Gallimard',
  },
  'The Glassmaker | Tracy Chevalier | en | book': {
    genre: 'historical-fiction',
    subgenres: ['Venice', 'Glassmaking'],
    year: 2024,
    synopsis: {
      en: 'In fifteenth-century Venice, Orsola Rosso defies tradition to become a glassmaker on the island of Murano, making beads to support her family. Moving through the centuries to the present day, while she ages only slowly, her story follows the city and her family through plague, war and change.',
    },
    synopsisSource: 'knowledge',
  },
  'Bound and Unbound | Ali Hazelwood | en | book': {
    genre: 'romance',
    subgenres: ['Paranormal Romance', 'Novellas'],
    year: 2026,
    synopsis: {
      en: 'Two paranormal novellas about revenants, immortals who were once mortal. In Bound, art-history student and forger Vero Mercer is offered a fortune by the mysterious Professor Viktor Ashworth to forge an ancient manuscript. In Unbound, the ancient revenant Lilit cannot stay away from ER doctor Roman Martin, until someone starts hunting her.',
    },
    synopsisSource: 'web',
  },
  'Sisters in Yellow | Mieko Kawakami | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Japanese Literature', 'Crime'],
    year: 2023,
    synopsis: {
      en: 'In 1990s Tokyo, fifteen-year-old Hana leaves home to live with Kimiko, a woman she barely knows. Together with two other girls, they run a bar and form a fragile family, until financial trouble pushes them into crime.',
    },
    synopsisSource: 'web',
  },
  'The Love Hypothesis | Ali Hazelwood | en | book': {
    genre: 'romance',
    subgenres: ['Romantic Comedy', 'STEM Romance', 'Fake Dating'],
    year: 2021,
    synopsis: {
      en: 'Olive Smith, a third-year biology PhD student at Stanford, impulsively kisses the first man she sees to convince her best friend that she is dating someone. That man turns out to be Adam Carlsen, a famously difficult young professor, who agrees to keep up a fake relationship that soon feels very real.',
    },
    synopsisSource: 'knowledge',
  },
  'Call Me By Your Name | Andre Aciman | en | book': {
    genre: 'literary-fiction',
    subgenres: ['LGBTQ+', 'Coming of Age', 'Summer'],
    year: 2007,
    synopsis: {
      en: "In the summer of 1983, seventeen-year-old Elio spends the holidays at his family's villa on the Italian Riviera, where his father hosts Oliver, a charming American doctoral student. Over the following weeks, an intense and secret love develops between them that will mark them both forever.",
    },
    synopsisSource: 'knowledge',
  },
  'Les Dépossédés | Ursula K. Le Guin | fr | book': {
    publisher: 'Librairie générale française',
  },
  'The Night We Met | Abby Jimenez | en | audiobook': {
    subgenres: ['Contemporary Romance', 'Second Chance'],
    year: 2025,
  },
  'Les Contes de Beedle le Barde | J.K. Rowling | fr | audiobook': {
    year: 2008,
  },
  'La Nuit des justes | Xavier Dorison, Félix Delep | fr | bande-dessinee': {
    year: 2022,
  },
  'Les Dieux noirs | Jean-Pierre Pécau | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  'Megan | Xavier Dorison, Fabien Nury | fr | book': {
    publisher: 'Dargaud',
  },
  'Épisode II | Laurent Hopman, Renaud Roche | fr | bande-dessinee': {
    publisher: 'Deman éditions',
  },
  'Spark of the Everflame | Penn Cole | fr | book': {
    publisher: 'Calix',
  },
  'Absolutely and Forever | Rose Tremain | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Coming of Age', 'First Love'],
    year: 2023,
    synopsis: {
      en: 'In 1950s England, Marianne Clifford falls in love at sixteen with Simon Hurst, who is sent away after he is expelled from school. His absence and his later marriage shape the decades of her life.',
    },
    synopsisSource: 'web',
    isbn13: '9781529922509',
    publisher: 'Penguin Random House',
  },
  'The Poison Daughter | Sheila Masterson | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dark Fantasy'],
    year: 2025,
    synopsis: {
      en: 'Harlow Carrenwell, youngest daughter of the family that rules the walled city of Lunameade, has a kiss that kills. Secretly a vigilante who hunts abusive men, she is betrothed to Henry, heir of the mountain hold, in an alliance her family needs, and their arranged marriage becomes a battle of wills.',
    },
    synopsisSource: 'web',
  },
  'Fondation foudroyée | Isaac Asimov | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Space opera', 'Classique'],
    year: 1982,
    synopsis: {
      fr: "Cinq siècles après la création de la Fondation, le conseiller Golan Trevize est exilé de Terminus pour avoir soutenu que la seconde Fondation existe toujours. Accompagné de l'historien Janov Pelorat, il part à la recherche de la Terre, la planète originelle de l'humanité.",
    },
    synopsisSource: 'knowledge',
  },
  'Riding the High | Paisley Hope | en | book': {
    genre: 'romance',
    subgenres: ['Small Town Romance', 'Cowboy Romance'],
    year: 2025,
    synopsis: {
      en: "Cole Ashby, the newly appointed sheriff of Laurel Creek, and Ginger, a congressman's daughter, wake up married after a drunken night in Vegas. To protect their reputations they keep it secret, but as Ginger helps look after Cole's daughter for the summer, the marriage starts to feel real.",
    },
    synopsisSource: 'web',
  },
  'Thorns & Fire | Helen Scheuerer | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2025,
    synopsis: {
      en: 'The second book of the Ashes of Thezmarr. Weeks after the battle of Drevenor, Torj Elderbrock sets out with his fellow Warsword Wilder Hawthorne to rescue the abducted Queen Reyna, while Wren and Torj, bound by an ancient magic, must find their way back to each other before that bond destroys them.',
    },
    synopsisSource: 'web',
  },
  'The Ex Vows | Jessica Joyce | en | book': {
    genre: 'romance',
    subgenres: ['Second Chance Romance', 'Marriage'],
    year: 2024,
    synopsis: {
      en: "Georgia Woodward and Eli Mora were best friends, then a couple, then exes. Five years after their breakup, they meet again at their best friend's wedding in California wine country, and when the wedding goes up in flames, they get a rare second chance.",
    },
    synopsisSource: 'web',
  },
  'Deep Sleep | Oliver Wunderlich | fr | audiobook': {
    genre: 'self-help',
    subgenres: ['Méditation', 'Sommeil'],
  },
  '100 jours en enfer | Robert Muchamore | fr | book': {
    publisher: 'CASTERMAN',
  },
  'Once, Again, Always: A Novel – A Captivating Romance of Amnesia and Falling for Your Rival Twice | Amanda Gayle | en | book':
    {
      genre: 'romance',
      subgenres: ['Rivals to Lovers', 'Amnesia'],
      year: 2026,
      synopsis: {
        en: "Molly Graham wakes in an unfamiliar bed with a strange man's arm around her. Her last clear memory is of being twenty-one, single and locked in academic combat with her prep-school nemesis, Aster Bishop, and six years of her life, including how she fell for him, have vanished.",
      },
      synopsisSource: 'web',
    },
  'Les Guerriers du silence | Pierre Bordage | fr | audiobook': {
    subgenres: ['Space opera'],
    year: 1993,
  },
  'Rhapsodic | Laura Thalassa | en | audiobook': {
    subgenres: ['Romantasy', 'Fae'],
    year: 2016,
  },
  'The Color Purple | Alice Walker | en | book': {
    genre: 'literary-fiction',
    subgenres: ['African American Literature', 'Epistolary', 'Classic'],
    year: 1982,
    synopsis: {
      en: 'In rural Georgia in the early twentieth century, Celie, abused by her father and then by her husband, writes letters to God and later to her sister Nettie, a missionary in Africa. Through her friendship with the singer Shug Avery, she slowly finds her voice, her worth and her freedom.',
    },
    synopsisSource: 'knowledge',
  },
  'Ça | Stephen King | fr | book': {
    publisher: 'LGF',
  },
  'Daybreak | Autumn Woods | en | audiobook': {
    subgenres: ['Dark Romance', 'Academy'],
    year: 2026,
  },
  'Le Code arcane | Dima Zales, Anna Zaires | fr | book': {
    genre: 'fantasy',
    subgenres: ['Fantasy urbaine', 'Magie'],
    year: 2013,
    synopsis: {
      fr: "Blaise, ancien membre respecté du Conseil des sorciers devenu paria, travaille depuis un an à un objet magique d'un genre nouveau. Mais son sortilège donne naissance à une femme, Gala, qui découvre le monde avec une intelligence et une curiosité sans limites, tandis que le Conseil voit en elle une menace.",
    },
    synopsisSource: 'web',
  },
  'Qaanaaq | Mo Malø | fr | book': {
    publisher: 'Éditions de La Martinière',
  },
  'City of Lies and Legends | Kayla Edwards | en | audiobook': {
    subgenres: ['Paranormal Romance', 'Dark Fantasy'],
    year: 2025,
  },
  'Preacher | Garth Ennis, Steve Dillon | fr | comic': {
    publisher: 'URBAN COMICS',
  },
  'Y le dernier homme | Brian K. Vaughan, Pia Guerra | fr | book': {
    genre: 'science-fiction',
    subgenres: ['Post-apocalyptique', 'Comics'],
    year: 2002,
    synopsis: {
      fr: "Un mystérieux fléau tue en un instant tous les mammifères mâles de la planète, à l'exception de Yorick Brown, un jeune artiste de l'évasion, et de son singe Esperluette. Dans un monde bouleversé, il part à la recherche de sa fiancée en Australie tout en tentant de comprendre pourquoi il a survécu.",
    },
    synopsisSource: 'knowledge',
  },
  'Play Along | Liz Tomforde | en | book': {
    genre: 'romance',
    subgenres: ['Sports Romance', 'Grumpy Sunshine'],
    year: 2024,
    synopsis: {
      en: 'Baseball star Kai Rhodes, a single father, needs a nanny for his son during the season. Miller Montgomery, a pastry chef who has lost her passion, takes the summer job on the road with the team, and what is meant to be temporary quickly becomes something neither of them expected.',
    },
    synopsisSource: 'web',
  },
  'Fourth Wing | Rebecca Yarros | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Dragons', 'Military Academy'],
    year: 2023,
    synopsis: {
      en: 'Twenty-year-old Violet Sorrengail was meant to become a scribe, but her mother, the commanding general, orders her into Basgiath War College to train as a dragon rider. Fragile among cadets who would kill to bond with a dragon, she must survive, and stay away from Xaden Riorson, the most powerful wingleader, who has every reason to want her dead.',
    },
    synopsisSource: 'knowledge',
  },
  "Le Crime de l'Orient-Express | Agatha Christie | fr | book": {
    genre: 'crime',
    subgenres: ['Roman à énigme', 'Classique'],
    year: 1934,
    synopsis: {
      fr: "Bloqué par la neige en pleine Yougoslavie, l'Orient-Express s'immobilise et un riche Américain est retrouvé poignardé dans son compartiment. Hercule Poirot, présent à bord, mène l'enquête parmi des passagers qui semblent tous avoir un alibi.",
    },
    synopsisSource: 'knowledge',
    isbn13: '9782724202717',
    publisher: 'France Loisirs',
  },
  'Celestial Lights | Cecile Pin | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Contemporary Fiction'],
    year: 2026,
    synopsis: {
      en: "Ollie commands a decade-long mission to Europa, Jupiter's icy moon, with no human contact beyond his three fellow astronauts. Far from Earth, he looks back over his life, from his childhood in the 1980s and 1990s to middle age, in a novel about memory, regret, loneliness and the cost of chasing a dream.",
    },
    synopsisSource: 'web',
    isbn13: '9780008706401',
    publisher: 'Unknown',
  },
  'Limonov | Emmanuel Carrère | fr | book': {
    publisher: 'Gallimard',
  },
  'Light Wielder | Rachel Schneider | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2023,
  },
  'The Adventures of Sherlock Holmes | Arthur Conan Doyle | en | book': {
    pageCount: 309,
  },
  'The Idea of You | Robinne Lee | en | book': {
    genre: 'romance',
    subgenres: ['Contemporary Romance', 'Age Gap', 'Celebrity Romance'],
    year: 2017,
    synopsis: {
      en: 'Solène Marchand, a forty-year-old divorced art gallery owner, takes her daughter to meet a famous boy band and meets Hayes Campbell, its twenty-year-old singer. Their unlikely love affair takes them around the world, under the relentless scrutiny of fans and the press.',
    },
    synopsisSource: 'knowledge',
  },
  'Fated Throne | Caroline Peckham, Susanne Valenti | en | book': {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Academy', 'Bully Romance'],
    year: 2021,
    synopsis: {
      fr: "Sixième tome de Zodiac Academy : les jumelles Vega, traquées par Lionel Acrux qui s'est emparé du trône, se cachent avec les rebelles. Elles doivent maîtriser leurs pouvoirs et réunir leurs alliés pour reprendre le royaume qui leur revient.",
    },
    synopsisSource: 'knowledge',
  },
  'Daughter of No Worlds | Carissa Broadbent | en | audiobook': {
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2020,
  },
  'Overwatch | Matt Burns, James Waugh | fr | comic': {
    genre: 'science-fiction',
    subgenres: ['Super-héros', 'Jeu vidéo'],
  },
  'Powerless | Lauren Roberts | fr | book': {
    publisher: 'OLYMPE',
  },
  'Kingdom of Ash | Sarah J. Maas | en | audiobook': {
    subgenres: ['Epic Fantasy', 'Romantasy'],
    year: 2018,
  },
  'Indochine | Jean-Pierre Pécau | fr | bande-dessinee': {
    publisher: 'Delcourt',
  },
  "Glow of the Everflame: The Kindred's Curse Saga, Book Two | Penn Cole | en | book": {
    genre: 'fantasy',
    subgenres: ['Romantasy', 'Epic Fantasy'],
    year: 2024,
    synopsis: {
      en: "The second book of the Kindred's Curse saga. Diem Bellator, now bound to the world of the Descended, struggles between the crown that claims her and the rebellion she once sided with, as the truth about her past and her power comes to light.",
    },
    synopsisSource: 'web',
  },
  'La Couleur des Nébuleuses | Amandine Peter | fr | audiobook': {
    subgenres: ['Space opera', 'Science-fiction féministe'],
  },
  'God Save my English Beginner : avec Paul Taylor & Sarah Donnelly. Série complète | Paul Taylor, Sarah Donnelly | fr | audiobook':
    {
      genre: 'other',
      subgenres: ["Apprentissage de l'anglais"],
    },
  'The Ever King | LJ Andrews | en | book': {
    genre: 'romance',
    subgenres: ['Romantasy', 'Pirates'],
    year: 2023,
    synopsis: {
      en: "Livie Bard, a pirate's daughter, has spent her life hearing tales of the Ever King, the ruthless ruler of the realm beneath the sea. When she is taken to his kingdom, she discovers that his curse and her fate are bound together.",
    },
    synopsisSource: 'web',
  },
  'Transmetropolitan : La nouvelle racaille | Warren Ellis, Darick Robertson | fr | comic': {
    publisher: 'Panini comics',
  },
  'The Name of the Rose | Umberto Eco | en | book': {
    genre: 'crime',
    subgenres: ['Historical Mystery', 'Medieval', 'Classic'],
    year: 1980,
    synopsis: {
      en: "In 1327, the Franciscan friar William of Baskerville and his young novice Adso arrive at a wealthy abbey in northern Italy, where a monk has been found dead. As more deaths follow, William's investigation leads him to the abbey's forbidden library and a deadly secret about a lost book.",
    },
    synopsisSource: 'knowledge',
    pageCount: 518,
    publisher: 'Houghton Mifflin Harcourt',
  },
  'Projet Dernière chance | Andy Weir | fr | book': {
    subgenres: ['Hard science', 'Premier contact'],
    year: 2021,
  },
  "Margo's Got Money Troubles | Rufi Thorpe | en | audiobook": {
    subgenres: ['Contemporary Fiction', 'Comedy'],
    year: 2025,
  },
  'Redeeming 6 | Chloe Walsh | en | audiobook': {
    subgenres: ['New Adult', 'Sports Romance'],
    year: 2023,
  },
  'Vale of Dreams | Alex Rivers, C.N. Crawford | en | book': {
    genre: 'romance',
    subgenres: ['Romantasy', 'Spy Fiction'],
    year: 2024,
    synopsis: {
      en: 'The second book of Fey Academy for Spies. Nia, a spy ordered to seduce and then kill a dangerous fey prince, refuses, only to be reminded that he can find anyone through their dreams. Their game of wits and desire takes them from Avalon to Brocéliande.',
    },
    synopsisSource: 'web',
    pageCount: 390,
    publisher: 'Corey Press',
  },
  'Le Prince des marées | Pat Conroy | fr | book': {
    publisher: 'Le Livre de poche',
  },
  'Promise Me Sunshine | Cara Bastone | en | audiobook': {
    subgenres: ['Romantic Comedy', 'Grief'],
    year: 2024,
  },
  "Ce qu'il faut de nuit | Laurent Petitmangin | fr | book": {
    publisher: 'Le Livre de poche',
  },
  'La nuit des temps | René Barjavel | fr | book': {
    subgenres: ["Romance d'anticipation", 'Classique'],
    year: 1968,
  },
  'The Grapes of Wrath | John Steinbeck | en | book': {
    genre: 'literary-fiction',
    subgenres: ['Great Depression', 'Classic'],
    year: 1939,
    synopsis: {
      en: 'Driven from their Oklahoma farm by the Dust Bowl and the banks, the Joad family load everything they own onto a truck and head for California, promised land of work. On the road and in the migrant camps, they face exploitation, hunger and loss, while holding on to their dignity.',
    },
    synopsisSource: 'knowledge',
  },
}
