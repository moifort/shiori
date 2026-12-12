package com.polyforms.shiori.shared

import kotlinx.serialization.Serializable
import java.util.Locale

/**
 * The language an edition is printed or recorded in — never the language of the app. Every ISO
 * 639-1 code, as the server's `BOOK_LANGUAGES` lists them: a closed list of sixteen made the model
 * pick a wrong one for a Serbian shelf, tagged Spanish and French (2026-12-11). Each is named by the
 * system in the app's language and tagged with its code. An edition whose language is unknown keeps
 * none.
 */
@Serializable
enum class BookLanguage {
    FR, EN, ES, DE, IT, PT, NL, SV, PL, RU, UK, TR, AR, JA, ZH, KO, AA, AB, AE, AF, AK, AM, AN, AS,
    AV, AY, AZ, BA, BE, BG, BI, BM, BN, BO, BR, BS, CA, CE, CH, CO, CR, CS, CU, CV, CY, DA, DV, DZ,
    EE, EL, EO, ET, EU, FA, FF, FI, FJ, FO, FY, GA, GD, GL, GN, GU, GV, HA, HE, HI, HO, HR, HT, HU,
    HY, HZ, IA, ID, IE, IG, II, IK, IO, IS, IU, JV, KA, KG, KI, KJ, KK, KL, KM, KN, KR, KS, KU, KV,
    KW, KY, LA, LB, LG, LI, LN, LO, LT, LU, LV, MG, MH, MI, MK, ML, MN, MR, MS, MT, MY, NA, NB, ND,
    NE, NG, NN, NO, NR, NV, NY, OC, OJ, OM, OR, OS, PA, PI, PS, QU, RM, RN, RO, RW, SA, SC, SD, SE,
    SG, SI, SK, SL, SM, SN, SO, SQ, SR, SS, ST, SU, SW, TA, TE, TG, TH, TI, TK, TL, TN, TO, TS, TT,
    TW, TY, UG, UR, UZ, VE, VI, VO, WA, WO, XH, YI, YO, ZA, ZU;

    /** The language's name in the app's language, as the system spells it: « Serbe », "Serbian". */
    val label: String
        get() {
            val locale = Locale.forLanguageTag(Strings.appLanguage)
            val name = Locale.forLanguageTag(name.lowercase()).getDisplayLanguage(locale).ifEmpty { code }
            return name.replaceFirstChar { it.titlecase(locale) }
        }

    /** Whether a language tag is worth drawing: the edition is not in the phone's language. */
    val isForeign: Boolean get() = this != device

    /** "EN", "JA". */
    val code: String get() = name

    companion object {
        /** Every language, in the order its name sorts in the app's language: the list a picker offers. */
        val byName: List<BookLanguage>
            get() {
                val collator = java.text.Collator.getInstance(Locale.forLanguageTag(Strings.appLanguage))
                return entries.sortedWith { a, b -> collator.compare(a.label, b.label) }
            }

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
