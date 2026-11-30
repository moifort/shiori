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
import AVFoundation
import AppKit
import QuartzCore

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
func time(_ seconds: Double) -> CMTime { CMTime(seconds: seconds, preferredTimescale: 600) }

// MARK: - The film

let composition = AVMutableComposition()
let tracks = (0..<2).map { _ in
    composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid)!
}
var instructions: [AVMutableVideoCompositionInstruction] = []
/// Where each shot starts and how long it lasts, in the preview.
var shotTimes: [(start: Double, duration: Double)] = []
var cursor = 0.0

for (index, shot) in plan.shots.enumerated() {
    let asset = AVURLAsset(url: URL(fileURLWithPath: shot.film))
    guard let source = asset.tracks(withMediaType: .video).first else { fatalError("no video in \(shot.film)") }
    let track = tracks[index % 2]
    let start = index == 0 ? 0 : cursor - plan.fade
    var at = start
    for piece in shot.pieces {
        let range = CMTimeRange(start: time(piece.from), end: time(piece.to))
        try track.insertTimeRange(range, of: source, at: time(at))
        let length = (piece.to - piece.from) / piece.rate
        if piece.rate != 1 {
            track.scaleTimeRange(CMTimeRange(start: time(at), duration: range.duration), toDuration: time(length))
        }
        at += length
    }
    shotTimes.append((start, at - start))
    cursor = at
}
let total = cursor + plan.endDuration - plan.fade
// The closing card plays over an empty stretch of film.
tracks[0].insertEmptyTimeRange(CMTimeRange(start: time(cursor), duration: time(total - cursor)))

// Each shot fills the frame; the layer tree below puts the frame in its card.
let natural = composition.tracks(withMediaType: .video).first!.naturalSize
let fill = max(size.width / 1206, size.height / 2622)
func placement(_ track: AVAssetTrack) -> CGAffineTransform {
    let source = track.naturalSize == .zero ? natural : track.naturalSize
    let scale = max(size.width / source.width, size.height / source.height)
    return CGAffineTransform(scaleX: scale, y: scale)
        .concatenating(CGAffineTransform(translationX: (size.width - source.width * scale) / 2, y: (size.height - source.height * scale) / 2))
}
_ = fill

for (index, times) in shotTimes.enumerated() {
    let track = tracks[index % 2]
    let other = tracks[(index + 1) % 2]
    let ownStart = index == 0 ? times.start : times.start + plan.fade
    let ownEnd = index == shotTimes.count - 1 ? times.start + times.duration : times.start + times.duration - plan.fade
    // Alone on screen.
    let alone = AVMutableVideoCompositionInstruction()
    alone.timeRange = CMTimeRange(start: time(ownStart), end: time(ownEnd))
    let layer = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
    layer.setTransform(placement(track), at: .zero)
    alone.layerInstructions = [layer]
    instructions.append(alone)
    // Dissolving into the next.
    if index < shotTimes.count - 1 {
        let blend = AVMutableVideoCompositionInstruction()
        blend.timeRange = CMTimeRange(start: time(ownEnd), duration: time(plan.fade))
        let leaving = AVMutableVideoCompositionLayerInstruction(assetTrack: track)
        leaving.setTransform(placement(track), at: .zero)
        leaving.setOpacityRamp(fromStartOpacity: 1, toEndOpacity: 0, timeRange: blend.timeRange)
        let coming = AVMutableVideoCompositionLayerInstruction(assetTrack: other)
        coming.setTransform(placement(other), at: .zero)
        blend.layerInstructions = [leaving, coming]
        instructions.append(blend)
    }
}
// The closing card: the last frame held under it.
let lastEnd = shotTimes.last!.start + shotTimes.last!.duration
if total > lastEnd {
    let hold = AVMutableVideoCompositionInstruction()
    hold.timeRange = CMTimeRange(start: time(lastEnd), end: time(total))
    hold.layerInstructions = []
    hold.backgroundColor = CGColor(red: 0, green: 0, blue: 0, alpha: 1)
    instructions.append(hold)
}

let video = AVMutableVideoComposition()
video.renderSize = size
video.frameDuration = CMTime(value: 1, timescale: plan.fps)
video.instructions = instructions

// MARK: - The stage

