import AppKit

let destination = URL(fileURLWithPath: CommandLine.arguments[1])

func roundedPath(_ rect: CGRect, radius: CGFloat) -> CGPath {
    CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)
}

func iconData(pixels: Int) throws -> Data {
    let bitmap = CGContext(
        data: nil, width: pixels, height: pixels, bitsPerComponent: 8,
        bytesPerRow: pixels * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
    )!
    let scale = CGFloat(pixels) / 1024
    bitmap.scaleBy(x: scale, y: scale)

    let background = roundedPath(CGRect(x: 110, y: 103, width: 804, height: 818), radius: 180)
    bitmap.saveGState()
    bitmap.setShadow(offset: CGSize(width: 0, height: -13), blur: 27, color: NSColor.black.withAlphaComponent(0.30).cgColor)
    bitmap.setFillColor(NSColor(srgbRed: 0.09, green: 0.20, blue: 0.21, alpha: 1).cgColor)
    bitmap.addPath(background)
    bitmap.fillPath()
    bitmap.restoreGState()

    bitmap.saveGState()
    bitmap.addPath(background)
    bitmap.clip()
    let colors = [
        NSColor(srgbRed: 0.27, green: 0.52, blue: 0.50, alpha: 1).cgColor,
        NSColor(srgbRed: 0.08, green: 0.22, blue: 0.25, alpha: 1).cgColor
    ]
    let gradient = CGGradient(colorsSpace: nil, colors: colors as CFArray, locations: [0, 1])!
    bitmap.drawLinearGradient(gradient, start: CGPoint(x: 200, y: 920), end: CGPoint(x: 826, y: 110), options: [])
    bitmap.restoreGState()

    bitmap.saveGState()
    bitmap.translateBy(x: 510, y: 522)
    bitmap.rotate(by: .pi / 17)
    bitmap.setFillColor(NSColor(srgbRed: 0.47, green: 0.72, blue: 0.65, alpha: 1).cgColor)
    bitmap.addPath(roundedPath(CGRect(x: -224, y: -150, width: 448, height: 340), radius: 48))
    bitmap.fillPath()
    bitmap.restoreGState()

    let picture = roundedPath(CGRect(x: 279, y: 325, width: 479, height: 339), radius: 48)
    bitmap.setShadow(offset: CGSize(width: 0, height: -10), blur: 25, color: NSColor.black.withAlphaComponent(0.24).cgColor)
    bitmap.setFillColor(NSColor(srgbRed: 0.97, green: 0.95, blue: 0.86, alpha: 1).cgColor)
    bitmap.addPath(picture)
    bitmap.fillPath()
    bitmap.setShadow(offset: .zero, blur: 0, color: nil)

    bitmap.setFillColor(NSColor(srgbRed: 0.95, green: 0.64, blue: 0.40, alpha: 1).cgColor)
    bitmap.fillEllipse(in: CGRect(x: 500, y: 523, width: 76, height: 76))

    let mountains = CGMutablePath()
    mountains.move(to: CGPoint(x: 327, y: 385))
    mountains.addLine(to: CGPoint(x: 454, y: 539))
    mountains.addLine(to: CGPoint(x: 536, y: 445))
    mountains.addLine(to: CGPoint(x: 601, y: 510))
    mountains.addLine(to: CGPoint(x: 708, y: 385))
    mountains.closeSubpath()
    bitmap.setFillColor(NSColor(srgbRed: 0.21, green: 0.43, blue: 0.42, alpha: 1).cgColor)
    bitmap.addPath(mountains)
    bitmap.fillPath()
    let representation = NSBitmapImageRep(cgImage: bitmap.makeImage()!)
    guard let png = representation.representation(using: .png, properties: [:]) else {
        throw CocoaError(.fileWriteUnknown)
    }
    return png
}

func bigEndianBytes(_ value: Int) -> Data {
    var size = UInt32(value).bigEndian
    return withUnsafeBytes(of: &size) { Data($0) }
}

let representations = [
    ("icp4", 16), ("icp5", 32), ("icp6", 64), ("ic07", 128), ("ic08", 256),
    ("ic09", 512), ("ic10", 1024), ("ic11", 32), ("ic12", 64), ("ic13", 256), ("ic14", 512)
]
var payload = Data()
for (identifier, size) in representations {
    let png = try iconData(pixels: size)
    payload.append(contentsOf: identifier.utf8)
    payload.append(bigEndianBytes(png.count + 8))
    payload.append(png)
}
var icon = Data("icns".utf8)
icon.append(bigEndianBytes(payload.count + 8))
icon.append(payload)
try icon.write(to: destination, options: .atomic)
