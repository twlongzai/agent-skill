import AVFoundation
import Foundation
import ImageIO

protocol CoverFrames {
    var duration: CMTime { get }
    var backend: String { get }

    func frame(at time: CMTime, exact: Bool) async throws -> (image: CGImage, actualTime: CMTime)
}

struct NativeFrames: CoverFrames {
    let duration: CMTime
    let backend = "avfoundation"
    private let generator: AVAssetImageGenerator

    init(_ asset: AVAsset) async throws {
        duration = try await asset.load(.duration)
        guard duration.isNumeric, duration.seconds > 0,
              !(try await asset.loadTracks(withMediaType: .video)).isEmpty else { throw CoverError.invalidVideo }
        generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 512, height: 512)
        if #available(macOS 15, *) { generator.dynamicRangePolicy = .forceSDR }
    }

    func frame(at time: CMTime, exact: Bool) async throws -> (image: CGImage, actualTime: CMTime) {
        let tolerance = exact ? .zero : CMTime(value: 1, timescale: 12)
        generator.requestedTimeToleranceBefore = tolerance
        generator.requestedTimeToleranceAfter = tolerance
        return try await generator.image(at: time)
    }
}

private enum FFmpegError: LocalizedError {
    case unavailable
    case unreadable
    case hdr
    case frameNotFound

    var errorDescription: String? {
        switch self {
        case .unavailable: "Local decoding was unavailable. Provide ffmpeg and ffprobe on PATH or use an authorized current-version export."
        case .unreadable: "FFmpeg could not read the local video timeline."
        case .hdr: "The FFmpeg fallback requires SDR. Use the native decoder or a verified SDR export of the current timeline."
        case .frameNotFound: "FFmpeg could not return a timestamped frame."
        }
    }
}

private struct Probe: Decodable {
    struct Format: Decodable {
        let duration: String?
        let start_time: String?
    }
    struct Stream: Decodable {
        let color_transfer: String?
        let duration: String?
    }
    let format: Format
    let streams: [Stream]
}

struct FFmpegFrames: CoverFrames {
    let duration: CMTime
    let backend = "ffmpeg"
    private let input: URL
    private let origin: CMTime
    private let decoder: URL
    private let output: URL

    init(input: URL, output: URL) throws {
        guard input.isFileURL, FileManager.default.isReadableFile(atPath: input.path),
              let decoder = Self.executable("ffmpeg"), let probe = Self.executable("ffprobe")
        else { throw FFmpegError.unavailable }
        let data = try Self.capture(probe, [
            "-v", "error", "-protocol_whitelist", "file,pipe", "-select_streams", "v:0", "-show_entries",
            "stream=duration,color_transfer:format=duration,start_time", "-of", "json", "-i", input.path,
        ], in: output).data
        guard let info = try? JSONDecoder().decode(Probe.self, from: data),
              let stream = info.streams.first,
              let seconds = Double(info.format.duration ?? stream.duration ?? ""),
              seconds.isFinite, seconds > 0 else { throw FFmpegError.unreadable }
        if ["smpte2084", "arib-std-b67"].contains(stream.color_transfer ?? "") {
            throw FFmpegError.hdr
        }
        duration = CMTime(seconds: seconds, preferredTimescale: 1_000_000)
        let start = Double(info.format.start_time ?? "0") ?? 0
        guard start.isFinite else { throw FFmpegError.unreadable }
        origin = CMTime(seconds: start, preferredTimescale: 1_000_000)
        self.decoder = decoder
        self.input = input
        self.output = output
    }

    func frame(at time: CMTime, exact: Bool) async throws -> (image: CGImage, actualTime: CMTime) {
        // Seek just before the requested tick, then use the decoded PTS from showinfo.
        let seconds = max(0, time.seconds - 0.000001)
        let seek = String(format: "%.6f", locale: Locale(identifier: "en_US_POSIX"), seconds)
        let result = try Self.capture(decoder, [
            "-hide_banner", "-nostdin", "-loglevel", "info", "-copyts", "-ss", seek, "-threads", "1",
            "-protocol_whitelist", "file,pipe", "-i", input.path, "-map", "0:v:0", "-filter_threads", "1",
            "-vf", "scale=512:512:force_original_aspect_ratio=decrease,showinfo",
            "-frames:v", "1", "-fps_mode", "passthrough", "-f", "image2pipe", "-c:v", "png", "-threads", "1", "-",
        ], in: output)
        let logLines = result.log.split(separator: "\n")
        func match(_ pattern: String) -> [Int64] {
            guard let expression = try? NSRegularExpression(pattern: pattern) else { return [] }
            for line in logLines where line.contains("Parsed_showinfo") {
                let message = String(line)
                if let match = expression.firstMatch(in: message, range: NSRange(message.startIndex..., in: message)) {
                    return (1..<match.numberOfRanges).compactMap { index in
                        Range(match.range(at: index), in: message).flatMap { Int64(message[$0]) }
                    }
                }
            }
            return []
        }
        let rate = match(#"config in time_base:\s*(\d+)/(\d+)"#)
        guard rate.count == 2, rate[0] > 0, let timescale = Int32(exactly: rate[1]), timescale > 0,
              let pts = match(#"\bn:\s*0\s+pts:\s*(-?\d+)"#).first,
              let source = CGImageSourceCreateWithData(result.data as CFData, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { throw FFmpegError.frameNotFound }
        let (value, overflow) = pts.multipliedReportingOverflow(by: rate[0])
        guard !overflow else { throw FFmpegError.frameNotFound }
        let actualTime = CMTime(value: value, timescale: timescale) - origin
        if exact && abs(actualTime.seconds - time.seconds) > 0.000002 { throw FFmpegError.frameNotFound }
        return (image, actualTime)
    }

    private static func executable(_ name: String) -> URL? {
        let path = ProcessInfo.processInfo.environment["PATH"] ?? ""
        let directories = path.split(separator: ":").map(String.init) + ["/opt/homebrew/bin", "/usr/local/bin"]
        return directories.filter { $0.hasPrefix("/") }
            .map { URL(fileURLWithPath: $0).appendingPathComponent(name) }
            .first { FileManager.default.isExecutableFile(atPath: $0.path) }
    }

    private static func capture(_ executable: URL, _ arguments: [String], in directory: URL) throws
        -> (data: Data, log: String) {
        let log = directory.appendingPathComponent(".decoder-\(UUID().uuidString)")
        guard FileManager.default.createFile(atPath: log.path, contents: nil) else { throw FFmpegError.unreadable }
        defer { try? FileManager.default.removeItem(at: log) }
        let stderr = try FileHandle(forWritingTo: log)
        defer { try? stderr.close() }
        let process = Process()
        let stdout = Pipe()
        process.executableURL = executable
        process.arguments = arguments
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = stdout
        process.standardError = stderr
        try process.run()
        let bytes = stdout.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else { throw FFmpegError.unreadable }
        return (bytes, (try? String(contentsOf: log, encoding: .utf8)) ?? "")
    }
}