let midnight = CGColor(red: 0.07, green: 0.11, blue: 0.26, alpha: 1)
let deep = CGColor(red: 0.02, green: 0.03, blue: 0.08, alpha: 1)

let parent = CALayer()
parent.frame = CGRect(origin: .zero, size: size)
parent.isGeometryFlipped = true

let background = CAGradientLayer()
background.frame = parent.bounds
background.colors = [midnight, deep]
background.startPoint = CGPoint(x: 0.5, y: 0)
background.endPoint = CGPoint(x: 0.5, y: 1)
parent.addSublayer(background)

let glow = CAGradientLayer()
glow.type = .radial
glow.frame = CGRect(x: -size.width * 0.3, y: size.height * 0.15, width: size.width * 1.6, height: size.width * 1.6)
glow.colors = [CGColor(red: 0.35, green: 0.45, blue: 0.95, alpha: 0.35), CGColor(red: 0.2, green: 0.3, blue: 0.8, alpha: 0)]
glow.startPoint = CGPoint(x: 0.5, y: 0.5)
glow.endPoint = CGPoint(x: 1, y: 1)
parent.addSublayer(glow)

/// Where the captions end and the phone's stage begins.
let captionBottom = 250.0

/// The phone, an iPhone 17 Pro Max drawn to its own proportions (440x956-point
/// display, a black border, a titanium band, the Dynamic Island): the film
/// plays in its screen, and a black mask over the screen's corners keeps the
/// film's square corners from ever showing, which a masked video layer does
/// not guarantee in an export.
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
let cardWidth = cardRect.width
let cardHeight = cardRect.height
let cardCentre = CGPoint(x: cardRect.midX, y: cardRect.midY)
let glassRect = cardRect.insetBy(dx: -borderWidth, dy: -borderWidth)
let bodyRect = glassRect.insetBy(dx: -bandWidth, dy: -bandWidth)

let camera = CALayer()
camera.frame = parent.bounds
parent.addSublayer(camera)

func roundedPath(_ rect: CGRect, _ radius: Double) -> CGPath {
    CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
}

// The body: a soft shadow under it, the side buttons, the brushed band.
let body = CAShapeLayer()
body.path = roundedPath(bodyRect, screenRadius + borderWidth + bandWidth)
body.fillColor = CGColor(red: 0.42, green: 0.42, blue: 0.45, alpha: 1)
body.shadowColor = CGColor(red: 0, green: 0, blue: 0, alpha: 1)
body.shadowOpacity = 0.55
body.shadowRadius = 36
body.shadowOffset = CGSize(width: 0, height: 22)
camera.addSublayer(body)
let buttons = CAShapeLayer()
let buttonPath = CGMutablePath()
let depth = bandWidth * 0.9
for (top, length) in [(140.0, 34.0), (200.0, 62.0), (275.0, 62.0)] {
    buttonPath.addPath(roundedPath(CGRect(x: bodyRect.minX - depth, y: bodyRect.minY + top * point, width: depth * 2, height: length * point), depth))
}
for (top, length) in [(220.0, 98.0), (560.0, 70.0)] {
    buttonPath.addPath(roundedPath(CGRect(x: bodyRect.maxX - depth, y: bodyRect.minY + top * point, width: depth * 2, height: length * point), depth))
}
buttons.path = buttonPath
buttons.fillColor = CGColor(red: 0.36, green: 0.36, blue: 0.39, alpha: 1)
camera.insertSublayer(buttons, below: body)
let band = CAGradientLayer()
band.frame = bodyRect
band.colors = [
    CGColor(red: 0.62, green: 0.62, blue: 0.66, alpha: 1), CGColor(red: 0.3, green: 0.3, blue: 0.33, alpha: 1),
    CGColor(red: 0.52, green: 0.52, blue: 0.56, alpha: 1), CGColor(red: 0.24, green: 0.24, blue: 0.27, alpha: 1),
]
band.locations = [0, 0.35, 0.7, 1]
band.startPoint = CGPoint(x: 0, y: 0)
band.endPoint = CGPoint(x: 1, y: 1)
band.cornerRadius = screenRadius + borderWidth + bandWidth
band.masksToBounds = true
camera.addSublayer(band)

let videoLayer = CALayer()
videoLayer.frame = cardRect
camera.addSublayer(videoLayer)

