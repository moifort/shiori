// Draws the retention message's image (3840×2160): the library's cover wall, blurred,
// with the app icon at its centre. No text, since one image serves every language.
// Usage: swift scripts/retention-image.swift <library capture> <app icon> <out.jpg>
// The result is committed as infra/appstore/retention-message.jpg, which appstore-retention.ts uploads.
import AppKit
import CoreImage

let args = CommandLine.arguments
let library = NSImage(contentsOfFile: args[1])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let icon = NSImage(contentsOfFile: args[2])!.cgImage(forProposedRect: nil, context: nil, hints: nil)!
let out = args[3]
let W = 3840, H = 2160
// The cover wall of the library, without its bars.
let wall = library.cropping(to: CGRect(x: 0, y: 350, width: 1320, height: 2040))!
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.setFillColor(CGColor(red: 0.07, green: 0.09, blue: 0.2, alpha: 1))
ctx.fill(CGRect(x: 0, y: 0, width: W, height: H))
// Three walls side by side, each shifted by a few rows so the repeat does not line up.
let scale = 1.25
let tw = Double(wall.width) * scale, th = Double(wall.height) * scale
for i in -1...3 {
  let x = Double(i) * tw - 300
  let shift = Double((i + 2) % 3) * 420
  for j in -1...1 { ctx.draw(wall, in: CGRect(x: x, y: Double(j) * th - shift + 200, width: tw, height: th)) }
}
var bg = CIImage(cgImage: ctx.makeImage()!)
// Blur, never darken: the wall softens so the icon stands out.
bg = bg.clampedToExtent().applyingGaussianBlur(sigma: 14).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
let ci = CIContext()
let blurred = ci.createCGImage(bg, from: bg.extent)!
let final = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
final.draw(blurred, in: CGRect(x: 0, y: 0, width: W, height: H))
let s = 760.0
let rect = CGRect(x: (Double(W) - s) / 2, y: (Double(H) - s) / 2, width: s, height: s)
let path = CGPath(roundedRect: rect, cornerWidth: s * 0.2237, cornerHeight: s * 0.2237, transform: nil)
final.saveGState()
final.setShadow(offset: CGSize(width: 0, height: -30), blur: 120, color: CGColor(gray: 0, alpha: 0.55))
final.addPath(path); final.setFillColor(CGColor(gray: 0, alpha: 1)); final.fillPath()
final.restoreGState()
final.saveGState(); final.addPath(path); final.clip(); final.draw(icon, in: rect); final.restoreGState()
let rep = NSBitmapImageRep(cgImage: final.makeImage()!)
try! rep.representation(using: .jpeg, properties: [.compressionFactor: 0.88])!.write(to: URL(fileURLWithPath: out))
