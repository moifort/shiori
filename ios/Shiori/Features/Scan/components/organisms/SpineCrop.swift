import SwiftUI

/// A book of a shelf photo the model could not read, as the reader sees it on
/// the shelf: its spine cut out of the photo, upright and whole, in a cover's
/// frame. A spine is tall and narrow, so it is fitted, never stretched or
/// cropped, over a blur of itself that fills the rest of the frame.
struct SpineCrop: View {
    let image: UIImage?
    var width: CGFloat = 40

    private var height: CGFloat { width * 1.5 }

    var body: some View {
        ZStack {
            Color(.secondarySystemFill)
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
                    .blur(radius: 8)
                    .frame(width: width, height: height)
                    .clipped()
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .padding(.vertical, 2)
                    .shadow(color: .black.opacity(0.35), radius: 1)
            }
        }
        .frame(width: width, height: height)
        .clipShape(.rect(cornerRadius: 3, style: .continuous))
        .accessibilityHidden(true)
    }
}

#if DEBUG
#Preview {
    HStack(spacing: 14) {
        ForEach(ShelfImportFixtures.books.filter { !$0.isNamed }) { book in
            SpineCrop(image: ShelfImportFixtures.crop(of: book))
        }
        SpineCrop(image: nil)
    }
    .padding()
    .preferredColorScheme(.dark)
}
#endif
