#!/usr/bin/env swift
// Composes the App Store preview from the scenes scripts/film-app-preview.ts filmed,
// as a product demo rather than a screen recording: the app floats on the
// icon's midnight blue, the camera closes in on what the hand does, each touch
// shows as a soft ring, captions rise in, shots dissolve into each other, and
// a closing card names the app.
//
//   swift scripts/compose-app-preview.swift <plan.json> <out.mov>
//
// The plan (scripts/cut-app-preview.ts writes it) says which pieces of each
// film to keep, at what rate, and when, in the shot's own output time, the
// hand touched and the camera should look.
//
// Every frame is drawn here, one by one, rather than by the Core Animation
// tool of an export session: that tool ignores a mask or a corner radius on
// the video layer, so the film's square corners poked out of the phone's
// rounded screen, and an opaque layer under the film blacked it out in a
// multi-shot export. Drawn by hand, the film is clipped by a real rounded
// path and nothing is left to the exporter.
import AVFoundation
import AppKit
import CoreGraphics

struct Plan: Decodable {
    struct Piece: Decodable { let from: Double; let to: Double; let rate: Double }
    struct Event: Decodable {
        let kind: String
        let t: Double
        let x: Double?
        let y: Double?
        let zoom: Double?
        /// The region to frame: [x0, y0, x1, y1], fractions of the screen.
        let rect: [Double]?
    }
    struct Shot: Decodable {
        let film: String
        let title: String
        let pieces: [Piece]
        let events: [Event]
    }
    let width: Double
    let height: Double
    let fps: Int32
    let fade: Double
    let icon: String
    let endTitle: String
    let endSubtitle: String
    let endDuration: Double
    let shots: [Shot]
}

let arguments = CommandLine.arguments
guard arguments.count == 3 else {
    FileHandle.standardError.write("usage: compose-app-preview.swift <plan.json> <out.mov>\n".data(using: .utf8)!)
    exit(1)
}
let plan = try JSONDecoder().decode(Plan.self, from: Data(contentsOf: URL(fileURLWithPath: arguments[1])))
let outputURL = URL(fileURLWithPath: arguments[2])
try? FileManager.default.removeItem(at: outputURL)

let size = CGSize(width: plan.width, height: plan.height)
let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!
func warn(_ message: String) { FileHandle.standardError.write("\(message)\n".data(using: .utf8)!) }

// MARK: - Timing

/// Where each shot starts and how long it lasts, in the preview: each one
/// starts a fade before the previous ends, the two dissolving.
var shotTimes: [(start: Double, duration: Double)] = []
var cursor = 0.0
for (index, shot) in plan.shots.enumerated() {
    let start = index == 0 ? 0 : cursor - plan.fade
    let length = shot.pieces.reduce(0) { $0 + ($1.to - $1.from) / $1.rate }
    shotTimes.append((start, length))
    cursor = start + length
}
let total = cursor + plan.endDuration - plan.fade
let endStart = total - plan.endDuration

/// A cubic Bézier timing curve, as Core Animation's named ones.
struct Timing {
    let x1: Double, y1: Double, x2: Double, y2: Double
    static let easeInOut = Timing(x1: 0.42, y1: 0, x2: 0.58, y2: 1)
    static let easeOut = Timing(x1: 0, y1: 0, x2: 0.58, y2: 1)
    static let easeIn = Timing(x1: 0.42, y1: 0, x2: 1, y2: 1)
    static let linear = Timing(x1: 0, y1: 0, x2: 1, y2: 1)
    func callAsFunction(_ x: Double) -> Double {
        let x = min(max(x, 0), 1)
        func bezier(_ t: Double, _ a: Double, _ b: Double) -> Double {
            3 * (1 - t) * (1 - t) * t * a + 3 * (1 - t) * t * t * b + t * t * t
        }
        var low = 0.0, high = 1.0
        for _ in 0..<40 {
            let mid = (low + high) / 2
            if bezier(mid, x1, x2) < x { low = mid } else { high = mid }
        }
        return bezier((low + high) / 2, y1, y2)
    }
}

