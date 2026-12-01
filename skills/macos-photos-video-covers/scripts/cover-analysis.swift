import AVFoundation
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers
import Vision

private func clamp(_ value: Double) -> Double {
    min(1, max(0, value))
}

private struct Region {
    let x: Range<Int>
    let y: Range<Int>
}

private struct Raster {
    let width: Int
    let height: Int
    let colors: [UInt8]
    let luma: [Double]

    init?(_ image: CGImage) {
        let scale = 160.0 / Double(max(image.width, image.height))
        let width = max(1, Int(Double(image.width) * scale))
        let height = max(1, Int(Double(image.height) * scale))
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        let drawn = bytes.withUnsafeMutableBytes { buffer in
            guard let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
                  let context = CGContext(
                    data: buffer.baseAddress, width: width, height: height, bitsPerComponent: 8,
                    bytesPerRow: width * 4, space: colorSpace,
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
                  ) else { return false }
            context.interpolationQuality = .medium
            context.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
            return true
        }
        guard drawn else { return nil }
        self.width = width
        self.height = height
        colors = bytes
        luma = stride(from: 0, to: bytes.count, by: 4).map { index in
            (0.2126 * Double(bytes[index]) + 0.7152 * Double(bytes[index + 1])
                + 0.0722 * Double(bytes[index + 2])) / 255
        }
    }

    subscript(x: Int, y: Int) -> Double { luma[y * width + x] }

    var active: Region {
        func trim(_ length: Int, dark: (Int) -> Bool) -> Int {
            var count = 0
            while count < length / 5 && dark(count) && dark(length - 1 - count) {
                count += 1
            }
            return count
        }
        let rows = trim(height) { y in
            (0..<width).filter { self[$0, y] <= 0.025 }.count >= (width * 98 + 99) / 100
        }
        let columns = trim(width) { x in
            (rows..<(height - rows)).filter { self[x, $0] <= 0.025 }.count
                >= ((height - 2 * rows) * 98 + 99) / 100
        }
        return Region(x: columns..<(width - columns), y: rows..<(height - rows))
    }

    func region(for rect: CGRect, inside active: Region) -> Region? {
        let box = rect.intersection(CGRect(x: 0, y: 0, width: 1, height: 1))
        guard !box.isEmpty, !box.isNull else { return nil }
        let x0 = max(active.x.lowerBound, Int(box.minX * Double(width)))
        let x1 = min(active.x.upperBound, Int(ceil(box.maxX * Double(width))))
        let y0 = max(active.y.lowerBound, Int((1 - box.maxY) * Double(height)))
        let y1 = min(active.y.upperBound, Int(ceil((1 - box.minY) * Double(height))))
        guard x1 - x0 >= 5, y1 - y0 >= 5 else { return nil }
        return Region(x: x0..<x1, y: y0..<y1)
    }

    func tone(_ region: Region) -> (median: Double, black: Bool, highlightFraction: Double) {
        let values = region.y.flatMap { y in region.x.map { self[$0, y] } }.sorted()
        let median = values[values.count / 2]
        let black = values[(values.count * 98 + 99) / 100 - 1] <= 0.04
            && values[(values.count * 99 + 99) / 100 - 1] <= 0.08
        let highlightFraction = Double(values.filter { $0 >= 0.97 }.count) / Double(values.count)
        return (median, black, highlightFraction)
    }

    func sharpness(_ region: Region) -> Double {
        guard region.x.count >= 3, region.y.count >= 3 else { return 0 }
        var laplacian: Double = 0
        var square: Double = 0
        var edge: Double = 0
        for y in (region.y.lowerBound + 1)..<(region.y.upperBound - 1) {
            for x in (region.x.lowerBound + 1)..<(region.x.upperBound - 1) {
                let left = self[x - 1, y]
                let right = self[x + 1, y]
                let above = self[x, y - 1]
                let below = self[x, y + 1]
                let response = left + right + above + below - 4 * self[x, y]
                laplacian += response
                square += response * response
                edge += abs(right - left) + abs(below - above)
            }
        }
        let count = Double((region.x.count - 2) * (region.y.count - 2))
        let mean = laplacian / count
        let deviation = sqrt(max(0, square / count - mean * mean))
        return 100 * (0.65 * clamp(deviation / 0.10) + 0.35 * clamp(edge / count / 0.065))
    }