// The black border, over the film rather than under it — an opaque layer
// under the video layer blacks the film out in a multi-shot export — cut out
// around the screen's rounded corners, which it masks at the same time.
let glass = CAShapeLayer()
let glassPath = CGMutablePath()
glassPath.addPath(roundedPath(glassRect, screenRadius + borderWidth))
glassPath.addPath(roundedPath(cardRect, screenRadius))
glass.path = glassPath
glass.fillRule = .evenOdd
glass.fillColor = CGColor(red: 0.02, green: 0.02, blue: 0.03, alpha: 1)
camera.addSublayer(glass)
let island = CAShapeLayer()
let islandRect = CGRect(x: cardRect.midX - 63 * point, y: cardRect.minY + 11 * point, width: 126 * point, height: 37 * point)
island.path = roundedPath(islandRect, islandRect.height / 2)
island.fillColor = CGColor(red: 0, green: 0, blue: 0, alpha: 1)
camera.addSublayer(island)

let touches = CALayer()
touches.frame = cardRect
camera.addSublayer(touches)

/// The scrim that keeps the captions readable over a phone the camera pushed in on.
let scrim = CAGradientLayer()
scrim.frame = CGRect(x: 0, y: 0, width: size.width, height: captionBottom + 60)
scrim.colors = [midnight, CGColor(red: 0.07, green: 0.11, blue: 0.26, alpha: 0)]
scrim.locations = [0.65, 1]
parent.addSublayer(scrim)

/// A line of text drawn into an image: text layers do not survive the export.
func textLayer(_ string: String, size points: Double, weight: NSFont.Weight, alpha: Double, width: Double) -> CALayer {
    let paragraph = NSMutableParagraphStyle()
    paragraph.alignment = .center
    let attributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: points, weight: weight),
        .foregroundColor: NSColor.white.withAlphaComponent(alpha),
        .paragraphStyle: paragraph,
    ]
    let text = NSAttributedString(string: string, attributes: attributes)
    let bounds = text.boundingRect(with: NSSize(width: width, height: 1000), options: [.usesLineFragmentOrigin])
    let height = ceil(bounds.height) + 8
    let scale = 2.0
    let context = CGContext(
        data: nil, width: Int(width * scale), height: Int(height * scale), bitsPerComponent: 8, bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    context.scaleBy(x: scale, y: scale)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
    text.draw(with: NSRect(x: 0, y: 4, width: width, height: height - 8), options: [.usesLineFragmentOrigin])
    NSGraphicsContext.restoreGraphicsState()
    let layer = CALayer()
    layer.contents = context.makeImage()
    layer.bounds = CGRect(x: 0, y: 0, width: width, height: height)
    return layer
}

func at(_ seconds: Double) -> CFTimeInterval { AVCoreAnimationBeginTimeAtZero + max(seconds, 0.0001) }

func animate(
    _ layer: CALayer, _ keyPath: String, from: Any?, to: Any, start: Double, duration: Double,
    timing: CAMediaTimingFunctionName = .easeInEaseOut
) {
    let animation = CABasicAnimation(keyPath: keyPath)
    animation.fromValue = from
    animation.toValue = to
    animation.beginTime = at(start)
    animation.duration = duration
    animation.timingFunction = CAMediaTimingFunction(name: timing)
    animation.fillMode = from == nil ? .forwards : .both
    animation.isRemovedOnCompletion = false
    layer.add(animation, forKey: "\(keyPath)-\(start)")
}

/// A spring, Apple-like: a quick rise and a settle without bounce.
func spring(_ layer: CALayer, _ keyPath: String, from: Any, to: Any, start: Double) {
    let animation = CASpringAnimation(keyPath: keyPath)
    animation.fromValue = from
    animation.toValue = to
    animation.damping = 16
    animation.stiffness = 140
    animation.mass = 1
    animation.beginTime = at(start)
    animation.duration = animation.settlingDuration
    animation.fillMode = .both
    animation.isRemovedOnCompletion = false
    layer.add(animation, forKey: "\(keyPath)-spring-\(start)")
}

// The card comes in.
animate(camera, "opacity", from: 0, to: 1, start: 0, duration: 0.5)