/// How far along an animation is at `now`, eased; held before and after.
func progress(_ now: Double, start: Double, duration: Double, _ timing: Timing = .easeInOut) -> Double {
    timing((now - start) / duration)
}

/// A spring, Apple-like (damping 16, stiffness 140, mass 1): a quick rise and
/// a settle without bounce. 1 at the start, 0 once settled.
func spring(_ now: Double, start: Double) -> Double {
    let t = now - start
    if t <= 0 { return 1 }
    let omega = sqrt(140.0), zeta = 16 / (2 * sqrt(140.0))
    let damped = omega * sqrt(1 - zeta * zeta)
    return exp(-zeta * omega * t) * (cos(damped * t) + zeta * omega / damped * sin(damped * t))
}

// MARK: - The stage

let midnight = CGColor(red: 0.07, green: 0.11, blue: 0.26, alpha: 1)
let deep = CGColor(red: 0.02, green: 0.03, blue: 0.08, alpha: 1)

/// Where the captions end and the phone's stage begins.
let captionBottom = 250.0

/// The phone, an iPhone 17 Pro Max drawn to its own proportions (440x956-point
/// display, a black border, a titanium band, the Dynamic Island): the film
/// plays in its screen.
let screenHeight = size.height - captionBottom - 120
let point = screenHeight / 956
let screenWidth = 440 * point
let borderWidth = 7 * point
let bandWidth = 4.5 * point
let screenRadius = 55 * point
let cardRect = CGRect(
    x: (size.width - screenWidth) / 2, y: captionBottom + 40 + borderWidth + bandWidth,
    width: screenWidth, height: screenHeight
)
let cardCentre = CGPoint(x: cardRect.midX, y: cardRect.midY)
let glassRect = cardRect.insetBy(dx: -borderWidth, dy: -borderWidth)
let bodyRect = glassRect.insetBy(dx: -bandWidth, dy: -bandWidth)
let islandRect = CGRect(x: cardRect.midX - 63 * point, y: cardRect.minY + 11 * point, width: 126 * point, height: 37 * point)

func roundedPath(_ rect: CGRect, _ radius: Double) -> CGPath {
    CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
}
let bodyPath = roundedPath(bodyRect, screenRadius + borderWidth + bandWidth)
let glassPath = roundedPath(glassRect, screenRadius + borderWidth)
let screenPath = roundedPath(cardRect, screenRadius)
let buttonsPath: CGPath = {
    let path = CGMutablePath()
    let depth = bandWidth * 0.9
    for (top, length) in [(140.0, 34.0), (200.0, 62.0), (275.0, 62.0)] {
        path.addPath(roundedPath(CGRect(x: bodyRect.minX - depth, y: bodyRect.minY + top * point, width: depth * 2, height: length * point), depth))
    }
    for (top, length) in [(220.0, 98.0), (560.0, 70.0)] {
        path.addPath(roundedPath(CGRect(x: bodyRect.maxX - depth, y: bodyRect.minY + top * point, width: depth * 2, height: length * point), depth))
    }
    return path
}()
let bandGradient = CGGradient(
    colorsSpace: sRGB,
    colors: [
        CGColor(red: 0.62, green: 0.62, blue: 0.66, alpha: 1), CGColor(red: 0.3, green: 0.3, blue: 0.33, alpha: 1),
        CGColor(red: 0.52, green: 0.52, blue: 0.56, alpha: 1), CGColor(red: 0.24, green: 0.24, blue: 0.27, alpha: 1),
    ] as CFArray,
    locations: [0, 0.35, 0.7, 1]
)!
let backgroundGradient = CGGradient(colorsSpace: sRGB, colors: [midnight, deep] as CFArray, locations: [0, 1])!
let glowGradient = CGGradient(
    colorsSpace: sRGB,
    colors: [CGColor(red: 0.35, green: 0.45, blue: 0.95, alpha: 0.35), CGColor(red: 0.2, green: 0.3, blue: 0.8, alpha: 0)] as CFArray,
    locations: [0, 1]
)!
/// The scrim that keeps the captions readable over a phone the camera pushed in on.
let scrimGradient = CGGradient(
    colorsSpace: sRGB,
    colors: [midnight, midnight, CGColor(red: 0.07, green: 0.11, blue: 0.26, alpha: 0)] as CFArray,
    locations: [0, 0.65, 1]
)!