    func histogram(_ region: Region) -> [Double] {
        var bins = [Double](repeating: 0, count: 24)
        for y in region.y {
            for x in region.x {
                let offset = (y * width + x) * 4
                for channel in 0..<3 {
                    bins[channel * 8 + Int(colors[offset + channel]) / 32] += 1
                }
            }
        }
        let count = Double(3 * region.x.count * region.y.count)
        return bins.map { $0 / count }
    }

    func hash(_ region: Region) -> UInt64 {
        var bits: UInt64 = 0
        for y in 0..<8 {
            let row = region.y.lowerBound + (region.y.count - 1) * y / 7
            for x in 0..<8 {
                let first = region.x.lowerBound + (region.x.count - 1) * x / 8
                let next = region.x.lowerBound + (region.x.count - 1) * (x + 1) / 8
                bits = (bits << 1) | (self[first, row] > self[next, row] ? 1 : 0)
            }
        }
        return bits
    }
}

private struct Visual {
    let black: Bool
    let light: Double
    let sharpness: Double
    let exposure: Double
    let composition: Double
    let subject: String
    let hash: UInt64
    let histogram: [Double]
    let feature: VNFeaturePrintObservation?

    init?(_ image: CGImage, findSubject: Bool) {
        guard let raster = Raster(image) else { return nil }
        let active = raster.active
        let tone = raster.tone(active)
        black = tone.black
        light = tone.median
        hash = raster.hash(active)
        histogram = raster.histogram(active)
        let handler = VNImageRequestHandler(cgImage: image)
        let features = VNGenerateImageFeaturePrintRequest()
        if !black { try? handler.perform([features]) }
        feature = features.results?.first

        var face: CGRect?
        var foreground: CGRect?
        if findSubject && !black {
            let faces = VNDetectFaceRectanglesRequest()
            let saliency = VNGenerateObjectnessBasedSaliencyImageRequest()
            try? handler.perform([faces])
            try? handler.perform([saliency])
            face = faces.results?.map(\.boundingBox).max { area($0) < area($1) }
            foreground = saliency.results?.first?.salientObjects?.map(\.boundingBox)
                .max { area($0) < area($1) }
        }
        let faceRegion = face.flatMap { raster.region(for: $0, inside: active) }
        let foregroundRegion = foreground.flatMap { raster.region(for: $0, inside: active) }
        let regions = [faceRegion, foregroundRegion].compactMap { $0 }
        subject = faceRegion != nil ? "person" : (foregroundRegion != nil ? "foreground" : "full_frame")
        let measured = regions.isEmpty ? [active] : regions
        sharpness = measured.map(raster.sharpness).min() ?? 0
        exposure = measured.map { region in
            let values = raster.tone(region)
            let quality = min(clamp(values.median / 0.29), clamp((1 - values.median) / 0.18))
            return 100 * quality * (1 - 0.65 * values.highlightFraction)
        }.min() ?? 0
        if let rect = face ?? foreground {
            let edge = min(rect.minX, rect.minY, 1 - rect.maxX, 1 - rect.maxY)
            composition = 68 + 32 * clamp(Double(edge) / 0.08)
        } else {
            composition = 65
        }
    }
}

private func area(_ rect: CGRect) -> CGFloat { rect.width * rect.height }

private func colorDistance(_ lhs: Visual, _ rhs: Visual) -> Double {
    zip(lhs.histogram, rhs.histogram).reduce(0.0) { $0 + abs($1.0 - $1.1) } / 2
}

private func distance(_ lhs: Visual, _ rhs: Visual) -> Double {
    let color = colorDistance(lhs, rhs)
    guard let first = lhs.feature, let second = rhs.feature else { return color }
    var result: Float = 0
    do {
        try first.computeDistance(&result, to: second)
        let visual = Double(result) / (Double(result) + 0.75)
        return 0.75 * visual + 0.25 * color
    } catch {
        return color
    }
}

private struct Sample {
    let time: CMTime
    let visual: Visual
}

private struct Scores: Encodable {
    let theme: Double
    let sharpness: Double
    let exposure: Double
    let composition: Double
    let stability: Double

