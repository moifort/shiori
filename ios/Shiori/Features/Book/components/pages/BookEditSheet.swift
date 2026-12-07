import SwiftUI

/// Correcting a book: every fact on the sheet, its place in a saga included.
/// The saga is named, never keyed: the server files the book under the saga the
/// reader already holds by that name, or keys a new one the way a scan would, so
/// a volume the scan missed joins its siblings rather than starting a saga of
/// its own.
///
/// The status is chosen here too, for a book marked read by mistake. The
/// reading dates are stamped by status changes, and corrected here: only the
/// ones both the book and the chosen status carry are shown — a book on the
/// pile was never opened, and only a read one was finished. A move saved from
/// here stamps the dates it adds and clears those it drops, as everywhere.
///
/// The form edits text as the reader sees it and works out the difference only
/// on save, so a field left alone is never sent and one emptied is cleared.
struct BookEditSheet: View {
    let book: Book
    /// Answers nil once saved, or the message to show when the save failed.
    /// The status is the one chosen, sent only when it moved.
    let onSave: (BookCorrection, ReadingStatus?, Double?) async -> String?
    /// The reader's subgenres and saga names, offered under the fields; nil
    /// when the read failed, since the proposals are a convenience.
    let loadVocabulary: () async -> BookVocabulary?
    /// Set where the form is not a sheet but the second page of an unfolded
    /// iPhone Duo: Cancel and a save hand the page back to the book's reading.
    var onClose: (() -> Void)? = nil
    @Environment(\.dismiss) private var dismissSheet

    private func dismiss() {
        if let onClose { onClose() } else { dismissSheet() }
    }

    @State private var title: String
    @State private var authors: String
    @State private var format: BookFormat
    @State private var media: [BookMedium]
    @State private var status: ReadingStatus
    @State private var rating: Double
    @State private var synopsis: String
    @State private var publisher: String
    @State private var year: String
    @State private var pages: String
    /// The running time as typed: "14h30", "14 h", "45 min", "870".
    @State private var duration: String
    @State private var narrators: String
    @State private var genre: BookGenre?
    @State private var language: BookLanguage?
    @State private var subgenres: String
    @State private var isbn: String
    @State private var seriesName: String
    @State private var seriesVolume: String
    /// An annex — side story, guide — numbered apart from the volumes.
    @State private var isAnnex: Bool
    @State private var annexNumber: String
    @State private var addedAt: Date
    @State private var startedAt: Date
    @State private var finishedAt: Date
    @State private var isSaving = false
    @State private var errorMessage: String?
    /// The reader's subgenre vocabulary, proposed under the field. Empty until
    /// read, and empty for good when the read failed: a convenience, not a need.
    @State private var subgenreSuggestions: [String] = []
    /// The names of the sagas the reader holds, proposed under the series field
    /// so a missed volume joins its siblings under the name they already carry.
    @State private var seriesSuggestions: [String] = []

