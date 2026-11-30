import CoreImage
import CoreImage.CIFilterBuiltins
import SwiftUI
import UIKit

/// The top of the statistics: the covers of the books read laid as a tilted
/// wall, its foot melting into a blur of itself, the figures set on the blur.
///
/// The wall and its blur are each drawn once into a plain image, off the main
/// thread, when the covers are in: a live blur over two dozen covers would be
/// computed again on every frame of the scroll. Until they are, the tiles stand
/// as faint shapes, which is also the wall of a reader with nothing read yet.
struct StatisticsWall<Content: View>: View {
    /// The covers to lay, the last read first. Fewer than the wall holds are
    /// laid again; none leaves the empty shapes.
    let covers: [URL]
    @ViewBuilder let content: () -> Content

    static var height: CGFloat { 560 }

    @State private var rendered: CoverWallRender.Images?
    @Environment(\.displayScale) private var displayScale

    var body: some View {
        GeometryReader { proxy in
            let size = CGSize(width: proxy.size.width, height: Self.height)
            let key = CoverWallRender.key(covers, size: size, scale: displayScale)
            // The wall drawn last time, in memory or on disk, stands from the
            // first frame: the shapes show only when there is none to show.
            let shown = rendered ?? (covers.isEmpty ? nil : CoverWallRender.cached(key))
            ZStack(alignment: .bottomLeading) {
                ZStack {
                    if let rendered = shown {
                        Image(uiImage: rendered.sharp).resizable()
                        Image(uiImage: rendered.blurred).resizable()
                            .transition(.opacity)
                    } else if size.width > 0 {
                        CoverWallShapes(size: size)
                    }
                }
                .frame(width: size.width, height: size.height)
                // A wall drawn now fades in over the shapes or the wall before it; one
                // already drawn, found in memory or on disk, stands at once.
                .animation(rendered == nil ? nil : .smooth(duration: 0.4), value: shown)
                .overlay(alignment: .bottom) { PageFade() }
                .accessibilityHidden(true)

                content()
                    .padding(.horizontal, 20)
                    .padding(.bottom, 40)
            }
            .task(id: key) {
                guard !covers.isEmpty else {
                    rendered = nil
                    return
                }
                if let cached = CoverWallRender.cached(key) {
                    rendered = cached
                    return
                }
                let images = await CoverWallRender.images(covers, size: size, scale: displayScale)
                // A wall already on screen gives way to the new one smoothly.
                if let images { rendered = images }
            }
        }
        .frame(height: Self.height)
    }
}

/// The wall as faint shapes: while the covers load, and for a reader who has
/// finished no book yet.
private struct CoverWallShapes: View {
    let size: CGSize

    var body: some View {
        Canvas { context, _ in
            context.transform = CoverWallLayout.transform(in: size)
            CoverWallLayout.place(in: size) { rect, _ in
                context.fill(
                    Path(roundedRect: rect, cornerRadius: 4),
                    with: .color(.white.opacity(0.08))
                )
            }
        }
        .frame(width: size.width, height: size.height)
    }
}

/// Clears to the page along a smoothstep at the wall's foot, as a hero does:
/// a straight ramp shows its two ends as lines.
private struct PageFade: View {
    var body: some View {
        LinearGradient(
            stops: (0...12).map { step in
                let t = Double(step) / 12
                return .init(color: .black.opacity(t * t * (3 - 2 * t)), location: t)
            },
            startPoint: .top,
            endPoint: .bottom
        )
        .frame(height: 60)
        .allowsHitTesting(false)
    }
}

/// Where each tile of the wall stands: five rows of five, every other row
/// pushed half a tile along, the whole turned a little and scaled up past the
/// edges so no corner shows.
enum CoverWallLayout {
    static let tile = CGSize(width: 88, height: 132)
    static let gap: CGFloat = 8
    static let rows = 5
    static let columns = 5
    static let angle = Angle.degrees(-6)
    static let scale: CGFloat = 1.12

