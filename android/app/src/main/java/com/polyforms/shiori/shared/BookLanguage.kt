package com.polyforms.shiori.shared

import kotlinx.serialization.Serializable
import java.util.Locale

/** The language an edition is printed or recorded in — never the language of the app. */
@Serializable
enum class BookLanguage {
    FR, EN, ES, DE, IT, PT, NL, SV, PL, RU, UK, TR, AR, JA, ZH, KO;

    val label: String
        get() = when (this) {
            FR -> L("Français")
            EN -> L("Anglais")
            ES -> L("Espagnol")
            DE -> L("Allemand")
            IT -> L("Italien")
            PT -> L("Portugais")
            NL -> L("Néerlandais")
            SV -> L("Suédois")
            PL -> L("Polonais")
            RU -> L("Russe")
            UK -> L("Ukrainien")
            TR -> L("Turc")
            AR -> L("Arabe")
            JA -> L("Japonais")
            ZH -> L("Chinois")
            KO -> L("Coréen")
        }

    /** Whether a language tag is worth drawing: the edition is not in the phone's language. */
    val isForeign: Boolean get() = this != device

    /** "EN", "JA". */
    val code: String get() = name

    companion object {
        fun of(code: String?): BookLanguage? = code?.let { c -> entries.firstOrNull { it.name.equals(c, true) } }

        val device: BookLanguage? get() = of(Locale.getDefault().language)

        val app: BookLanguage? get() = of(Strings.appLanguage)

        /** The editions a scan is checked against: the app's language, French and English. */
        val reviewChoices: List<BookLanguage> get() = reviewChoices(app)

        fun reviewChoices(app: BookLanguage?): List<BookLanguage> {
            val choices = app?.let { mutableListOf(it) } ?: mutableListOf()
            for (language in listOf(FR, EN)) if (language !in choices) choices += language
            return choices
        }

        /**
         * The edition a scanned book is presumed in: the language read off its cover, unless its ISBN
         * was registered in another — « Powerful » keeps its English title on the French edition,
         * whose ISBN starts 978-2. A cover that said nothing is presumed in the app's language. The
         * review lets the reader switch.
         */
        fun presumed(scanned: BookLanguage?, isbn13: String? = null, app: BookLanguage? = this.app): BookLanguage? {
            if (scanned == null) return app
            if (scanned !in reviewChoices(app)) return scanned
            return registered(isbn13) ?: scanned
        }

        /**
         * The language an ISBN's registration group publishes in, for the two a cover is confused
         * between: 978-2 and 979-10 French, 978-0, 978-1 and 979-8 English. The server's
         * `ISBN_GROUPS` holds the same prefixes.
         */
        fun registered(isbn13: String?): BookLanguage? {
            val isbn = isbn13?.filter(Char::isDigit)?.takeIf { it.length == 13 } ?: return null
            if (listOf("9782", "97910").any { isbn.startsWith(it) }) return FR
            if (listOf("9780", "9781", "9798").any { isbn.startsWith(it) }) return EN
            return null
        }
    }
}