    init(
        book: Book,
        loadVocabulary: @escaping () async -> BookVocabulary?,
        onClose: (() -> Void)? = nil,
        onSave: @escaping (BookCorrection, ReadingStatus?, Double?) async -> String?
    ) {
        self.book = book
        self.onSave = onSave
        self.loadVocabulary = loadVocabulary
        self.onClose = onClose
        _title = State(initialValue: book.title)
        _authors = State(initialValue: book.authors.joined(separator: ", "))
        _format = State(initialValue: book.format)
        _media = State(initialValue: book.media.isEmpty ? [.print] : book.media)
        _status = State(initialValue: book.status)
        _rating = State(initialValue: book.rating ?? 0)
        _synopsis = State(initialValue: book.synopsis ?? "")
        _publisher = State(initialValue: book.publisher ?? "")
        _year = State(initialValue: book.firstPublishedIn.map(String.init) ?? "")
        _pages = State(initialValue: book.pageCount.map(String.init) ?? "")
        _duration = State(initialValue: book.durationMinutes.map(Self.durationText) ?? "")
        _narrators = State(initialValue: book.narrators.joined(separator: ", "))
        _genre = State(initialValue: book.genre)
        _language = State(initialValue: book.language)
        _subgenres = State(initialValue: book.subgenres.joined(separator: ", "))
        _isbn = State(initialValue: book.isbn13 ?? "")
        _seriesName = State(initialValue: book.series?.name ?? "")
        _seriesVolume = State(initialValue: book.series?.volume.map(String.init) ?? "")
        _isAnnex = State(initialValue: book.series?.isAnnex ?? false)
        _annexNumber = State(initialValue: book.series?.annexNumber.map(String.init) ?? "")
        _addedAt = State(initialValue: book.addedAt ?? .now)
        _startedAt = State(initialValue: book.startedAt ?? .now)
        _finishedAt = State(initialValue: book.finishedAt ?? .now)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledField(title: "Titre", icon: "textformat") {
                        TextField("Titre", text: $title, axis: .vertical)
                            .textInputAutocapitalization(.words)
                            .accessibilityIdentifier("edit-title")
                    }
                    LabeledField(title: "Auteurs", image: "author") {
                        TextField("Auteur", text: $authors, axis: .vertical)
                            .textInputAutocapitalization(.words)
                            .accessibilityIdentifier("edit-authors")
                    }
                    if format == .audiobook {
                        LabeledField(title: "Narrateurs", icon: "music.mic") {
                            TextField("Narrateur", text: $narrators, axis: .vertical)
                                .textInputAutocapitalization(.words)
                                .accessibilityIdentifier("edit-narrators")
                        }
                    }
                    MenuPicker(
                        "Format",
                        systemImage: "books.vertical",
                        selection: $format,
                        options: BookFormat.allCases,
                        label: { $0.label },
                        image: { Image(systemName: $0.symbol) }
                    )
                    .accessibilityIdentifier("edit-format")
                    if format != .audiobook {
                        MediaToggles(media: $media)
                    }
                } footer: {
                    if trimmed(title).isEmpty {
                        Text("Un livre a besoin d'un titre.").foregroundStyle(.red)
                    } else {
                        Text(format == .audiobook
                            ? "Séparez les auteurs et les narrateurs par des virgules."
                            : "Séparez les auteurs par des virgules.")
                    }
                }

