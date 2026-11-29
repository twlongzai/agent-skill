import AVFoundation
import Foundation
import ImageIO
import UniformTypeIdentifiers

private struct ProbeInput: Decodable {
    let path: String
    let kind: String?
}

private struct ProbeResult: Encodable {
    let rawValue: String
    let localDate: String?
    let offset: String?
    let source: String
    let confidence: String

    private enum CodingKeys: String, CodingKey {
        case rawValue, localDate, offset, source, confidence
    }

    func encode(to encoder: Encoder) throws {
        var fields = encoder.container(keyedBy: CodingKeys.self)
        try fields.encode(rawValue, forKey: .rawValue)
        try fields.encode(localDate, forKey: .localDate)
        try fields.encode(offset, forKey: .offset)
        try fields.encode(source, forKey: .source)
        try fields.encode(confidence, forKey: .confidence)
    }
}

private struct LineReader {
    private static let maximumLineBytes = 128 * 1024
    private var buffer = Data()

    mutating func next() -> Data? {
        var discardedPrefix = false
        while true {
            if let newline = buffer.firstIndex(of: 0x0a) {
                let line = buffer[..<newline]
                let validSize = !discardedPrefix && line.count <= Self.maximumLineBytes
                buffer.removeSubrange(...newline)
                return validSize ? Data(line) : Data()
            }
            if buffer.count > Self.maximumLineBytes {
                buffer.removeAll(keepingCapacity: true)
                discardedPrefix = true
            }
            let incoming = FileHandle.standardInput.availableData
            if incoming.isEmpty {
                if discardedPrefix {
                    buffer.removeAll()
                    return Data()
                }
                guard !buffer.isEmpty else { return nil }
                defer { buffer.removeAll() }
                return buffer
            }
            buffer.append(incoming)
        }
    }
}

private enum CaptureDate {
    private static let exifPattern = try! NSRegularExpression(
        pattern: #"^([0-9]{4}):([0-9]{2}):([0-9]{2}) ([0-9]{2}):([0-9]{2}):([0-9]{2})$"#
    )
    private static let isoPattern = try! NSRegularExpression(
        pattern: #"^([0-9]{4})-([0-9]{2})-([0-9]{2})(?:[Tt ]([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.[0-9]+)?\s*(Z|z|[+-][0-9]{2}:?[0-9]{2})?)?$"#
    )
    private static let offsetPattern = try! NSRegularExpression(pattern: #"^([+-])([0-9]{2}):?([0-9]{2})$"#)

    private static func captures(in input: String, using pattern: NSRegularExpression) -> [String?]? {
        let input = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let fullRange = NSRange(input.startIndex..<input.endIndex, in: input)
        guard let match = pattern.firstMatch(in: input, range: fullRange) else { return nil }
        return (1..<match.numberOfRanges).map { index in
            Range(match.range(at: index), in: input).map { String(input[$0]) }
        }
    }

    private static func normalizedOffset(_ input: String?) -> String? {
        guard let input else { return nil }
        if input.uppercased() == "Z" { return "+00:00" }
        guard let parts = captures(in: input, using: offsetPattern),
              let sign = parts[0], let hours = parts[1], let minutes = parts[2],
              let hour = Int(hours), let minute = Int(minutes), hour < 24, minute < 60 else { return nil }
        return "\(sign)\(hours):\(minutes)"
    }

    private static func calendarDate(_ parts: [String?]) -> String? {
        guard let yearText = parts[0], let monthText = parts[1], let dayText = parts[2],
              let year = Int(yearText), let month = Int(monthText), let day = Int(dayText) else { return nil }
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = .gmt
        guard (1800...(calendar.component(.year, from: Date()) + 1)).contains(year) else { return nil }
        let components = DateComponents(year: year, month: month, day: day)
        guard components.isValidDate(in: calendar) else { return nil }
        if let hour = parts[3].flatMap(Int.init), let minute = parts[4].flatMap(Int.init),
           let second = parts[5].flatMap(Int.init) {
            guard hour < 24, minute < 60, second <= 60 else { return nil }
        }
        return "\(yearText)-\(monthText)-\(dayText)"
    }

    static func exif(_ raw: String, offset: String?) -> ProbeResult? {
        guard let parts = captures(in: raw, using: exifPattern), let localDate = calendarDate(parts) else { return nil }
        return ProbeResult(rawValue: raw, localDate: localDate, offset: normalizedOffset(offset),
                           source: "EXIF DateTimeOriginal", confidence: "embedded")
    }

    static func quickTime(_ raw: String) -> ProbeResult? {
        guard let parts = captures(in: raw, using: isoPattern), let localDate = calendarDate(parts) else { return nil }
        let offset = normalizedOffset(parts[6])
        guard parts[6] == nil || offset != nil else { return nil }
        return ProbeResult(rawValue: raw, localDate: localDate, offset: offset,
                           source: "QuickTime com.apple.quicktime.creationdate", confidence: "embedded")
    }
}

private func photoDate(at url: URL) -> ProbeResult? {
    autoreleasepool {
        let options = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithURL(url as CFURL, options),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, options) as? [String: Any],
              let exif = properties[kCGImagePropertyExifDictionary as String] as? [String: Any],
              let raw = exif[kCGImagePropertyExifDateTimeOriginal as String] as? String else { return nil }
        return CaptureDate.exif(raw, offset: exif[kCGImagePropertyExifOffsetTimeOriginal as String] as? String)
    }
}