/// An offscreen drawing in the stage's orientation (y down), at `scale`
/// pixels per unit, returned as an upright image.
func drawImage(width: Double, height: Double, scale: Double, _ draw: (CGContext) -> Void) -> CGImage {
    let context = CGContext(
        data: nil, width: Int(ceil(width * scale)), height: Int(ceil(height * scale)), bitsPerComponent: 8, bytesPerRow: 0,
        space: sRGB, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    context.translateBy(x: 0, y: ceil(height * scale))
    context.scaleBy(x: scale, y: -scale)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: true)
    draw(context)
    NSGraphicsContext.restoreGraphicsState()
    return context.makeImage()!
}

/// Draws an upright image into a y-down context.
func place(_ image: CGImage, in rect: CGRect, of context: CGContext) {
    context.saveGState()
    context.translateBy(x: rect.minX, y: rect.maxY)
    context.scaleBy(x: 1, y: -1)
    context.draw(image, in: CGRect(origin: .zero, size: rect.size))
    context.restoreGState()
}

/// A centred line of text, drawn once into an image.
func textImage(_ string: String, size points: Double, weight: NSFont.Weight, alpha: Double, width: Double) -> (image: CGImage, size: CGSize) {
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .center
    let text = NSAttributedString(string: string, attributes: [
        .font: NSFont.systemFont(ofSize: points, weight: weight),
        .foregroundColor: NSColor.white.withAlphaComponent(alpha),
        .paragraphStyle: paragraph,
    ])
    let bounds = text.boundingRect(with: NSSize(width: width, height: 1000), options: [.usesLineFragmentOrigin])
    let height = ceil(bounds.height) + 8
    let image = drawImage(width: width, height: height, scale: 2) { _ in
        text.draw(with: NSRect(x: 0, y: 4, width: width, height: height - 8), options: [.usesLineFragmentOrigin])
    }
    return (image, CGSize(width: width, height: height))
}

/// The status bar ReplayKit does not film: the time left of the island,
/// signal, Wi-Fi and a full battery right of it, white as on the app's dark
/// screens. Drawn in points at three times the stage's scale, so the camera's
/// push-in keeps it crisp.
let statusBarHeight = 60.0
let statusBar: CGImage = drawImage(width: 440, height: statusBarHeight, scale: point * 3) { context in
    let centreY = 29.5
    let white = CGColor(red: 1, green: 1, blue: 1, alpha: 1)
    let clock = NSAttributedString(string: "9:41", attributes: [
        .font: NSFont.systemFont(ofSize: 17, weight: .semibold), .foregroundColor: NSColor.white,
    ])
    let clockSize = clock.size()
    clock.draw(at: NSPoint(x: 92 - clockSize.width / 2, y: centreY - clockSize.height / 2))

    var x = 312.0
    context.setFillColor(white)
    // Signal: four bars, rising.
    for (index, height) in [4.5, 6.5, 9.0, 11.5].enumerated() {
        let bar = CGRect(x: x + Double(index) * 5, y: centreY + 5.75 - height, width: 3, height: height)
        context.addPath(roundedPath(bar, 1))
    }
    context.fillPath()
    x += 18 + 5.5
    // Wi-Fi: a sector and two arcs fanning up from one point.
    let origin = CGPoint(x: x + 8, y: centreY + 5.5)
    let spread = Double.pi / 4
    context.move(to: origin)
    context.addArc(center: origin, radius: 4.4, startAngle: -.pi / 2 - spread, endAngle: -.pi / 2 + spread, clockwise: false)
    context.closePath()
    context.fillPath()
    context.setStrokeColor(white)
    context.setLineWidth(2.4)
    context.setLineCap(.round)
    for radius in [7.8, 11.4] {
        context.addArc(center: origin, radius: radius, startAngle: -.pi / 2 - spread + 0.06, endAngle: -.pi / 2 + spread - 0.06, clockwise: false)
        context.strokePath()
    }
    x += 16 + 5.5
    // Battery: a dim outline and nub, a full white charge.
    let battery = CGRect(x: x, y: centreY - 6, width: 25, height: 12)
    context.setStrokeColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.4))
    context.setLineWidth(1)
    context.addPath(roundedPath(battery.insetBy(dx: 0.5, dy: 0.5), 3.8))
    context.strokePath()
    context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.4))
    context.addPath(roundedPath(CGRect(x: battery.maxX + 1, y: centreY - 2, width: 1.6, height: 4), 0.8))
    context.fillPath()
    context.setFillColor(white)
    context.addPath(roundedPath(battery.insetBy(dx: 2, dy: 2), 2.2))
    context.fillPath()
}

