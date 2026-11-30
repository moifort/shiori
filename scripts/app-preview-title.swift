#!/usr/bin/env swift
// Draws one caption of the App Store preview, white on transparent, in the
// system font, centred in a band the size of the film's top margin:
//
//   swift scripts/app-preview-title.swift <out.png> <width> <height> <title> [subtitle]
//
// With an icon path as a sixth argument it draws the end card instead: the
// app icon over the title and the subtitle, on black.
import AppKit

let arguments = CommandLine.arguments
guard arguments.count >= 5, let width = Int(arguments[2]), let height = Int(arguments[3]) else {
    FileHandle.standardError.write("usage: app-preview-title.swift <out.png> <width> <height> <title> [subtitle] [icon]\n".data(using: .utf8)!)
    exit(1)
}
let output = arguments[1]
let title = arguments[4]
let subtitle = arguments.count > 5 ? arguments[5] : ""
let iconPath = arguments.count > 6 ? arguments[6] : nil

let size = NSSize(width: width, height: height)
let image = NSImage(size: size)
image.lockFocus()
let paragraph = NSMutableParagraphStyle()
paragraph.alignment = .center
paragraph.lineBreakMode = .byWordWrapping

func draw(_ text: String, size points: CGFloat, weight: NSFont.Weight, alpha: CGFloat, centreY: CGFloat) {
    let attributes: [NSAttributedString.Key: Any] = [
        .font: NSFont.systemFont(ofSize: points, weight: weight),
        .foregroundColor: NSColor.white.withAlphaComponent(alpha),
        .paragraphStyle: paragraph,
    ]
    let box = NSRect(x: 40, y: 0, width: CGFloat(width) - 80, height: CGFloat(height))
    let bounds = (text as NSString).boundingRect(with: box.size, options: [.usesLineFragmentOrigin], attributes: attributes)
    let rect = NSRect(x: 40, y: centreY - bounds.height / 2, width: CGFloat(width) - 80, height: bounds.height)
    (text as NSString).draw(with: rect, options: [.usesLineFragmentOrigin], attributes: attributes)
}

if let iconPath, let icon = NSImage(contentsOfFile: iconPath) {
    NSColor.black.setFill()
    NSRect(origin: .zero, size: size).fill()
    let side: CGFloat = 300
    let rect = NSRect(x: (CGFloat(width) - side) / 2, y: CGFloat(height) * 0.55, width: side, height: side)
    let clip = NSBezierPath(roundedRect: rect, xRadius: side * 0.225, yRadius: side * 0.225)
    NSGraphicsContext.saveGraphicsState()
    clip.addClip()
    icon.draw(in: rect)
    NSGraphicsContext.restoreGraphicsState()
    draw(title, size: 84, weight: .bold, alpha: 1, centreY: CGFloat(height) * 0.45)
    if !subtitle.isEmpty { draw(subtitle, size: 38, weight: .medium, alpha: 0.7, centreY: CGFloat(height) * 0.37) }
} else {
    draw(title, size: 64, weight: .bold, alpha: 1, centreY: CGFloat(height) * (subtitle.isEmpty ? 0.5 : 0.58))
    if !subtitle.isEmpty { draw(subtitle, size: 36, weight: .medium, alpha: 0.7, centreY: CGFloat(height) * 0.3) }
}
image.unlockFocus()

guard let tiff = image.tiffRepresentation, let bitmap = NSBitmapImageRep(data: tiff),
      let png = bitmap.representation(using: .png, properties: [:])
else { exit(1) }
// Drawn at the backing scale: brought back to the exact pixel size asked.
try png.write(to: URL(fileURLWithPath: output))