private func videoDate(at url: URL) async -> ProbeResult? {
    let asset = AVURLAsset(url: url)
    var explicitDates: [ProbeResult] = []
    if let metadata = try? await asset.loadMetadata(for: .quickTimeMetadata) {
        for item in metadata where item.identifier == .quickTimeMetadataCreationDate {
            if let raw = try? await item.load(.stringValue), let result = CaptureDate.quickTime(raw) {
                explicitDates.append(result)
            }
        }
    }
    if let first = explicitDates.first {
        return explicitDates.allSatisfy({ $0.rawValue == first.rawValue }) ? first : nil
    }
    guard let item = try? await asset.load(.creationDate) else { return nil }
    let raw: String
    if let value = try? await item.load(.stringValue), !value.isEmpty {
        raw = value
    } else if let date = try? await item.load(.dateValue) {
        raw = date.ISO8601Format()
    } else {
        return nil
    }
    guard let container = CaptureDate.quickTime(raw), container.localDate != "1904-01-01" else { return nil }
    return ProbeResult(rawValue: raw, localDate: nil, offset: container.offset,
                       source: "AVFoundation container creation timestamp", confidence: "container_only")
}

private let videoExtensions: Set<String> = [
    "mov", "qt", "mp4", "m4v", "avi", "mkv", "webm", "mpg", "mpeg", "m2v", "mpe", "m1v",
    "wmv", "3gp", "3g2", "mts", "m2ts", "ts", "flv", "asf", "vob", "mxf", "ogv", "dv",
    "f4v", "tod", "mod", "rm", "rmvb", "divx",
]

private func probe(_ input: ProbeInput) async -> ProbeResult? {
    guard input.path.hasPrefix("/"), !input.path.contains("\0") else { return nil }
    let url = URL(fileURLWithPath: input.path)
    switch input.kind {
    case "photo":
        return photoDate(at: url)
    case "video":
        return await videoDate(at: url)
    case nil:
        let ext = url.pathExtension.lowercased()
        let type = UTType(filenameExtension: ext)
        if videoExtensions.contains(ext) || type?.conforms(to: .movie) == true || type?.conforms(to: .video) == true {
            return await videoDate(at: url)
        }
        return photoDate(at: url)
    default:
        return nil
    }
}

@main
enum MetadataProbe {
    static func main() async throws {
        let decoder = JSONDecoder()
        let encoder = JSONEncoder()
        var reader = LineReader()
        while let line = reader.next() {
            let request: ProbeInput?
            if let value = try? decoder.decode(ProbeInput.self, from: line) {
                request = value
            } else if let path = try? decoder.decode(String.self, from: line) {
                request = ProbeInput(path: path, kind: nil)
            } else {
                request = nil
            }
            let result: ProbeResult?
            if let request {
                result = await probe(request)
            } else {
                result = nil
            }
            var response = try encoder.encode(result)
            response.append(0x0a)
            try FileHandle.standardOutput.write(contentsOf: response)
        }
    }
}