// MARK: - The films

/// One piece of a film, decoded in order. The films are variable frame rate:
/// the frame shown at a time is the last one at or before it.
final class Reel {
    let reader: AVAssetReader
    let output: AVAssetReaderTrackOutput
    var current: (time: Double, image: CGImage)?
    var next: CMSampleBuffer?
    var finished = false

    init(film: String, from: Double) {
        let asset = AVURLAsset(url: URL(fileURLWithPath: film))
        guard let track = asset.tracks(withMediaType: .video).first else { fatalError("no video in \(film)") }
        reader = try! AVAssetReader(asset: asset)
        reader.timeRange = CMTimeRange(start: CMTime(seconds: max(0, from - 0.2), preferredTimescale: 600), end: asset.duration)
        output = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
        output.alwaysCopiesSampleData = false
        reader.add(output)
        guard reader.startReading() else { fatalError("cannot read \(film): \(String(describing: reader.error))") }
        advance()
    }

    private func advance() {
        next = nil
        while !finished {
            guard let buffer = output.copyNextSampleBuffer() else { finished = true; return }
            if CMSampleBufferGetImageBuffer(buffer) != nil { next = buffer; return }
        }
    }

    func frame(at seconds: Double) -> CGImage? {
        while let buffer = next {
            let time = CMSampleBufferGetPresentationTimeStamp(buffer).seconds
            if current != nil, time > seconds + 0.0005 { break }
            current = (time, Reel.image(of: buffer))
            advance()
        }
        return current?.image
    }

