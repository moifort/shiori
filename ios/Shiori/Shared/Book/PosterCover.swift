import SwiftUI

/// A cover as the TV app sets a poster on its shelves: dimmed a little, a
/// thin light rim inside the edge, the cover melting into a blur at its foot
/// where a short line sits in white, and in the top corner outlined tags for
/// a foreign edition's language and a recording's "Audio", rather than
/// headphones. The home's pile and a book's
/// saga draw their covers with it.
struct PosterCover: View {
    let book: Book
    /// The line inside the foot: how long on the pile, "Tome 3".
    let caption: String
    var width: CGFloat = 102
    /// The language and "Audio" tags in the corner. Off where the context
    /// already says them: a saga's volumes under one edition's own page.
    var showsEditionTags = true
    /// The line's colour: orange for the day a volume comes out.
    var captionColor: Color = .white
    /// How dark the cover is drawn under its line: a little, as the TV app
    /// dims its posters; more for a volume not out yet.
    var dimming: Double = 0.12
    /// The white bookmark hanging from the top edge: a book being read.
    var marksReading = false
    /// How far a recording got, in percent: a short bar before the line.
    var progress: Int?
    /// Stars drawn in place of the line, a half one cut down the middle.
    var rating: Double?
    /// The cover in black and white: a book given up on.
    var isGreyed = false
    /// An outlined word drawn in the corner in place of "Audio": a
    /// release's date.
    var cornerTag: String?
    /// A symbol before the line: the calendar before a release day.
    var captionSymbol: String?
    /// The corners' radius: square inside a card whose own corners round it.
    var corner: CGFloat = PosterCover.cornerRadius
    /// Stretched to a card's whole height rather than its 2:3 shape, as the
    /// home's "En cours" card stands its cover: nil keeps the poster's.
    var height: CGFloat?

    /// A pill sits across the top: a friend's face and name, an author's
    /// portrait. A cover without a photo then prints its title and author
    /// in the band between that pill and the foot, where they stay readable.
    var clearsTopPill = false

    /// The band the pill and the foot leave free, for the typeset stand-in.
    private var placeholderBand: EdgeInsets? {
        guard clearsTopPill else { return nil }
        // The pill's 26 pt and its 6 pt margin; the foot's line and its 9 pt.
        return EdgeInsets(top: 34, leading: 0, bottom: hasFoot ? 34 : 10, trailing: 0)
    }

    /// The poster's height: its 2:3 shape, or the card's when taller.
    private var drawnHeight: CGFloat { max(width * 1.5, height ?? 0) }

    static let cornerRadius: CGFloat = 8

    /// The foot melts into its blur with no line of its own: the caller sets
    /// what sits there, as the statistics' genres set a figure.
    var meltsFoot = false

    /// A line, stars or a bar sits in the foot.
    private var hasFoot: Bool { !caption.isEmpty || rating != nil || progress != nil || meltsFoot }