/// The camera framing a region of the screen: as close as it fits in the
/// stage below the captions, with a margin, centred on it — so a field and
/// its send button, or a row of avatars, come in whole, never cut.
func cameraTransform(region: CGRect, maxZoom: Double = 2.4) -> CATransform3D {
    let visible = CGRect(x: 0, y: captionBottom, width: size.width, height: size.height - captionBottom)
    let rect = CGRect(
        x: cardRect.minX + region.minX * cardRect.width, y: cardRect.minY + region.minY * cardRect.height,
        width: region.width * cardRect.width, height: region.height * cardRect.height
    )
    let zoom = max(1, min(maxZoom, visible.width * 0.92 / rect.width, visible.height * 0.86 / rect.height))
    // The region's centre once scaled around the phone's centre, brought to the stage's.
    let scaled = CGPoint(x: cardCentre.x + (rect.midX - cardCentre.x) * zoom, y: cardCentre.y + (rect.midY - cardCentre.y) * zoom)
    var shiftX = visible.midX - scaled.x
    var shiftY = visible.midY - scaled.y
    // The phone keeps covering the stage where it is big enough to: no empty
    // backdrop between its edge and the frame's.
    let left = cardCentre.x + (bodyRect.minX - cardCentre.x) * zoom
    let right = cardCentre.x + (bodyRect.maxX - cardCentre.x) * zoom
    if right - left >= visible.width {
        shiftX = min(visible.minX - left, max(visible.maxX - right, shiftX))
    } else {
        shiftX = visible.midX - (left + right) / 2
    }
    let top = cardCentre.y + (bodyRect.minY - cardCentre.y) * zoom
    let bottom = cardCentre.y + (bodyRect.maxY - cardCentre.y) * zoom
    if bottom - top >= visible.height {
        shiftY = min(visible.minY - top, max(visible.maxY - bottom, shiftY))
    }
    var transform = CATransform3DIdentity
    transform = CATransform3DTranslate(transform, shiftX, shiftY, 0)
    // Scaled around the phone's centre; the camera layer's anchor is the stage's.
    let offsetX = cardCentre.x - size.width / 2
    let offsetY = cardCentre.y - size.height / 2
    transform = CATransform3DTranslate(transform, offsetX, offsetY, 0)
    transform = CATransform3DScale(transform, zoom, zoom, 1)
    transform = CATransform3DTranslate(transform, -offsetX, -offsetY, 0)
    return transform
}

/// The camera's path: one keyframe animation, since animations of one
/// property added one after another override each other.
var cameraKeys: [(time: Double, transform: CATransform3D)] = [
    (0, CATransform3DMakeScale(0.9, 0.9, 1)), (0.55, CATransform3DIdentity),
]
var currentTransform = CATransform3DIdentity
func move(to target: CATransform3D, at start: Double, duration: Double) {
    let begin = max(start, (cameraKeys.last?.time ?? 0) + 0.01)
    cameraKeys.append((begin, currentTransform))
    cameraKeys.append((begin + duration, target))
    currentTransform = target
}

for (index, shot) in plan.shots.enumerated() {
    let times = shotTimes[index]
    let shotStart = index == 0 ? 0 : times.start + plan.fade / 2

    // The caption rises in, then gives way to the next.
    let caption = textLayer(shot.title, size: 64, weight: .bold, alpha: 1, width: size.width - 80)
    caption.position = CGPoint(x: size.width / 2, y: max(110, cardRect.minY / 2 + 10))
    caption.opacity = 0
    parent.addSublayer(caption)
    animate(caption, "opacity", from: 0, to: 1, start: shotStart + 0.05, duration: 0.45, timing: .easeOut)
    spring(caption, "transform.translation.y", from: 36, to: 0, start: shotStart + 0.05)
    animate(caption, "opacity", from: nil, to: 0, start: times.start + times.duration - plan.fade - 0.05, duration: 0.3)

    for event in shot.events {
        let t = times.start + event.t
        switch event.kind {
        case "tap":
            guard let x = event.x, let y = event.y else { continue }
            let ring = CAShapeLayer()
            let diameter = 64.0
            ring.path = CGPath(ellipseIn: CGRect(x: -diameter / 2, y: -diameter / 2, width: diameter, height: diameter), transform: nil)
            ring.fillColor = CGColor(red: 1, green: 1, blue: 1, alpha: 0.35)
            ring.strokeColor = CGColor(red: 1, green: 1, blue: 1, alpha: 0.9)
            ring.lineWidth = 3
            ring.position = CGPoint(x: x * cardRect.width, y: y * cardRect.height)
            ring.opacity = 0
            touches.addSublayer(ring)
            animate(ring, "opacity", from: 0, to: 1, start: t - 0.12, duration: 0.12, timing: .easeOut)
            animate(ring, "transform.scale", from: 0.6, to: 1.25, start: t - 0.12, duration: 0.55, timing: .easeOut)
            animate(ring, "opacity", from: nil, to: 0, start: t + 0.12, duration: 0.4, timing: .easeIn)
        case "focus":
            let region: CGRect
            if let rect = event.rect, rect.count == 4 {
                region = CGRect(x: rect[0], y: rect[1], width: rect[2] - rect[0], height: rect[3] - rect[1])
            } else if let x = event.x, let y = event.y, let zoom = event.zoom {
                // A point and a zoom: the region that zoom shows around it.
                let width = 1 / zoom, height = 0.7 / zoom
                region = CGRect(x: x - width / 2, y: y - height / 2, width: width, height: height)
            } else { continue }
            move(to: cameraTransform(region: region), at: t, duration: 0.75)
        case "unfocus":
            move(to: CATransform3DIdentity, at: t, duration: 0.65)
        default:
            continue
        }
    }
}