    static func image(of buffer: CMSampleBuffer) -> CGImage {
        let pixels = CMSampleBufferGetImageBuffer(buffer)!
        CVPixelBufferLockBaseAddress(pixels, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
        let rowBytes = CVPixelBufferGetBytesPerRow(pixels)
        let height = CVPixelBufferGetHeight(pixels)
        // Copied: the reader recycles its buffers.
        let data = Data(bytes: CVPixelBufferGetBaseAddress(pixels)!, count: rowBytes * height)
        return CGImage(
            width: CVPixelBufferGetWidth(pixels), height: height, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: rowBytes,
            space: sRGB, bitmapInfo: CGBitmapInfo(rawValue: CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.noneSkipFirst.rawValue),
            provider: CGDataProvider(data: data as CFData)!, decode: nil, shouldInterpolate: true, intent: .defaultIntent
        )!
    }
}

var reels: [Int: [Reel]] = [:]
/// The shot's frame `local` seconds into it: past its last piece, the film
/// runs on into the held tail the cut added.
func film(_ index: Int, at local: Double) -> CGImage? {
    let shot = plan.shots[index]
    if reels[index] == nil { reels[index] = shot.pieces.map { Reel(film: shot.film, from: $0.from) } }
    var elapsed = 0.0
    for (number, piece) in shot.pieces.enumerated() {
        let length = (piece.to - piece.from) / piece.rate
        if local < elapsed + length || number == shot.pieces.count - 1 {
            return reels[index]![number].frame(at: piece.from + max(0, local - elapsed) * piece.rate)
        }
        elapsed += length
    }
    return nil
}
/// Shots whose film is over, closed so only two readers stay open.
func release(before index: Int) { for key in reels.keys where key < index { reels[key] = nil } }

// MARK: - The camera

/// The camera as a scale and a shift of the stage: a point p lands at s·p + t.
struct Camera {
    var scale: Double, x: Double, y: Double
    static let rest = Camera(scale: 1, x: 0, y: 0)
    /// Scaled by `scale` around a point.
    static func zoom(_ scale: Double, around centre: CGPoint) -> Camera {
        Camera(scale: scale, x: centre.x * (1 - scale), y: centre.y * (1 - scale))
    }
    func mixed(with other: Camera, _ amount: Double) -> Camera {
        Camera(scale: scale + (other.scale - scale) * amount, x: x + (other.x - x) * amount, y: y + (other.y - y) * amount)
    }
    var transform: CGAffineTransform { CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: x, ty: y) }
    var isRest: Bool { abs(scale - 1) < 1e-6 && abs(x) < 1e-6 && abs(y) < 1e-6 }
}

/// The camera framing a region of the screen, centred in the stage below the
/// captions. It never zooms past the point where the screen spans the frame's
/// width, so nothing on a row is ever cut at the sides; it pans vertically
/// only as far as the phone keeps covering the stage's top and bottom.
func framing(region: CGRect) -> Camera {
    let visible = CGRect(x: 0, y: captionBottom, width: size.width, height: size.height - captionBottom)
    let rect = CGRect(
        x: cardRect.minX + region.minX * cardRect.width, y: cardRect.minY + region.minY * cardRect.height,
        width: region.width * cardRect.width, height: region.height * cardRect.height
    )
    let widest = size.width / cardRect.width
    let zoom = max(1, min(widest, visible.width * 0.92 / rect.width, visible.height * 0.86 / rect.height))
    let base = Camera.zoom(zoom, around: cardCentre)
    func landed(_ y: Double) -> Double { base.scale * y + base.y }
    // Horizontally the screen stays whole in the frame, centred when it can.
    let screenLeft = base.scale * cardRect.minX + base.x
    let screenRight = base.scale * cardRect.maxX + base.x
    var shiftX = visible.midX - (base.scale * rect.midX + base.x)
    shiftX = min(max(shiftX, visible.minX - screenLeft), visible.maxX - screenRight)
    if screenRight - screenLeft >= visible.width { shiftX = visible.midX - (screenLeft + screenRight) / 2 }
    var shiftY = visible.midY - landed(rect.midY)
    let top = landed(bodyRect.minY), bottom = landed(bodyRect.maxY)
    if bottom - top >= visible.height {
        shiftY = min(visible.minY - top, max(visible.maxY - bottom, shiftY))
    }
    return Camera(scale: base.scale, x: base.x + shiftX, y: base.y + shiftY)
}

let focusDuration = 0.75
let unfocusDuration = 0.65

/// The camera's path: keys eased one into the next.
var cameraKeys: [(time: Double, camera: Camera)] = [
    (0, .zoom(0.9, around: CGPoint(x: size.width / 2, y: size.height / 2))), (0.55, .rest),
]
var currentCamera = Camera.rest
func move(to target: Camera, at start: Double, duration: Double) {
    let begin = max(start, (cameraKeys.last?.time ?? 0) + 0.01)
    cameraKeys.append((begin, currentCamera))
    cameraKeys.append((begin + duration, target))
    currentCamera = target
}

struct Ring { let time: Double; let x: Double; let y: Double }
var rings: [Ring] = []