    var total: Double {
        0.35 * theme + 0.25 * sharpness + 0.20 * exposure + 0.10 * composition + 0.10 * stability
    }

    var passes: Bool { theme >= 65 && sharpness >= 60 && exposure >= 55 && total >= 75 }
}

private struct Ranked {
    let sample: Sample
    let scores: Scores
}

struct FrameTime: Encodable {
    let value: Int64
    let timescale: Int32
    let seconds: Double

    init(_ time: CMTime) {
        value = time.value
        timescale = time.timescale
        seconds = time.seconds
    }
}

struct Candidate: Encodable {
    let time: FrameTime
    let preview: String
    let frame_hash: String
    let subject: String
    fileprivate let scores: Scores
    let total: Double
}

struct Analysis: Encodable {
    let decode_backend: String
    let duration_seconds: Double
    let defects: [String]
    let current_cover_hash: String?
    let prior_frame_hints: [FrameTime]
    let distinct_samples: Int
    let theme_clusters: Int
    let confidence: String
    let candidates: [Candidate]
}

enum CoverError: LocalizedError {
    case invalidVideo
    case unreadableImage
    case unableToWritePreview

    var errorDescription: String? {
        switch self {
        case .invalidVideo: "No usable video timeline."
        case .unreadableImage: "Unable to read the preview image."
        case .unableToWritePreview: "Unable to save the local preview."
        }
    }
}

func saveImage(_ image: CGImage, to path: URL) throws {
    guard let writer = CGImageDestinationCreateWithURL(path as CFURL, UTType.png.identifier as CFString, 1, nil)
    else { throw CoverError.unableToWritePreview }
    CGImageDestinationAddImage(writer, image, nil)
    guard CGImageDestinationFinalize(writer) else { throw CoverError.unableToWritePreview }
}

func loadImage(_ url: URL) throws -> CGImage {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 512,
          ] as CFDictionary) else { throw CoverError.unreadableImage }
    return image
}

func imageHash(_ image: CGImage) -> String? {
    Raster(image).map { String($0.hash($0.active), radix: 16) }
}

private enum ThumbnailSampling {
    static func grid(_ start: Double, _ end: Double, count: Int) -> [CMTime] {
        (0..<count).map { index in
            CMTime(seconds: start + Double(index) * (end - start) / Double(count),
                   preferredTimescale: 60_000)
        }
    }

    static func sample(_ source: any CoverFrames, times: [CMTime],
                       in interval: Range<CMTime>, detailed: Bool) async -> [Sample] {
        var observed = Set<Int64>()
        var result: [Sample] = []
        for time in times where interval.contains(time) {
            guard let item = try? await source.frame(at: time, exact: false), interval.contains(item.actualTime),
                  observed.insert(timeKey(item.actualTime)).inserted,
                  let visual = autoreleasepool(invoking: { Visual(item.image, findSubject: detailed) }) else { continue }
            result.append(Sample(time: item.actualTime, visual: visual))
        }
        return result.sorted { $0.time < $1.time }
    }

    static func timeKey(_ time: CMTime) -> Int64 {
        CMTimeConvertScale(time, timescale: 60_000, method: .roundHalfAwayFromZero).value
    }
}

private struct Topics {
    private struct Group {
        let representative: Visual
        var count: Int
    }

    private let dominant: [Group]
    let shotCenters: [CMTime]

    init(samples: [Sample]) {
        var groups: [Group] = []
        var shots: [[Sample]] = []
        var shot: [Sample] = []
        for sample in samples {
            if let preceding = shot.last, sample.visual.black
                || distance(preceding.visual, sample.visual) > 0.48 {
                shots.append(shot)
                shot = []
            }
            guard !sample.visual.black else { continue }
            shot.append(sample)
            let neighbors = groups.indices.map { ($0, distance(groups[$0].representative, sample.visual)) }
            if let (index, delta) = neighbors.min(by: { $0.1 < $1.1 }), delta < 0.35 {
                groups[index].count += 1
            } else {
                groups.append(Group(representative: sample.visual, count: 1))
            }
        }
        if !shot.isEmpty { shots.append(shot) }
        shotCenters = shots.map { $0[$0.count / 2].time }
        guard let largest = groups.map(\.count).max() else {
            dominant = []
            return
        }
        let minimumSupport = max(2, Int(ceil(Double(largest) * 0.25)))
        dominant = Array(groups.filter { $0.count >= minimumSupport }
            .sorted { $0.count > $1.count }.prefix(5))
    }

