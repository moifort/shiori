// Bakes the ground of the home before the first book: a wall of bold covers,
// tilted, sharp at the top and blurred into its own colours below, as the board's
// artboard « Variantes — accueil vide » (A′) draws it. Baked once, so the page
// scrolls over a still image and never runs a live blur.
//
//   swift scripts/bake-empty-wall.swift <covers-dir> <out.jpg>
//
// <covers-dir> holds the covers by slug (`<slug>.jpg`), as the board's
// `project/covers/` does. The output is 1206 × 2622 px: a 402 × 874 pt phone at 3x.
import AppKit
import CoreImage
import CoreImage.CIFilterBuiltins

let arguments = CommandLine.arguments
guard arguments.count == 3 else {
    FileHandle.standardError.write("usage: swift scripts/bake-empty-wall.swift <covers-dir> <out.jpg>\n".data(using: .utf8)!)
    exit(2)
}
let coversDirectory = URL(fileURLWithPath: arguments[1])
let output = URL(fileURLWithPath: arguments[2])

let scale: CGFloat = 3
let size = CGSize(width: 402, height: 874)
let columns: [(offset: CGFloat, slugs: [String])] = [
    (-40, ["seul-sur-mars", "foret-sombre", "messie-de-dune", "red-rising", "piranesi-en", "klara"]),
    (-110, ["klara", "the-martian-audio", "androides", "hyperion", "fondation", "trois-corps"]),
    (-20, ["trois-corps", "nuit-des-temps", "servante-ecarlate", "dune", "golden-son", "seul-sur-mars"]),
    (-90, ["fondation", "ubik", "1984", "projet-derniere-chance", "foret-sombre", "the-martian-audio"]),
    (-60, ["dcc-01", "golden-son", "morning-star", "seul-sur-mars", "messie-de-dune", "nuit-des-temps"]),
    (-130, ["dune", "red-rising", "klara", "trois-corps", "androides", "fondation", "1984"]),
]
let cover = CGSize(width: 92, height: 138)
let gap: CGFloat = 10

func cgImage(_ slug: String) -> CGImage {
    let url = coversDirectory.appendingPathComponent("\(slug).jpg")
    guard let image = NSImage(contentsOf: url),
          let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil)
    else { fatalError("missing cover \(url.path)") }
    return cg
}

let pixels = CGSize(width: size.width * scale, height: size.height * scale)
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let context = CGContext(
    data: nil, width: Int(pixels.width), height: Int(pixels.height), bitsPerComponent: 8, bytesPerRow: 0,
    space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
)!
// Points, top-left origin, as the board lays the wall out.
context.translateBy(x: 0, y: pixels.height)
context.scaleBy(x: scale, y: -scale)
context.setFillColor(CGColor(gray: 0, alpha: 1))
context.fill(CGRect(origin: .zero, size: size))

// The wall: 60 pt past each side, 30 above, turned 8° about its top centre.
let wall = CGRect(x: -60, y: -30, width: size.width + 120, height: size.height + 30)
context.saveGState()
context.translateBy(x: wall.midX, y: wall.minY)
context.rotate(by: -8 * .pi / 180)
context.translateBy(x: -wall.midX, y: -wall.minY)
for (index, column) in columns.enumerated() {
    let x = wall.minX + CGFloat(index) * (cover.width + gap)
    for (row, slug) in column.slugs.enumerated() {
        let frame = CGRect(
            x: x, y: wall.minY + column.offset + CGFloat(row) * (cover.height + gap),
            width: cover.width, height: cover.height
        )
        context.saveGState()
        context.setShadow(offset: CGSize(width: 0, height: 8), blur: 20, color: CGColor(gray: 0, alpha: 0.45))
        context.addPath(CGPath(roundedRect: frame, cornerWidth: 6, cornerHeight: 6, transform: nil))
        context.fillPath()
        context.restoreGState()
        context.saveGState()
        context.addPath(CGPath(roundedRect: frame, cornerWidth: 6, cornerHeight: 6, transform: nil))
        context.clip()
        // Drawn upright in the flipped context.
        context.translateBy(x: frame.minX, y: frame.maxY)
        context.scaleBy(x: 1, y: -1)
        let image = cgImage(slug)
        let fill = max(frame.width / CGFloat(image.width), frame.height / CGFloat(image.height))
        let drawn = CGSize(width: CGFloat(image.width) * fill, height: CGFloat(image.height) * fill)
        context.draw(image, in: CGRect(
            x: (frame.width - drawn.width) / 2, y: (frame.height - drawn.height) / 2,
            width: drawn.width, height: drawn.height
        ))
        context.restoreGState()
    }
}
context.restoreGState()

// Sharp over the top, then its own blur, saturated, from 14 % to 34 % of the height.
let sharp = CIImage(cgImage: context.makeImage()!)
let extent = sharp.extent
let blurred = sharp.clampedToExtent()
    .applyingGaussianBlur(sigma: 36 * scale)
    .applyingFilter("CIColorControls", parameters: [kCIInputSaturationKey: 1.9])
    .cropped(to: extent)
let fade = CIFilter.smoothLinearGradient()
// Core Image counts from the foot.
fade.point0 = CGPoint(x: 0, y: extent.height * (1 - 0.14))
fade.point1 = CGPoint(x: 0, y: extent.height * (1 - 0.34))
fade.color0 = CIColor.clear
fade.color1 = CIColor.white
let baked = blurred.applyingFilter("CIBlendWithAlphaMask", parameters: [
    kCIInputBackgroundImageKey: sharp,
    kCIInputMaskImageKey: fade.outputImage!.cropped(to: extent),
])

let ci = CIContext()
try ci.writeJPEGRepresentation(
    of: baked, to: output, colorSpace: space,
    options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.82]
)
print("wrote \(output.path)")