for (index, shot) in plan.shots.enumerated() {
    let times = shotTimes[index]
    // The camera is back at rest before the shot dissolves into the next (or
    // into the closing card): a push-in never carries over a scene change.
    let deadline = index == plan.shots.count - 1 ? endStart - 0.1 : times.start + times.duration - plan.fade
    let lastUnfocus = deadline - unfocusDuration
    for event in shot.events.sorted(by: { $0.t < $1.t }) {
        let t = times.start + event.t
        switch event.kind {
        case "tap":
            guard let x = event.x, let y = event.y else { continue }
            rings.append(Ring(time: t, x: x, y: y))
        case "focus":
            let region: CGRect
            if let rect = event.rect, rect.count == 4 {
                region = CGRect(x: rect[0], y: rect[1], width: rect[2] - rect[0], height: rect[3] - rect[1])
            } else if let x = event.x, let y = event.y, let zoom = event.zoom {
                // A point and a zoom: the region that zoom shows around it.
                let width = 1 / zoom, height = 0.7 / zoom
                region = CGRect(x: x - width / 2, y: y - height / 2, width: width, height: height)
            } else { continue }
            if max(t, (cameraKeys.last?.time ?? 0) + 0.01) + focusDuration > lastUnfocus {
                warn("\(shot.film): focus at \(event.t) s dropped, it could not return to rest before the dissolve")
                continue
            }
            move(to: framing(region: region), at: t, duration: focusDuration)
        case "unfocus":
            if currentCamera.isRest { continue }
            if t > lastUnfocus { warn("\(shot.film): unfocus at \(event.t) s brought forward to reach rest before the dissolve") }
            move(to: .rest, at: min(t, lastUnfocus), duration: unfocusDuration)
        default:
            continue
        }
    }
    if !currentCamera.isRest {
        warn("\(shot.film): camera returned to rest before the dissolve")
        move(to: .rest, at: lastUnfocus, duration: unfocusDuration)
    }
}
// The closing card: the phone steps back as it fades.
move(to: .zoom(0.92, around: CGPoint(x: size.width / 2, y: size.height / 2)), at: endStart - 0.1, duration: 0.6)

func camera(at now: Double) -> Camera {
    guard let after = cameraKeys.firstIndex(where: { $0.time > now }) else { return cameraKeys.last!.camera }
    if after == 0 { return cameraKeys[0].camera }
    let from = cameraKeys[after - 1], to = cameraKeys[after]
    return from.camera.mixed(with: to.camera, progress(now, start: from.time, duration: to.time - from.time))
}

// MARK: - Captions and closing card

let captions = plan.shots.map { textImage($0.title, size: 64, weight: .bold, alpha: 1, width: size.width - 80) }
let captionCentreY = max(110, cardRect.minY / 2 + 10)
let endLines = [
    textImage(plan.endTitle, size: 88, weight: .bold, alpha: 1, width: size.width - 80),
    textImage(plan.endSubtitle, size: 40, weight: .medium, alpha: 0.75, width: size.width - 80),
]
let icon = NSImage(contentsOfFile: plan.icon)?.cgImage(forProposedRect: nil, context: nil, hints: nil)

// MARK: - A frame