// The closing card.
let endStart = total - plan.endDuration
animate(camera, "opacity", from: nil, to: 0, start: endStart - 0.1, duration: 0.5)
move(to: CATransform3DMakeScale(0.92, 0.92, 1), at: endStart - 0.1, duration: 0.6)
cameraKeys.append((total, currentTransform))
let path = CAKeyframeAnimation(keyPath: "transform")
path.values = cameraKeys.map { NSValue(caTransform3D: $0.transform) }
path.keyTimes = cameraKeys.map { NSNumber(value: $0.time / total) }
path.timingFunctions = cameraKeys.dropFirst().map { _ in CAMediaTimingFunction(name: .easeInEaseOut) }
path.beginTime = at(0)
path.duration = total
path.fillMode = .both
path.isRemovedOnCompletion = false
camera.add(path, forKey: "camera")

if let icon = NSImage(contentsOfFile: plan.icon)?.cgImage(forProposedRect: nil, context: nil, hints: nil) {
    let side = 260.0
    let iconLayer = CALayer()
    iconLayer.contents = icon
    iconLayer.frame = CGRect(x: (size.width - side) / 2, y: size.height * 0.36, width: side, height: side)
    iconLayer.cornerRadius = side * 0.225
    iconLayer.masksToBounds = true
    iconLayer.opacity = 0
    parent.addSublayer(iconLayer)
    animate(iconLayer, "opacity", from: 0, to: 1, start: endStart + 0.2, duration: 0.4)
    spring(iconLayer, "transform.scale", from: 0.6, to: 1, start: endStart + 0.2)
}
for (offset, line) in [(plan.endTitle, 88.0, NSFont.Weight.bold, 1.0), (plan.endSubtitle, 40.0, .medium, 0.75)].enumerated() {
    let text = textLayer(line.0, size: line.1, weight: line.2, alpha: line.3, width: size.width - 80)
    text.position = CGPoint(x: size.width / 2, y: size.height * 0.36 + 330 + Double(offset) * 110)
    text.opacity = 0
    parent.addSublayer(text)
    animate(text, "opacity", from: 0, to: 1, start: endStart + 0.45 + Double(offset) * 0.25, duration: 0.45)
    spring(text, "transform.translation.y", from: 30, to: 0, start: endStart + 0.45 + Double(offset) * 0.25)
}

video.animationTool = AVVideoCompositionCoreAnimationTool(postProcessingAsVideoLayer: videoLayer, in: parent)

// MARK: - Export

guard let export = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else {
    fatalError("no export session")
}
export.outputURL = outputURL
export.outputFileType = .mov
export.videoComposition = video
export.timeRange = CMTimeRange(start: .zero, duration: time(total))
let done = DispatchSemaphore(value: 0)
export.exportAsynchronously { done.signal() }
done.wait()
if export.status != .completed {
    fatalError("export failed: \(String(describing: export.error))")
}
print(String(format: "%.2f", total))
