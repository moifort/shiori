/* Boukin landing page: English for every browser that is not set to French.
 * The page is written in French; elements carrying data-i18n get their English
 * HTML from here before the first paint (the head script hides the page until
 * then). data-i18n-aria translates an aria-label, data-i18n-alt an image's alt. */
(() => {
  "use strict";
  const root = document.documentElement;
  if (!root.classList.contains("i18n-en")) return;

  const EN = {
    "meta.title": "Boukin — Your books sorted, your series followed",
    "nav.features": "Features",
    "nav.pricing": "Pricing",
    "nav.faq": "FAQ",
    "nav.download": "1 month free",
    "hero.pill": "First month free",
    "hero.title": "Your books sorted, your series followed.",
    "hero.subtitle": "A photo to add a book, an alert for every new volume.",
    "hero.price": "Then $29.99 a year, or $3.99 a month. No ads.",
    "aria.store": "Download on the App Store",
    "store.small": "Download on the",
    "store.soon": "Coming soon to Google Play",

    "scan.title": "Snap a cover, the book is added.",
    "scan.text": "Or a whole shelf at once.",
    "scan.c1": "Series and volume recognised",
    "scan.c2": "Every language",
    "scan.c3": "Unlimited AI import",
    "series.title": "An alert for every new volume in your series.",
    "series.text": "When it's announced, then on release day: in print, audio or translation.",
    "series.c1": "Missing volumes",
    "series.c2": "Alert on announcement",
    "series.c3": "Alert on release day",
    "news.title": "Every release from your series on one page.",
    "news.text": "Novels, manga, audiobooks, and the big award winners.",
    "friends.title": "Recommend a book to a friend.",
    "friends.text": "And see what your friends are reading right now.",
    "sync.title": "Import your Kindle, Audible and Goodreads books.",
    "sync.text": "In one go, then updated every night.",

    "more.title": "And everything that makes the difference.",

    "notif.now": "now",
    "notif.date": "Tuesday, October 20",
    "notif.title": "Told on release day",
    "notif.text": "On the release day of a volume, a translation or an audiobook you are waiting for. On Sundays, the newly announced volumes. Every month, your discoveries. Each alert switches off on its own.",

    "rate.title": "Rate, love, give up",
    "rate.text": "Read, reading, to read or given up, one to five stars, a heart for your favourites: all a tap away, at the top of the record.",
    "note.title": "A comment on every book",
    "note.text": "What you thought of it, and what your friends say about it, under every book.",
    "narr.title": "Your favourite narrators",
    "narr.text": "An audiobook has its narrator. Follow the ones you love: their new books show up in the news.",
    "one.title": "Books, audio, comics, manga",
    "one.text": "A paperback and its Kindle edition are one record. The audiobook has its own, and every format filters in a tap.",
    "alt.releases": "Home: this month's release from your series, up front",

    "followed.title": "Your series, volume by volume",
    "followed.text": "Every volume files itself under its series: the ones you have, the ones missing, and the next one announced.",
    "follow.title": "Follow a series",
    "follow.text": "Your progress, your rating of the series, and the bell: every new volume is announced to you.",
    "prize.title": "The big awards, in your genres",
    "prize.text": "Hugo, Nebula, Locus, Clarke, World Fantasy, Goncourt: the year's winners, as soon as they are announced.",
    "demo.phm": "Project Hail Mary",
    "demo.read": "Read",
    "demo.comments": "Comments",
    "demo.lea": "Emma",
    "demo.c1": "You're going to love Rocky.",
    "demo.c2": "Rocky! The best duo in sci-fi in years. Read it in one go, listening to it next.",
    "demo.c3": "I'll lend you The Martian next week 📚",
    "demo.bestnovel": "Best novel",
    "demo.add": "Add",
    "demo.v1": "Vol. 1",
    "demo.v2": "Vol. 2",
    "demo.v3": "Vol. 3",
    "demo.voice": "lends his voice",
    "demo.foundation": "Foundation",
    "demo.audiobook": "Audiobook",
    "demo.all": "All",
    "demo.books": "Books",
    "demo.audio": "Audiobooks",
    "demo.comics": "Comics",
    "demo.manga": "Manga",
    "demo.us": "Graphic novels",

    "disc.title": "Every month, books picked for you.",
    "disc.text": "Based on the ones you loved.",
    "alt.disc": "One of the month's discoveries, and why it is suggested to you",
    "audio.title": "Listen to your Audible books in the app.",
    "audio.text": "Pick up where you left off, with a sleep timer.",
    "alt.audio": "The player: Endymion, chapter 12, the sleep timer",

    "offer.pill": "One subscription, everything included",
    "offer.title": "One month free, then $29.99 a year.",
    "offer.lead": "No free version, no ads. Nothing is charged if you cancel before the free month ends.",
    "offer.yearly.tag": "1 month free",
    "offer.yearly.name": "Yearly",
    "offer.yearly.price": "$29.99 <small>/ year</small>",
    "offer.yearly.note": "that is $2.50 a month",
    "offer.monthly.name": "Monthly",
    "offer.monthly.price": "$3.99 <small>/ month</small>",
    "offer.monthly.note": "no trial",
    "promise.sync.title": "Kindle, Audible and Goodreads",
    "promise.sync.text": "Imported in one go, then up to date every night.",
    "promise.alerts.title": "Release alerts",
    "promise.alerts.text": "The next volume of your series, as soon as it is announced.",
    "promise.scan.title": "Unlimited AI import",
    "promise.scan.text": "A cover or a shelf in a photo, as much as you like.",
    "promise.all.title": "And everything else",
    "promise.all.text": "Reading pile, wishlist, authors, narrators, friends, audiobook player.",
    "offer.note": "Auto-renewing, cancel anytime in your App Store account settings. Prices vary by country. iPhone, iOS 26, in English and French.",

    "faq.title": "Questions",
    "faq.q1": "Why no free version?",
    "faq.a1": "The subscription pays for watching your series and reading the covers. In return, no ads and your data is never sold.",
    "faq.q2": "Why the cover rather than the barcode?",
    "faq.a2": "A barcode tells the edition, not the series or the volume. The cover tells it all: title, author, volume, publisher. It is enough, even on an old book with no code on the back.",
    "faq.q3": "Is the AI import really unlimited?",
    "faq.a3": "Yes: photograph as many covers and shelves as you like, and every book lands in your library at once. The AI then prepares its page, with its summary, series and cover; in a large library, some pages may arrive a little later.",
    "faq.q4": "How does the Kindle and Audible connection work?",
    "faq.a4": "You sign in on Amazon's own page, as in the Kindle app; your password stays with Amazon. You choose what comes in, then every night new purchases and your progress arrive by themselves.",
    "faq.q5": "How is a release found?",
    "faq.a5": "Every week, the web is searched for each series you read: the next volume announced in its language, and its translation or audio edition if you are waiting for one. You hear at the announcement, then on release day.",
    "faq.q6": "What do my friends see?",
    "faq.a6": "Your books, favourites, current reads, stars and comments. A hidden book shows up for no one.",
    "faq.q7": "Where does my data go?",
    "faq.a7": "Sign in with your Apple account, email hideable. Library stored in Europe, in Frankfurt. The photo of a cover is used to recognise it, then deleted.",
    "faq.q8": "What about Android?",
    "faq.a8": "Boukin is coming soon to Google Play, with the same subscription. For now, the app is on iPhone, iOS 26.",

    "stats.title": "Your books read, year by year.",
    "stats.text": "With pages turned and hours listened.",
    "faq.q9": "What if I stop?",
    "faq.a9": "Your books, series and ratings are kept: you find them again when you subscribe again. Nothing is charged if you cancel during the free month.",
    "alt.stats": "Statistics: the books read this year, year after year",
    "footer.credit": "Boukin is an app by <a href=\"https://github.com/moifort\" rel=\"noopener\">Polyforms</a>. A <i>bouquin</i>, French for a well-loved book, with the k of “book”.",
    "footer.privacy": "Privacy",
    "footer.source": "Source code",
    "footer.issues": "Report a problem",

    "alt.home": "Home: this week's release, the books being read, the reading pile",
    "alt.scan": "A book recognised from its cover, ready to join the library",
    "alt.shelf": "The books recognised on the photo of a shelf, to tick",
    "alt.series": "A series: the volumes read, the missing ones and the next announced",
    "alt.news": "News: the release agenda, the year's awards and the month's discoveries",
    "alt.friends": "Friends: their current reads, favourites and finished books",
    "alt.sync": "The library being prepared: Audible, Kindle, then Goodreads",
    "alt.goodreads": "The Goodreads import: the books found in the export",
    "alt.offer": "The offer in the app: the free month, then the yearly or monthly plan",
  };

  for (const el of document.querySelectorAll("[data-i18n]")) {
    const text = EN[el.dataset.i18n];
    if (text !== undefined) el.innerHTML = text;
  }
  for (const el of document.querySelectorAll("[data-i18n-alt]")) {
    const text = EN[el.dataset.i18nAlt];
    if (text !== undefined) el.alt = text;
  }
  for (const el of document.querySelectorAll("[data-i18n-src]")) {
    el.src = el.dataset.i18nSrc;
  }
  for (const el of document.querySelectorAll("[data-i18n-aria]")) {
    const text = EN[el.dataset.i18nAria];
    if (text !== undefined) el.setAttribute("aria-label", text);
  }
  document.querySelector("meta[name=description]")?.setAttribute("content",
    "An alert for every new volume in your series, your books added from a photo or imported from Kindle, Audible and Goodreads. First month free, on iPhone.");
  root.lang = "en";
  root.classList.remove("i18n-pending");
})();