func drawFrame(_ context: CGContext, at now: Double) {
    context.saveGState()
    context.translateBy(x: 0, y: size.height)
    context.scaleBy(x: 1, y: -1)
    context.interpolationQuality = .high
    context.setShouldAntialias(true)

    // The stage: midnight blue deepening down, a soft glow behind the phone.
    context.drawLinearGradient(backgroundGradient, start: .zero, end: CGPoint(x: 0, y: size.height), options: [])
    let glowCentre = CGPoint(x: size.width * 0.5, y: size.height * 0.15 + size.width * 0.8)
    context.drawRadialGradient(glowGradient, startCenter: glowCentre, startRadius: 0, endCenter: glowCentre, endRadius: size.width * 0.8, options: [])

    // The phone, under the camera.
    let phoneAlpha = progress(now, start: 0, duration: 0.5) * (1 - progress(now, start: endStart - 0.1, duration: 0.5))
    let view = camera(at: now)
    if phoneAlpha > 0.001 {
        context.saveGState()
        context.concatenate(view.transform)
        context.setAlpha(phoneAlpha)
        context.beginTransparencyLayer(auxiliaryInfo: nil)

        context.setFillColor(CGColor(red: 0.36, green: 0.36, blue: 0.39, alpha: 1))
        context.addPath(buttonsPath)
        context.fillPath()
        // Shadows ignore the transform: offset and blur in output pixels, and
        // the output's y runs up.
        context.saveGState()
        context.setShadow(
            offset: CGSize(width: 0, height: -22 * view.scale), blur: 36 * view.scale,
            color: CGColor(red: 0, green: 0, blue: 0, alpha: 0.55)
        )
        context.setFillColor(CGColor(red: 0.42, green: 0.42, blue: 0.45, alpha: 1))
        context.addPath(bodyPath)
        context.fillPath()
        context.restoreGState()
        context.saveGState()
        context.addPath(bodyPath)
        context.clip()
        context.drawLinearGradient(
            bandGradient, start: CGPoint(x: bodyRect.minX, y: bodyRect.minY), end: CGPoint(x: bodyRect.maxX, y: bodyRect.maxY), options: []
        )
        context.restoreGState()
        // The black border, whole: the film is laid inside it, so its rounded
        // edge blends into black, never into the band.
        context.setFillColor(CGColor(red: 0.02, green: 0.02, blue: 0.03, alpha: 1))
        context.addPath(glassPath)
        context.fillPath()

        // The film, clipped by the screen's rounded corners; two dissolving.
        context.saveGState()
        context.addPath(screenPath)
        context.clip()
        var showing: [(image: CGImage, alpha: Double)] = []
        for (index, times) in shotTimes.enumerated() {
            let isLast = index == shotTimes.count - 1
            let end = times.start + times.duration
            guard now >= times.start, now < end || isLast else { continue }
            guard let image = film(index, at: now - times.start) else { continue }
            let leaving = isLast ? 0 : progress(now, start: end - plan.fade, duration: plan.fade, .linear)
            showing.append((image, 1 - leaving))
            release(before: index - 1)
        }
        // The coming shot under, the leaving one fading out over it.
        for (image, alpha) in showing.reversed() {
            let scale = max(cardRect.width / Double(image.width), cardRect.height / Double(image.height))
            let width = Double(image.width) * scale, height = Double(image.height) * scale
            context.setAlpha(alpha)
            place(image, in: CGRect(x: cardRect.midX - width / 2, y: cardRect.midY - height / 2, width: width, height: height), of: context)
        }
        context.setAlpha(1)
        place(statusBar, in: CGRect(x: cardRect.minX, y: cardRect.minY, width: cardRect.width, height: statusBarHeight * point), of: context)
        context.restoreGState()

        context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
        context.addPath(roundedPath(islandRect, islandRect.height / 2))
        context.fillPath()

        // Each touch, a soft ring that swells and fades.
        for ring in rings where now > ring.time - 0.12 && now < ring.time + 0.6 {
            let alpha = progress(now, start: ring.time - 0.12, duration: 0.12, .easeOut)
                * (1 - progress(now, start: ring.time + 0.12, duration: 0.4, .easeIn))
            let scale = 0.6 + 0.65 * progress(now, start: ring.time - 0.12, duration: 0.55, .easeOut)
            let radius = 32 * scale
            let centre = CGPoint(x: cardRect.minX + ring.x * cardRect.width, y: cardRect.minY + ring.y * cardRect.height)
            let circle = CGRect(x: centre.x - radius, y: centre.y - radius, width: radius * 2, height: radius * 2)
            context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.35 * alpha))
            context.fillEllipse(in: circle)
            context.setStrokeColor(CGColor(red: 1, green: 1, blue: 1, alpha: 0.9 * alpha))
            context.setLineWidth(3 * scale)
            context.strokeEllipse(in: circle)
        }

        context.endTransparencyLayer()
        context.restoreGState()
    }

    context.drawLinearGradient(scrimGradient, start: .zero, end: CGPoint(x: 0, y: captionBottom + 60), options: [])

    // The caption rises in, then gives way to the next.
    for (index, times) in shotTimes.enumerated() {
        let shown = index == 0 ? 0 : times.start + plan.fade / 2
        let alpha = progress(now, start: shown + 0.05, duration: 0.45, .easeOut)
            * (1 - progress(now, start: times.start + times.duration - plan.fade - 0.05, duration: 0.3))
        guard alpha > 0.001 else { continue }
        let caption = captions[index]
        let rise = 36 * spring(now, start: shown + 0.05)
        context.setAlpha(alpha)
        place(caption.image, in: CGRect(
            x: (size.width - caption.size.width) / 2, y: captionCentreY + rise - caption.size.height / 2,
            width: caption.size.width, height: caption.size.height
        ), of: context)
    }
    context.setAlpha(1)

    // The closing card: the icon springs in, the name and the subtitle rise.
    if now > endStart {
        if let icon {
            let alpha = progress(now, start: endStart + 0.2, duration: 0.4)
            let side = 260.0 * (1 - 0.4 * spring(now, start: endStart + 0.2))
            let centre = CGPoint(x: size.width / 2, y: size.height * 0.36 + 130)
            let rect = CGRect(x: centre.x - side / 2, y: centre.y - side / 2, width: side, height: side)
            context.saveGState()
            context.setAlpha(alpha)
            context.addPath(roundedPath(rect, side * 0.225))
            context.clip()
            place(icon, in: rect, of: context)
            context.restoreGState()
        }
        for (offset, line) in endLines.enumerated() {
            let start = endStart + 0.45 + Double(offset) * 0.25
            let rise = 30 * spring(now, start: start)
            context.setAlpha(progress(now, start: start, duration: 0.45))
            place(line.image, in: CGRect(
                x: (size.width - line.size.width) / 2, y: size.height * 0.36 + 330 + Double(offset) * 110 + rise - line.size.height / 2,
                width: line.size.width, height: line.size.height
            ), of: context)
        }
        context.setAlpha(1)
    }
    context.restoreGState()
}