    /// Calls `draw` with each tile's rectangle in the wall's own frame, and its
    /// index, under the turn and scale `transform` gives.
    static func place(in size: CGSize, draw: (CGRect, Int) -> Void) {
        var index = 0
        for row in 0..<rows {
            for column in 0..<columns {
                let x = -34 + CGFloat(column) * (tile.width + gap) + (row.isMultiple(of: 2) ? 0 : 24)
                let y = -30 + CGFloat(row) * (tile.height + gap)
                // Spread over the width the phone gives, the layout's 402 points kept as its scale.
                let stretch = size.width / 402
                draw(CGRect(x: x * stretch, y: y, width: tile.width * stretch, height: tile.height), index)
                index += 1
            }
        }
    }

    static func transform(in size: CGSize) -> CGAffineTransform {
        let anchor = CGPoint(x: size.width * 0.5, y: size.height * 0.4)
        return CGAffineTransform(translationX: anchor.x, y: anchor.y)
            .rotated(by: angle.radians)
            .scaledBy(x: scale, y: scale)
            .translatedBy(x: -anchor.x, y: -anchor.y)
    }

    static var tileCount: Int { rows * columns }
}

/// The wall drawn into two images: the covers sharp, and the same wall
/// blurred, transparent above its foot. Kept in memory by the covers and the
/// size, so coming back to the page draws it again on the first frame, and
/// the last one on disk beside the snapshots, so a cold launch does too
/// instead of decoding two dozen covers and blurring them again.
enum CoverWallRender {
    struct Images: Equatable {
        let sharp: UIImage
        let blurred: UIImage
    }

    private nonisolated(unsafe) static let cache: NSCache<NSString, Box> = {
        let cache = NSCache<NSString, Box>()
        cache.countLimit = 4
        return cache
    }()

    private final class Box {
        let images: Images
        init(_ images: Images) { self.images = images }
    }

    private static let context = CIContext(options: [.cacheIntermediates: false])

    static func key(_ covers: [URL], size: CGSize, scale: CGFloat) -> String {
        covers.prefix(CoverWallLayout.tileCount).map(CoverImages.key(for:)).joined(separator: "|")
            + "@\(Int(size.width))x\(Int(size.height))x\(Int(scale))"
    }

    /// The wall already drawn for `key`: from memory, else the one kept on
    /// disk when it was drawn for the same covers at the same size.
    /// Synchronous, so the page's first frame carries it.
    static func cached(_ key: String) -> Images? {
        if let box = cache.object(forKey: key as NSString) { return box.images }
        guard let images = WallFile.read(key) else { return nil }
        cache.setObject(Box(images), forKey: key as NSString)
        return images
    }

    static func images(_ covers: [URL], size: CGSize, scale: CGFloat) async -> Images? {
        let keyString = key(covers, size: size, scale: scale)
        let key = keyString as NSString
        if let box = cache.object(forKey: key) { return box.images }
        let urls = Array(covers.prefix(CoverWallLayout.tileCount))
        // Decoded at the size a tile is drawn; the covers already on the
        // shelves come from the disk cache, the others in parallel.
        let pixels = Int(CoverWallLayout.tile.height * scale)
        let loaded = await withTaskGroup(of: (Int, UIImage?).self) { group in
            for (index, url) in urls.enumerated() {
                group.addTask { (index, try? await CoverImages.load(url, maxPixelSize: pixels)) }
            }
            var images = [UIImage?](repeating: nil, count: urls.count)
            for await (index, image) in group { images[index] = image }
            return images
        }
        let covers = loaded.compactMap { $0 }
        guard !covers.isEmpty, !Task.isCancelled else { return nil }
        let images = await Task.detached(priority: .userInitiated) {
            drawn(covers, size: size, scale: scale)
        }.value
        if let images {
            cache.setObject(Box(images), forKey: key)
            Task.detached(priority: .utility) { WallFile.write(images, key: keyString) }
        }
        return images
    }

    /// The last wall drawn, on disk in the snapshots' folder: cleared with
    /// them at sign-out, since it is made of the reader's covers. One wall
    /// only — the page draws one — its key beside it, so a wall drawn for
    /// other covers or another size is never shown.
    private enum WallFile {
        private static var folder: URL { SnapshotCaches.folder }
        private static var keyFile: URL { folder.appending(path: "statistics-wall.key") }
        private static var sharpFile: URL { folder.appending(path: "statistics-wall.jpg") }
        private static var blurredFile: URL { folder.appending(path: "statistics-wall-blur.png") }