    var body: some View {
        cover
            // Dimmed a little, as the TV app's posters are: a white cover no
            // longer glares beside a dark one.
            .overlay {
                RoundedRectangle(cornerRadius: corner, style: .continuous)
                    .fill(.black.opacity(dimming))
            }
            // Nothing to say in the foot, no blur there: the cover stays
            // sharp to its edge, as a rail whose title already says it.
            .overlay { if hasFoot { footBlur } }
            .overlay(alignment: .topTrailing) {
                if let cornerTag {
                    OutlinedTag(text: cornerTag)
                        .padding(6)
                } else if showsEditionTags {
                    CoverTags(book: book)
                        .padding(6)
                }
            }
            .overlay(alignment: .topLeading) {
                if marksReading {
                    BookmarkRibbon(width: width < 110 ? 12 : 14)
                        .padding(.leading, width < 110 ? 10 : 12)
                }
            }
            .overlay(alignment: .bottom) {
                HStack(spacing: 6) {
                    if let progress {
                        ProgressBar(fraction: Double(progress) / 100, width: width < 110 ? 30 : 40)
                    }
                    if let rating {
                        PosterStars(rating: rating)
                            .foregroundStyle(captionColor)
                            .accessibilityLabel(caption)
                    } else {
                        HStack(spacing: 4) {
                            if let captionSymbol { Image(systemName: captionSymbol) }
                            Text(caption)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(captionColor)
                    }
                }
                .shadow(color: .black.opacity(0.5), radius: 4)
                .padding(.horizontal, 6)
                .padding(.bottom, 9)
            }
            // The thin light rim inside the edge the TV app's posters carry;
            // none for a cover set edge to edge in a card, as "En cours" has.
            .overlay {
                if corner > 0 {
                    RoundedRectangle(cornerRadius: corner, style: .continuous)
                        .strokeBorder(.white.opacity(0.22), lineWidth: 1)
                }
            }
    }

    /// A poster with the line and marks the Library tab gives it.
    init(
        book: Book,
        label: PosterLabel,
        width: CGFloat = 102,
        showsEditionTags: Bool = true,
        corner: CGFloat = PosterCover.cornerRadius,
        height: CGFloat? = nil,
        clearsTopPill: Bool = false
    ) {
        self.book = book
        self.clearsTopPill = clearsTopPill
        self.corner = corner
        self.height = height
        caption = label.caption
        self.width = width
        self.showsEditionTags = showsEditionTags
        dimming = label.dimming
        marksReading = label.marksReading
        progress = label.progress
        rating = label.rating
        isGreyed = label.isGreyed
        cornerTag = label.cornerTag
        captionSymbol = label.captionSymbol
    }

    init(
        book: Book,
        caption: String,
        width: CGFloat = 102,
        showsEditionTags: Bool = true,
        captionColor: Color = .white,
        dimming: Double = 0.12,
        meltsFoot: Bool = false
    ) {
        self.book = book
        self.caption = caption
        self.width = width
        self.showsEditionTags = showsEditionTags
        self.captionColor = captionColor
        self.dimming = dimming
        self.meltsFoot = meltsFoot
    }

    /// The cover as drawn here: without a photo, the typeset stand-in keeps
    /// its title and drops its author line, whose place the caption takes;
    /// under a pill, both move to the band left free.
    private var cover: some View {
        BookCover(
            book: book,
            width: width,
            showsFormatBadge: false,
            minHeight: height,
            cornerRadius: corner,
            showsPlaceholderAuthor: placeholderBand != nil,
            placeholderBand: placeholderBand
        )
        .saturation(isGreyed ? 0 : 1)
    }

    /// The cover blurred into its foot, more the lower it goes, as the TV
    /// app's tiles melt under their label: the print of a cover never fights
    /// the line, and nothing darkens it. The cover as drawn, photo or the
    /// typeset stand-in alike: blurring only a photo left the stand-in's
    /// print sharp under "Tome 2".
    @ViewBuilder private var footBlur: some View {
        if let url = book.coverURL {
            CoverEffectImage(
                url: url,
                effect: .melt(
                    width: Int(width),
                    height: Int(drawnHeight),
                    blur: 20,
                    fadeStart: 0.4,
                    fadeEnd: 0.92,
                    dimming: dimming
                )
            ) {
                standInBlur
            }
            .frame(width: width, height: drawnHeight)
            .saturation(isGreyed ? 0 : 1)
            .clipShape(.rect(cornerRadius: corner, style: .continuous))
            .allowsHitTesting(false)
        } else {
            standInBlur
        }
    }

    /// The typeset stand-in has no image to compute a blur from: drawn once
    /// into one texture, it is not blurred again on each frame.
    @ViewBuilder private var standInBlur: some View {
        // Under a pill the print sits above the foot, kept sharp: blurring
        // a plain tint changes nothing a reader sees.
        if placeholderBand == nil { standInFootBlur }
    }

    private var standInFootBlur: some View {
        // Scaled up before the blur, as CoverBackdrop does, so the edges
        // blur on the cover itself rather than on the transparent corners.
        Color.clear
            .overlay {
                cover
                    .scaleEffect(1.15)
                    .blur(radius: 10, opaque: true)
            }
            .overlay {
                RoundedRectangle(cornerRadius: corner, style: .continuous)
                    .fill(.black.opacity(dimming))
            }
            .clipShape(.rect(cornerRadius: corner, style: .continuous))
            .mask {
                // Eased from the middle of the cover to its foot: a short
                // straight ramp showed where the blur began.
                LinearGradient(
                    stops: (0...10).map { step in
                        let t = Double(step) / 10
                        return .init(color: .black.opacity(t * t * (3 - 2 * t)), location: 0.4 + 0.52 * t)
                    },
                    startPoint: .top,
                    endPoint: .bottom
                )
            }
            .drawingGroup()
            .allowsHitTesting(false)
    }
}

/// A read book's stars in a poster's foot: always five, the ones not given
/// drawn as outlines, so every rated cover carries a row of the same length.
/// A favourite, five out of five, wears a heart instead.
private struct PosterStars: View {
    let rating: Double

    var body: some View {
        Group {
            if rating >= 5 {
                Image(systemName: "heart.fill")
            } else {
                HStack(spacing: 1) {
                    ForEach(1...5, id: \.self) { star in
                        let symbol = StarSymbol(star: star, rating: rating)
                        Image(systemName: symbol.name)
                            .opacity(symbol == .empty ? 0.7 : 1)
                    }
                }
            }
        }
        .font(.footnote.weight(.semibold))
    }
}

#Preview("Labels") {
    HStack(spacing: 13) {
        PosterCover(book: .preview, label: PosterLabel(caption: "★★★½", rating: 3.5))
        PosterCover(book: .preview, label: PosterLabel(caption: "★★★★★", rating: 5))
        PosterCover(book: .preview, label: PosterLabel(caption: "depuis 6j", marksReading: true))
        PosterCover(book: .previewFromShelf, label: PosterLabel(caption: "68%", marksReading: true, progress: 68))
        PosterCover(book: .preview, label: PosterLabel(caption: "Abandonné", dimming: PosterLabel.setAsideDimming, isGreyed: true))
    }
    .padding()
    .background(.black)
}

#Preview {
    HStack(spacing: 13) {
        PosterCover(book: .preview, caption: "Tome 1")
        PosterCover(book: .previewFromShelf, caption: "10 jours")
        PosterCover(book: Book(id: "3", title: "L'écorchée", authors: ["Donato Carrisi"], status: .toRead), caption: "Tome 2")
    }
    .padding()
}

#Preview("Under a pill") {
    HStack(spacing: 13) {
        PosterCover(
            book: Book(id: "1", title: "Fondation", authors: ["Isaac Asimov"], status: .read),
            label: PosterLabel(caption: "Lu aujourd'hui"),
            clearsTopPill: true
        )
        PosterCover(
            book: Book(id: "2", title: "L'Assassin royal : L'Apprenti assassin", authors: ["Robin Hobb"], status: .read),
            label: PosterLabel(caption: "★★★★", rating: 4),
            clearsTopPill: true
        )
    }
    .padding()
    .background(.black)
}