// MARK: - Export

let writer = try AVAssetWriter(outputURL: outputURL, fileType: .mov)
let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: Int(size.width),
    AVVideoHeightKey: Int(size.height),
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: 40_000_000,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
    ],
    AVVideoColorPropertiesKey: [
        AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
])
input.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: Int(size.width),
    kCVPixelBufferHeightKey as String: Int(size.height),
])
writer.add(input)
guard writer.startWriting() else { fatalError("cannot write: \(String(describing: writer.error))") }
writer.startSession(atSourceTime: .zero)

let frames = Int((total * Double(plan.fps)).rounded())
for number in 0..<frames {
    while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.002) }
    var pixels: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &pixels)
    guard let pixels else { fatalError("no pixel buffer") }
    CVPixelBufferLockBaseAddress(pixels, [])
    let context = CGContext(
        data: CVPixelBufferGetBaseAddress(pixels), width: Int(size.width), height: Int(size.height), bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(pixels), space: sRGB,
        bitmapInfo: CGBitmapInfo.byteOrder32Little.rawValue | CGImageAlphaInfo.premultipliedFirst.rawValue
    )!
    autoreleasepool { drawFrame(context, at: Double(number) / Double(plan.fps)) }
    CVPixelBufferUnlockBaseAddress(pixels, [])
    guard adaptor.append(pixels, withPresentationTime: CMTime(value: CMTimeValue(number), timescale: plan.fps)) else {
        fatalError("cannot append frame \(number): \(String(describing: writer.error))")
    }
}
input.markAsFinished()
let done = DispatchSemaphore(value: 0)
writer.finishWriting { done.signal() }
done.wait()
if writer.status != .completed {
    fatalError("export failed: \(String(describing: writer.error))")
}
print(String(format: "%.2f", total))