        static func read(_ key: String) -> Images? {
            #if DEBUG
            if Showcase.isOn { return nil }
            #endif
            guard let stored = try? String(contentsOf: keyFile, encoding: .utf8), stored == key,
                  let sharpData = try? Data(contentsOf: sharpFile),
                  let blurredData = try? Data(contentsOf: blurredFile),
                  let sharp = UIImage(data: sharpData)?.preparingForDisplay(),
                  let blurred = UIImage(data: blurredData)?.preparingForDisplay()
            else { return nil }
            return Images(sharp: sharp, blurred: blurred)
        }

        static func write(_ images: Images, key: String) {
            #if DEBUG
            if Showcase.isOn { return }
            #endif
            // The sharp wall is opaque, a JPEG; the blur keeps its alpha.
            guard let sharp = images.sharp.jpegData(compressionQuality: 0.85),
                  let blurred = images.blurred.pngData()
            else { return }
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            // The key last: a wall half written is never taken for a whole one.
            try? FileManager.default.removeItem(at: keyFile)
            try? sharp.write(to: sharpFile, options: .atomic)
            try? blurred.write(to: blurredFile, options: .atomic)
            try? Data(key.utf8).write(to: keyFile, options: .atomic)
        }
    }

    private static func drawn(_ covers: [UIImage], size: CGSize, scale: CGFloat) -> Images? {
        let format = UIGraphicsImageRendererFormat()
        format.scale = scale
        format.opaque = true
        let sharp = UIGraphicsImageRenderer(size: size, format: format).image { renderer in
            let context = renderer.cgContext
            UIColor.black.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            context.concatenate(CoverWallLayout.transform(in: size))
            CoverWallLayout.place(in: size) { rect, index in
                let cover = covers[index % covers.count]
                context.saveGState()
                UIBezierPath(roundedRect: rect, cornerRadius: 4).addClip()
                cover.draw(in: filling(rect, with: cover.size))
                context.restoreGState()
            }
        }
        guard let blurred = melted(sharp, size: size) else { return nil }
        return Images(sharp: sharp, blurred: blurred)
    }

    /// The image's rectangle filling `rect`, centred, as `scaledToFill` draws it.
    private static func filling(_ rect: CGRect, with size: CGSize) -> CGRect {
        let ratio = max(rect.width / size.width, rect.height / size.height)
        let drawn = CGSize(width: size.width * ratio, height: size.height * ratio)
        return CGRect(
            x: rect.midX - drawn.width / 2,
            y: rect.midY - drawn.height / 2,
            width: drawn.width,
            height: drawn.height
        )
    }

    /// The wall blurred at one pixel a point — a blur keeps no detail to lose —
    /// faded in from 38 % of its height to 76 %, along a smoothstep: the
    /// figures sit on the blur of the covers, nothing darkens them.
    private static func melted(_ wall: UIImage, size: CGSize) -> UIImage? {
        guard let source = wall.cgImage.map(CIImage.init(cgImage:)) else { return nil }
        let canvas = CGRect(origin: .zero, size: size)
        let reduced = source.transformed(by: CGAffineTransform(
            scaleX: size.width / source.extent.width,
            y: size.height / source.extent.height
        ))
        let blurred = reduced
            .clampedToExtent()
            .applyingGaussianBlur(sigma: 22)
            .applyingFilter("CIColorControls", parameters: [
                kCIInputSaturationKey: 1.3,
                kCIInputBrightnessKey: -0.06,
            ])
            .cropped(to: canvas)
        // Core Image counts from the foot.
        let fade = CIFilter.smoothLinearGradient()
        fade.point0 = CGPoint(x: 0, y: size.height * (1 - 0.38))
        fade.point1 = CGPoint(x: 0, y: size.height * (1 - 0.76))
        fade.color0 = CIColor.clear
        fade.color1 = CIColor.white
        guard let mask = fade.outputImage?.cropped(to: canvas) else { return nil }
        let output = blurred.applyingFilter("CIBlendWithAlphaMask", parameters: [
            kCIInputBackgroundImageKey: CIImage.empty(),
            kCIInputMaskImageKey: mask,
        ])
        return context.createCGImage(output, from: canvas).map(UIImage.init(cgImage:))
    }
}

#Preview("Empty wall") {
    ScrollView {
        StatisticsWall(covers: []) {
            Text("Aucun livre lu").font(.largeTitle.bold())
        }
    }
    .background(.black)
    .environment(\.colorScheme, .dark)
}