    var count: Int { dominant.count }
    var hasFeaturePrint: Bool { dominant.contains { $0.representative.feature != nil } }

    func differsInColorAndShape(_ cover: Visual) -> Bool {
        dominant.allSatisfy { group in
            colorDistance(group.representative, cover) >= 0.42
                && (group.representative.hash ^ cover.hash).nonzeroBitCount >= 18
        }
    }

    func similarity(_ frame: Visual) -> Double {
        guard let closest = dominant.map({ distance($0.representative, frame) }).min() else { return 0 }
        return 100 * clamp(1 - closest / 0.92)
    }
}

private func score(_ frame: Sample, topics: Topics, neighbors: [Sample]) -> Ranked {
    let close = neighbors.filter { abs($0.time.seconds - frame.time.seconds) <= 0.34
        && $0.time != frame.time }
    let change = close.map {
        max(distance($0.visual, frame.visual), abs($0.visual.light - frame.visual.light))
    }.max()
    let stability = change.map { 100 * clamp(1 - $0 / 0.62) } ?? 65
    return Ranked(sample: frame, scores: Scores(
        theme: topics.similarity(frame.visual), sharpness: frame.visual.sharpness,
        exposure: frame.visual.exposure, composition: frame.visual.composition, stability: stability
    ))
}

private func distinct(_ frames: [Ranked], limit: Int) -> [Ranked] {
    let sorted = frames.sorted {
        if $0.scores.total != $1.scores.total { return $0.scores.total > $1.scores.total }
        if $0.scores.theme != $1.scores.theme { return $0.scores.theme > $1.scores.theme }
        if $0.scores.sharpness != $1.scores.sharpness { return $0.scores.sharpness > $1.scores.sharpness }
        return $0.sample.time < $1.sample.time
    }
    var chosen: [Ranked] = []
    for frame in sorted {
        let duplicates = chosen.contains {
            let first = $0.sample.visual
            let second = frame.sample.visual
            return (first.hash ^ second.hash).nonzeroBitCount <= 5 && distance(first, second) < 0.20
        }
        if !duplicates { chosen.append(frame) }
        if chosen.count == limit { break }
    }
    return chosen
}

func analyze(_ asset: AVAsset, preview: CGImage?, previewStatus: String, in output: URL) async throws -> Analysis {
    do {
        return try await analyze(NativeFrames(asset), preview: preview, previewStatus: previewStatus, in: output)
    } catch CoverError.invalidVideo {
        guard let input = (asset as? AVURLAsset)?.url else { throw CoverError.invalidVideo }
        return try await analyze(FFmpegFrames(input: input, output: output),
                                 preview: preview, previewStatus: previewStatus, in: output)
    }
}