                Section {
                    MenuPicker(
                        "Statut",
                        systemImage: "flag",
                        selection: $status,
                        options: ReadingStatus.progression + [.dropped],
                        label: { $0.label },
                        image: { Image(systemName: $0.symbol) }
                    )
                    .accessibilityIdentifier("edit-status")
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Note", systemImage: "star")
                            .foregroundStyle(.secondary)
                        InteractiveStarRating(rating: $rating)
                            .accessibilityIdentifier("edit-rating")
                    }
                    .padding(.vertical, 4)
                    dateFields
                } header: {
                    Text("Ma lecture")
                } footer: {
                    VStack(alignment: .leading, spacing: 4) {
                        if status == .toRead, book.status != .toRead {
                            Text("Revenir à « À lire » efface les dates de lecture et la progression à l'enregistrement.")
                        }
                        Text(rating == 0
                            ? "Noter un livre le marque comme lu."
                            : "Touchez l'étoile sélectionnée pour retirer la note.")
                    }
                }

                Section("Résumé") {
                    TextField("Résumé", text: $synopsis, axis: .vertical)
                        .lineLimit(3...12)
                        .accessibilityIdentifier("edit-synopsis")
                }

                Section {
                    LabeledField(title: "Éditeur", icon: "building.2") {
                        TextField("Éditeur", text: $publisher)
                    }
                    LabeledField(title: "Première parution", icon: "calendar") {
                        TextField("Année", text: $year).keyboardType(.numberPad)
                    }
                    // A recording is measured in time, not in pages.
                    if format == .audiobook {
                        LabeledField(title: "Durée", icon: "clock") {
                            TextField("14h30", text: $duration)
                                .keyboardType(.numbersAndPunctuation)
                                .textInputAutocapitalization(.never)
                                .accessibilityIdentifier("edit-duration")
                        }
                    } else {
                        LabeledField(title: "Pages", icon: "doc.plaintext") {
                            TextField("Pages", text: $pages).keyboardType(.numberPad)
                        }
                    }
                    MenuPicker(
                        "Genre",
                        systemImage: "theatermasks",
                        selection: $genre,
                        options: [nil] + BookGenre.alphabetical.map(Optional.some),
                        label: { $0?.label ?? String(localized: "Non renseigné") },
                        image: { $0?.image }
                    )
                    .accessibilityIdentifier("edit-genre")
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Sous-genres", systemImage: "tag")
                            .foregroundStyle(.secondary)
                        SubgenreField(text: $subgenres, suggestions: subgenreSuggestions)
                    }
                    .padding(.vertical, 4)
                    MenuPicker(
                        "Langue",
                        systemImage: "globe",
                        selection: $language,
                        options: [nil] + BookLanguage.allCases.map(Optional.some),
                        label: { $0?.label ?? String(localized: "Non renseignée") }
                    )
                    .accessibilityIdentifier("edit-language")
                    LabeledField(title: "ISBN", icon: "barcode") {
                        TextField("978…", text: $isbn).keyboardType(.numberPad)
                    }
                } header: {
                    Text("Publication")
                } footer: {
                    if let problem = publicationProblem {
                        Text(problem).foregroundStyle(.red)
                    } else {
                        Text("Séparez les sous-genres par des virgules, trois au plus ; le premier est celui qui s'affiche dans la liste. Un champ vidé est effacé.")
                    }
                }

                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Nom", systemImage: "square.stack")
                            .foregroundStyle(.secondary)
                        SeriesNameField(text: $seriesName, suggestions: seriesSuggestions)
                    }
                    .padding(.vertical, 4)
                    if !trimmed(seriesName).isEmpty {
                        Toggle(isOn: $isAnnex) {
                            Label("Hors-série", systemImage: "square.stack")
                        }
                        .accessibilityIdentifier("edit-series-annex")
                        if isAnnex {
                            LabeledField(title: "Numéro", icon: "number") {
                                TextField("Sans numéro", text: $annexNumber)
                                    .keyboardType(.numberPad)
                                    .accessibilityIdentifier("edit-series-annex-number")
                            }
                        } else {
                            LabeledField(title: "Tome", icon: "number") {
                                TextField("Sans numéro", text: $seriesVolume)
                                    .keyboardType(.numberPad)
                                    .accessibilityIdentifier("edit-series-volume")
                            }
                        }
                    }
                } header: {
                    Text("Série")
                } footer: {
                    if let problem = seriesProblem {
                        Text(problem).foregroundStyle(.red)
                    } else {
                        Text("Choisissez une série de votre bibliothèque pour y ranger ce livre avec les autres tomes. Un hors-série — préquelle, nouvelle, guide — se range à part, sous son propre numéro. Videz le nom pour le sortir de sa série.")
                    }
                }
            }
            .navigationTitle("Modifier")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    ToolbarIconButton(title: "Annuler", systemImage: "xmark", role: .cancel) { dismiss() }
                }
                ToolbarItem(placement: .confirmingAction) {
                    ToolbarIconButton(title: "Enregistrer", systemImage: "checkmark") { Task { await save() } }
                        .disabled(!isValid)
                        .actionWorking(isSaving)
                        .accessibilityIdentifier("edit-save")
                }
            }
            // Nothing greys while it saves: the confirm button works, the
            // fields wait.
            .allowsHitTesting(!isSaving)
            // Both proposal lists in one request. Empty when the read failed,
            // since the proposals are a convenience.
            .task {
                guard let vocabulary = await loadVocabulary() else { return }
                subgenreSuggestions = vocabulary.subgenres
                seriesSuggestions = vocabulary.sagas
            }
            .alert(
                "Impossible d'enregistrer",
                isPresented: .init(get: { errorMessage != nil }, set: { if !$0 { errorMessage = nil } })
            ) {
                Button("OK", role: .cancel) {}
            } message: {
                Text(errorMessage ?? "")
            }
        }
        .interactiveDismissDisabled(
            correction != BookCorrection() || status != book.status || (rating == 0 ? nil : rating) != book.rating
        )
    }

    /// No picker is bounded by its neighbours, only by today: the date just
    /// picked is the reader's latest word, and the others follow it so that
    /// added, started and finished stay in that order — as the server keeps
    /// them. What the form shows is what it saves.
    @ViewBuilder
    private var dateFields: some View {
        // Never before a date already stored: a server clock a little ahead of
        // the phone's must not leave a picker with an empty range.
        let latest = [Date.now, book.addedAt, book.startedAt, book.finishedAt].compactMap(\.self).max() ?? .now
        if book.addedAt != nil {
            DateField(title: "Ajouté le", icon: "tray.and.arrow.down", date: $addedAt, range: .distantPast...latest)
                .onChange(of: addedAt) { align(after: .addedAt) }
                .accessibilityIdentifier("edit-added-at")
        }
        if showsStartedAt {
            DateField(
                title: "Commencé le",
                icon: "calendar.badge.plus",
                date: $startedAt,
                range: .distantPast...latest
            )
            .onChange(of: startedAt) { align(after: .startedAt) }
            .accessibilityIdentifier("edit-started-at")
        }
        if showsFinishedAt {
            DateField(
                title: "Terminé le",
                icon: "calendar.badge.checkmark",
                date: $finishedAt,
                range: .distantPast...latest
            )
            .onChange(of: finishedAt) { align(after: .finishedAt) }
            .accessibilityIdentifier("edit-finished-at")
        }
    }

    /// A start the book holds and the chosen status keeps: back on the pile,
    /// it was never opened.
    private var showsStartedAt: Bool { book.startedAt != nil && status != .toRead }

    /// A finish the book holds and the chosen status keeps: only a read book
    /// was finished.
    private var showsFinishedAt: Bool { book.finishedAt != nil && status == .read }

    /// Brings the other dates in line with the one just picked: those before
    /// it no later than it, those after it no earlier. Only the dates the book
    /// carries move, since only they are saved.
    private func align(after picked: BookField) {
        switch picked {
        case .addedAt:
            if book.startedAt != nil, startedAt < addedAt { startedAt = addedAt }
            if book.finishedAt != nil, finishedAt < addedAt { finishedAt = addedAt }
        case .startedAt:
            if book.addedAt != nil, addedAt > startedAt { addedAt = startedAt }
            if book.finishedAt != nil, finishedAt < startedAt { finishedAt = startedAt }
        case .finishedAt:
            if book.startedAt != nil, startedAt > finishedAt { startedAt = finishedAt }
            if book.addedAt != nil, addedAt > finishedAt { addedAt = finishedAt }
        default:
            break
        }
    }

    // MARK: - Validation

    private var isValid: Bool {
        !trimmed(title).isEmpty && publicationProblem == nil && seriesProblem == nil
    }

    /// A volume number the server would refuse, or a new saga it could not key:
    /// a saga is keyed on its first author, and only one the reader already
    /// holds can be joined without one.
    private var seriesProblem: String? {
        guard !trimmed(seriesName).isEmpty else { return nil }
        if !isAnnex, !trimmed(seriesVolume).isEmpty, !(1...200).contains(Int(trimmed(seriesVolume)) ?? 0) {
            return String(localized: "Le tome doit être un nombre entre 1 et 200.")
        }
        if isAnnex, !trimmed(annexNumber).isEmpty, !(1...200).contains(Int(trimmed(annexNumber)) ?? 0) {
            return String(localized: "Le numéro de hors-série doit être un nombre entre 1 et 200.")
        }
        let held = seriesSuggestions.contains { $0.localizedCaseInsensitiveCompare(trimmed(seriesName)) == .orderedSame }
        if list(authors).isEmpty, !held, trimmed(seriesName) != book.series?.name {
            return String(localized: "Ajoutez un auteur pour créer une nouvelle série.")
        }
        return nil
    }

    /// The first thing the server would refuse, said in the form rather than
    /// after a round trip.
    private var publicationProblem: String? {
        if !trimmed(year).isEmpty, Int(trimmed(year)) == nil {
            return String(localized: "L'année doit être un nombre.")
        }
        if format == .audiobook, !trimmed(duration).isEmpty, Self.minutes(in: duration) == nil {
            return String(localized: "La durée s'écrit comme 14h30, 14 h ou 45 min.")
        }
        if format != .audiobook, !trimmed(pages).isEmpty, (Int(trimmed(pages)) ?? 0) < 1 {
            return String(localized: "Le nombre de pages doit être un nombre positif.")
        }
        if !isbnDigits.isEmpty, !Self.isValidIsbn13(isbnDigits) {
            return String(localized: "L'ISBN doit compter 13 chiffres valides.")
        }
        return nil
    }

    private var isbnDigits: String {
        isbn.filter { !$0.isWhitespace && $0 != "-" }
    }

    /// The same check digit the server verifies, so a typo is caught while the
    /// reader is still looking at it.
    static func isValidIsbn13(_ digits: String) -> Bool {
        guard digits.count == 13, digits.allSatisfy(\.isNumber) else { return false }
        let values = digits.compactMap(\.wholeNumberValue)
        let sum = values.prefix(12).enumerated().reduce(0) { $0 + $1.element * ($1.offset.isMultiple(of: 2) ? 1 : 3) }
        return (10 - sum % 10) % 10 == values[12]
    }

    // MARK: - Changes

    private var correction: BookCorrection {
        var correction = BookCorrection()
        if trimmed(title) != book.title, !trimmed(title).isEmpty { correction.title = trimmed(title) }
        let authorList = list(authors)
        if authorList != book.authors { correction.authors = authorList }
        if format != book.format { correction.format = format }
        if format != .audiobook, media != book.media { correction.media = media }
        correction.publisher = change(from: book.publisher, to: optional(publisher))
        correction.firstPublishedIn = change(from: book.firstPublishedIn, to: Int(trimmed(year)))
        correction.synopsis = change(from: book.synopsis, to: optional(synopsis))
        correction.genre = change(from: book.genre, to: genre)
        let subgenreList = Array(list(subgenres).prefix(3))
        if subgenreList != book.subgenres { correction.subgenres = subgenreList }
        if format == .audiobook {
            correction.durationMinutes = change(from: book.durationMinutes, to: Self.minutes(in: duration))
            let narratorList = list(narrators)
            if narratorList != book.narrators { correction.narrators = narratorList }
        } else {
            correction.pageCount = change(from: book.pageCount, to: Int(trimmed(pages)))
        }
        correction.isbn13 = change(from: book.isbn13, to: isbnDigits.isEmpty ? nil : isbnDigits)
        correction.language = change(from: book.language, to: language)
        correction.series = change(
            from: book.series.map { series in
                series.isAnnex
                    ? SeriesPlacement(name: series.name, annex: true, annexNumber: series.annexNumber)
                    : SeriesPlacement(name: series.name, volume: series.volume)
            },
            to: optional(seriesName).map { name in
                isAnnex
                    ? SeriesPlacement(name: name, annex: true, annexNumber: Int(trimmed(annexNumber)))
                    : SeriesPlacement(name: name, volume: Int(trimmed(seriesVolume)))
            }
        )
        if let original = book.addedAt, addedAt != original { correction.addedAt = addedAt }
        if showsStartedAt, let original = book.startedAt, startedAt != original { correction.startedAt = startedAt }
        if showsFinishedAt, let original = book.finishedAt, finishedAt != original { correction.finishedAt = finishedAt }
        return correction
    }

    private func save() async {
        isSaving = true
        defer { isSaving = false }
        if let failure = await onSave(correction, status == book.status ? nil : status, rating == 0 ? nil : rating) {
            errorMessage = failure
        } else {
            dismiss()
        }
    }

    /// Minutes in a running time as a reader types it: "14h30", "14 h 30",
    /// "14h", "45 min", "45mn", or a bare number of minutes. Nil when it is not
    /// one of those, or not a positive duration.
    static func minutes(in text: String) -> Int? {
        let compact = text.lowercased().filter { !$0.isWhitespace }
        guard !compact.isEmpty else { return nil }
        if let bare = Int(compact) { return bare > 0 ? bare : nil }
        let pattern = /^(?:(\d+)h)?(?:(\d+)(?:min|mn|m)?)?$/
        guard let match = compact.wholeMatch(of: pattern) else { return nil }
        let hours = match.1.flatMap { Int($0) } ?? 0
        let minutes = match.2.flatMap { Int($0) } ?? 0
        guard match.1 != nil || compact.hasSuffix("min") || compact.hasSuffix("mn") || compact.hasSuffix("m") else { return nil }
        let total = hours * 60 + minutes
        return total > 0 ? total : nil
    }

    /// A running time as the field shows it: "14h30", "14h", "45min".
    static func durationText(_ minutes: Int) -> String {
        let hours = minutes / 60
        let rest = minutes % 60
        if hours == 0 { return "\(rest)min" }
        return rest == 0 ? "\(hours)h" : String(format: "%dh%02d", hours, rest)
    }

    private func change<Value: Equatable & Sendable>(from old: Value?, to new: Value?) -> BookCorrection.Change<Value>? {
        guard old != new else { return nil }
        return new.map { .set($0) } ?? .clear
    }

    private func trimmed(_ text: String) -> String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private func optional(_ text: String) -> String? {
        trimmed(text).isEmpty ? nil : trimmed(text)
    }

    private func list(_ text: String) -> [String] {
        text.split(separator: ",").map { trimmed(String($0)) }.filter { !$0.isEmpty }
    }
}