private func analyze(_ source: any CoverFrames, preview: CGImage?, previewStatus: String,
                     in output: URL) async throws -> Analysis {
    let duration = source.duration
    let midpoint = CMTimeMultiplyByRatio(duration, multiplier: 1, divisor: 2)
    let full = CMTime.zero..<duration
    let latterHalf = midpoint..<duration
    let shots = ThumbnailSampling.grid(0, duration.seconds, count: Int(min(120, max(24, ceil(duration.seconds / 2)))))
    let overview = await ThumbnailSampling.sample(source, times: shots, in: full, detailed: false)
    guard !overview.isEmpty else { throw CoverError.invalidVideo }
    let topics = Topics(samples: overview)
    let grid = ThumbnailSampling.grid(midpoint.seconds, duration.seconds,
                                      count: Int(min(60, max(12, ceil(duration.seconds / 4)))))
    let candidateTimes = Array(Set(grid + topics.shotCenters.filter(latterHalf.contains))).sorted()
    let coarse = await ThumbnailSampling.sample(source, times: candidateTimes, in: latterHalf, detailed: true)
    let seeds = distinct(coarse.filter { !$0.visual.black }.map { score($0, topics: topics, neighbors: coarse) }, limit: 3)
    let refinement = seeds.flatMap { seed in
        (-4...4).map { seed.sample.time + CMTime(value: Int64($0) * 3, timescale: 20) }
    }.filter(latterHalf.contains)
    let refined = await ThumbnailSampling.sample(source, times: Array(Set(refinement)).sorted(),
                                                 in: latterHalf, detailed: true)
    let frames = (coarse + refined).filter { !$0.visual.black }
    let ranks = frames.map { score($0, topics: topics, neighbors: refined.isEmpty ? coarse : refined) }
        .filter { $0.scores.stability >= 42 }
    let old = preview.flatMap { Visual($0, findSubject: true) }
    if let preview { try saveImage(preview, to: output.appendingPathComponent("current.png")) }

    var defects: [String] = []
    var oldScore: Double?
    if let old {
        if old.black {
            defects.append("black")
        } else {
            let oldFrame = Sample(time: .zero, visual: old)
            let metrics = score(oldFrame, topics: topics, neighbors: []).scores
            oldScore = metrics.total
            if metrics.sharpness < 52 && ranks.contains(where: { $0.scores.sharpness >= 72 }) {
                defects.append("possible_blur")
            }
            let featureMismatch = old.feature != nil && topics.hasFeaturePrint && metrics.theme < 58
            let colorAndShapeMismatch = overview.count >= 12 && topics.differsInColorAndShape(old)
            if topics.count > 0 && (featureMismatch || colorAndShapeMismatch) {
                defects.append("possible_theme_mismatch")
            }
        }
    } else if previewStatus == "missing" {
        defects.append("missing_needs_photos_confirmation")
    }
    let priorHints = old.map { existing in
        overview.filter {
            ($0.visual.hash ^ existing.hash).nonzeroBitCount <= 5 && distance($0.visual, existing) < 0.16
                && abs($0.visual.light - existing.light) < 0.12
        }.prefix(8).map { FrameTime($0.time) }
    } ?? []

    var final: [(rank: Ranked, image: CGImage)] = []
    var decodedTimes = Set<Int64>()
    for candidate in distinct(ranks, limit: 9) {
        guard let item = try? await source.frame(at: candidate.sample.time, exact: true), latterHalf.contains(item.actualTime),
              decodedTimes.insert(ThumbnailSampling.timeKey(item.actualTime)).inserted,
              let visual = autoreleasepool(invoking: { Visual(item.image, findSubject: true) }), !visual.black
        else { continue }
        let exact = score(Sample(time: item.actualTime, visual: visual), topics: topics, neighbors: refined)
        if exact.scores.passes, exact.scores.stability >= 42,
           oldScore.map({ exact.scores.total >= $0 + 8 }) ?? true {
            final.append((exact, item.image))
        }
    }

    let firstThree = distinct(final.map(\.rank), limit: 3)
    let candidates = try firstThree.enumerated().map { index, rank in
        let name = "candidate-\(index + 1).png"
        guard let image = final.first(where: { $0.rank.sample.time == rank.sample.time })?.image
        else { throw CoverError.unableToWritePreview }
        try saveImage(image, to: output.appendingPathComponent(name))
        return Candidate(time: FrameTime(rank.sample.time), preview: name,
                         frame_hash: String(rank.sample.visual.hash, radix: 16),
                         subject: rank.sample.visual.subject, scores: rank.scores, total: rank.scores.total)
    }
    let strong = firstThree.first.map { first in
        let margin = firstThree.dropFirst().first.map { first.scores.total - $0.scores.total }
        return overview.count >= 6 && topics.count > 0 && first.sample.visual.feature != nil
            && first.sample.visual.subject != "full_frame"
            && (margin.map { $0 >= 5 } ?? (first.scores.total >= 85))
    } ?? false
    return Analysis(
        decode_backend: source.backend, duration_seconds: duration.seconds, defects: defects,
        current_cover_hash: old.map { String($0.hash, radix: 16) },
        prior_frame_hints: priorHints, distinct_samples: overview.count, theme_clusters: topics.count,
        confidence: candidates.isEmpty ? "no_candidate" : (strong ? "high_heuristic" : "review"),
        candidates: candidates
    )
}