/// A day picked on a form row, laid out as Vinarium's edit form lays its dates. The day only: the time of day a book was finished is nobody's
/// business, and the picker keeps the one already stored.
private struct DateField: View {
    let title: LocalizedStringKey
    let icon: String
    @Binding var date: Date
    let range: ClosedRange<Date>

    var body: some View {
        LabeledContent {
            DatePicker("", selection: $date, in: range, displayedComponents: .date)
                .labelsHidden()
        } label: {
            Label(title, systemImage: icon)
        }
    }
}

/// A form row as Vinarium's edit form draws one: the icon and title leading,
/// the field trailing where the value was. Shared by every edit form, so a
/// saga's and an author's read as a book's.
struct LabeledField<Field: View>: View {
    let label: Label<Text, Image>
    let field: Field

    /// A field titled with one of Apple's symbols.
    init(title: LocalizedStringKey, icon: String, @ViewBuilder field: () -> Field) {
        label = Label(title, systemImage: icon)
        self.field = field()
    }

    /// A field titled with one of the app's own symbols, such as the author's quill.
    init(title: LocalizedStringKey, image: String, @ViewBuilder field: () -> Field) {
        label = Label(title, image: image)
        self.field = field()
    }

    var body: some View {
        LabeledContent {
            field.multilineTextAlignment(.trailing)
        } label: {
            label
        }
    }
}

#Preview {
    BookEditSheet(
        book: Book(
            id: "1",
            title: "Le Nom du vent",
            authors: ["Patrick Rothfuss"],
            publisher: "Bragelonne",
            firstPublishedIn: 2007,
            synopsis: "Kvothe raconte sa propre légende.",
            genre: .fantasy,
            subgenres: ["Roman initiatique"],
            pageCount: 662,
            isbn13: "9782352943556",
            status: .read,
            rating: 4
        ),
        loadVocabulary: { (["Roman initiatique"], ["Chronique du tueur de roi"]) },
        onSave: { _, _, _ in nil }
    )
}
