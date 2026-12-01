import AppKit
import AVFoundation
import Darwin
import Foundation
import Photos

private enum ToolError: LocalizedError {
    case usage
    case accessDenied
    case videoNotFound
    case albumNotUnique
    case invalidOutputDirectory
    case invalidTime

    var errorDescription: String? {
        switch self {
        case .usage: usageText
        case .accessDenied: "Photos did not grant library access."
        case .videoNotFound: "The selected Photos video is unavailable."
        case .albumNotUnique: "Select exactly one album by its identifier. Run albums for choices."
        case .invalidOutputDirectory: "Provide an existing, empty output directory with owner-only permissions."
        case .invalidTime: "Provide a time within the current video timeline."
        }
    }
}

private let usageText = """
Usage:
  photos-cover-tool albums
  photos-cover-tool list album ALBUM_NAME
  photos-cover-tool list album-id ALBUM_ID
  photos-cover-tool list library
  photos-cover-tool inspect ASSET_ID OUTPUT_DIR [--icloud]
  photos-cover-tool preview ASSET_ID OUTPUT_DIR [--icloud]
  photos-cover-tool frame ASSET_ID SECONDS OUTPUT_DIR [--icloud]
  photos-cover-tool file VIDEO_PATH OUTPUT_DIR [CURRENT_COVER_PATH]
"""

private struct AlbumInfo: Encodable {
    let id: String
    let title: String
}

private struct AssetInfo: Encodable {
    let id: String
    let filename: String?
    let creation_date: Date?
    let modification_date: Date?
    let reported_duration_seconds: Double
    let pixel_width: Int
    let pixel_height: Int

    init(_ asset: PHAsset) {
        id = asset.localIdentifier
        let resource = PHAssetResource.assetResources(for: asset).first { $0.type == .video }
        #if compiler(>=6.4)
        if #available(macOS 27, *) {
            filename = resource?.filename
        } else {
            filename = resource?.originalFilename
        }
        #else
        filename = resource?.originalFilename
        #endif
        creation_date = asset.creationDate
        modification_date = asset.modificationDate
        reported_duration_seconds = asset.duration
        pixel_width = asset.pixelWidth
        pixel_height = asset.pixelHeight
    }
}

private struct Inventory: Encodable {
    let access: String
    let album: AlbumInfo?
    let videos: [AssetInfo]
}

private struct ResultFile: Encodable {
    let analysis_version = 1
    var asset: AssetInfo? = nil
    var status: String
    var preview_status: String? = nil
    var frame_hash: String? = nil
    var time: FrameTime? = nil
    var analysis: Analysis? = nil
    var worker_peak_bytes: Int? = peakWorkerBytes()
}

private func peakWorkerBytes() -> Int? {
    var current = rusage()
    var children = rusage()
    guard getrusage(RUSAGE_SELF, &current) == 0, current.ru_maxrss > 0 else { return nil }
    let childPeak = getrusage(RUSAGE_CHILDREN, &children) == 0 ? children.ru_maxrss : 0
    return current.ru_maxrss + max(0, childPeak)
}

private final class PhotosResponse<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<Value, Never>?

    init(_ continuation: CheckedContinuation<Value, Never>) {
        self.continuation = continuation
    }

    @discardableResult
    func finish(_ value: Value) -> Bool {
        lock.lock()
        let current = continuation
        continuation = nil
        lock.unlock()
        current?.resume(returning: value)
        return current != nil
    }
}

private struct PhotoResult<T> {
    let data: T?
    let status: String
}

private func request<T>(
    network: Bool,
    start: (@escaping (PhotoResult<T>) -> Void) -> PHImageRequestID
) async -> PhotoResult<T> {
    await withCheckedContinuation { continuation in
        let response = PhotosResponse(continuation)
        let id = start { response.finish($0) }
        DispatchQueue.global().asyncAfter(deadline: .now() + (network ? 180 : 30)) {
            if response.finish(PhotoResult(data: nil, status: "timeout")) {
                PHImageManager.default().cancelImageRequest(id)
            }
        }
    }
}

private func statusFromInfo(_ info: [AnyHashable: Any]?, otherwise fallback: String) -> String {
    if info?[PHImageCancelledKey] as? Bool == true { return "cancelled" }
    if info?[PHImageResultIsInCloudKey] as? Bool == true { return "icloud_pending" }
    if info?[PHImageErrorKey] != nil { return "photos_error" }
    return fallback
}

private func thumbnail(for asset: PHAsset, network: Bool) async -> PhotoResult<CGImage> {
    let options = PHImageRequestOptions()
    options.version = .current
    options.deliveryMode = .highQualityFormat
    options.resizeMode = .exact
    options.isNetworkAccessAllowed = network
    return await request(network: network) { finish in
        PHImageManager.default().requestImage(for: asset, targetSize: CGSize(width: 512, height: 512),
                                              contentMode: .aspectFit, options: options) { image, info in
            if info?[PHImageResultIsDegradedKey] as? Bool == true { return }
            let cgImage = image?.cgImage(forProposedRect: nil, context: nil, hints: nil)
            let status = cgImage != nil ? "ready" : statusFromInfo(info, otherwise: image == nil ? "missing" : "unreadable")
            finish(PhotoResult(data: cgImage, status: status))
        }
    }
}

private func currentVideo(for asset: PHAsset, network: Bool) async -> PhotoResult<AVAsset> {
    let options = PHVideoRequestOptions()
    options.version = .current
    options.deliveryMode = .highQualityFormat
    options.isNetworkAccessAllowed = network
    return await request(network: network) { finish in
        PHImageManager.default().requestAVAsset(forVideo: asset, options: options) { video, _, info in
            finish(PhotoResult(data: video, status: video == nil ? statusFromInfo(info, otherwise: "unavailable") : "ready"))
        }
    }
}

private func authorize() async throws -> String {
    let known = PHPhotoLibrary.authorizationStatus(for: .readWrite)
    let access = known == .notDetermined ? await PHPhotoLibrary.requestAuthorization(for: .readWrite) : known
    switch access {
    case .authorized: return "authorized"
    case .limited: return "limited"
    default: throw ToolError.accessDenied
    }
}

private func values<T>(_ result: PHFetchResult<T>) -> [T] {
    (0..<result.count).map(result.object(at:))
}

private func albums() -> [PHAssetCollection] {
    values(PHAssetCollection.fetchAssetCollections(with: .album, subtype: .any, options: nil))
}

private func albumInfo(_ collection: PHAssetCollection) -> AlbumInfo {
    AlbumInfo(id: collection.localIdentifier, title: collection.localizedTitle ?? "")
}

private func inventory(_ args: [String], access: String) throws -> Inventory {
    let collection: PHAssetCollection?
    let options = PHFetchOptions()
    options.predicate = NSPredicate(format: "mediaType == %d", PHAssetMediaType.video.rawValue)
    options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: true)]
    switch args.first {
    case "library" where args.count == 1:
        collection = nil
    case "album" where args.count == 2:
        let requested = args[1].trimmingCharacters(in: .whitespacesAndNewlines)
        let matches = albums().filter {
            $0.localizedTitle?.trimmingCharacters(in: .whitespacesAndNewlines) == requested
        }
        guard matches.count == 1, let match = matches.first else { throw ToolError.albumNotUnique }
        collection = match
    case "album-id" where args.count == 2:
        guard let match = PHAssetCollection.fetchAssetCollections(withLocalIdentifiers: [args[1]], options: nil)
            .firstObject else { throw ToolError.albumNotUnique }
        collection = match
    default:
        throw ToolError.usage
    }
    let result = collection.map { PHAsset.fetchAssets(in: $0, options: options) }
        ?? PHAsset.fetchAssets(with: .video, options: options)
    return Inventory(access: access, album: collection.map(albumInfo), videos: values(result).map(AssetInfo.init))
}

private func video(id: String) throws -> PHAsset {
    guard let asset = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject,
          asset.mediaType == .video else { throw ToolError.videoNotFound }
    return asset
}

private func outputDirectory(_ path: String) throws -> URL {
    let directory = URL(fileURLWithPath: path, isDirectory: true).resolvingSymlinksInPath()
    let filesystem = FileManager.default
    let attributes = try filesystem.attributesOfItem(atPath: directory.path)
    guard attributes[.type] as? FileAttributeType == .typeDirectory,
          let permissions = attributes[.posixPermissions] as? NSNumber,
          permissions.intValue & 0o077 == 0,
          try filesystem.contentsOfDirectory(atPath: directory.path).isEmpty
    else { throw ToolError.invalidOutputDirectory }
    return directory
}

private func writeJSON<T: Encodable>(_ record: T, to directory: URL? = nil) throws {
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
    encoder.dateEncodingStrategy = .iso8601
    var data = try encoder.encode(record)
    data.append(0x0a)
    if let directory {
        try data.write(to: directory.appendingPathComponent("result.json"), options: .atomic)
    } else {
        try FileHandle.standardOutput.write(contentsOf: data)
    }
}

@main
struct CoverTool {
    static func main() async {
        umask(0o077)
        do {
            try await run(Array(CommandLine.arguments.dropFirst()))
        } catch {
            let message = "\(error.localizedDescription)\n"
            FileHandle.standardError.write(Data(message.utf8))
            exit(2)
        }
    }

    static func run(_ input: [String]) async throws {
        guard let command = input.first else { throw ToolError.usage }
        var args = Array(input.dropFirst())
        if command == "--help" || command == "-h" {
            print(usageText)
            return
        }
        if command == "file", (2...3).contains(args.count) {
            let directory = try outputDirectory(args[1])
            let asset = AVURLAsset(url: URL(fileURLWithPath: args[0]))
            let preview = try args.count == 3 ? loadImage(URL(fileURLWithPath: args[2])) : nil
            let result = try await analyze(asset, preview: preview, previewStatus: "unprovided", in: directory)
            try writeJSON(ResultFile(status: "analyzed", analysis: result), to: directory)
            return
        }
        if command == "albums", args.isEmpty {
            _ = try await authorize()
            try writeJSON(albums().map(albumInfo))
            return
        }
        if command == "list", !args.isEmpty {
            let access = try await authorize()
            try writeJSON(inventory(args, access: access))
            return
        }
        let network = args.last == "--icloud"
        if network { args.removeLast() }
        guard (["inspect", "preview"].contains(command) && args.count == 2)
            || (command == "frame" && args.count == 3) else { throw ToolError.usage }

        let directory = try outputDirectory(args[args.count - 1])
        _ = try await authorize()
        let asset = try video(id: args[0])
        let identity = AssetInfo(asset)
        if command == "preview" || command == "inspect" {
            let preview = await thumbnail(for: asset, network: network)
            if command == "preview" {
                if let image = preview.data {
                    try saveImage(image, to: directory.appendingPathComponent("current.png"))
                }
                try writeJSON(ResultFile(asset: identity, status: preview.status,
                                         frame_hash: preview.data.flatMap(imageHash)), to: directory)
                return
            }
            let media = await currentVideo(for: asset, network: network)
            guard let playable = media.data else {
                try writeJSON(ResultFile(asset: identity, status: media.status, preview_status: preview.status),
                              to: directory)
                return
            }
            let result = try await analyze(playable, preview: preview.data, previewStatus: preview.status, in: directory)
            try writeJSON(ResultFile(asset: identity, status: "analyzed", preview_status: preview.status,
                                     analysis: result), to: directory)
        } else {
            let media = await currentVideo(for: asset, network: network)
            guard let playable = media.data else {
                try writeJSON(ResultFile(asset: identity, status: media.status), to: directory)
                return
            }
            guard let time = Double(args[1]), time.isFinite, time >= 0 else { throw ToolError.invalidTime }
            let length = try await playable.load(.duration)
            guard length.isNumeric, time < length.seconds else { throw ToolError.invalidTime }
            let requested = CMTime(seconds: time, preferredTimescale: 1_000_000)
            let image: (image: CGImage, actualTime: CMTime)
            do {
                image = try await NativeFrames(playable).frame(at: requested, exact: true)
            } catch {
                guard let url = (playable as? AVURLAsset)?.url else { throw error }
                image = try await FFmpegFrames(input: url, output: directory).frame(at: requested, exact: false)
            }
            try saveImage(image.image, to: directory.appendingPathComponent("frame.png"))
            try writeJSON(ResultFile(asset: identity, status: "ready", frame_hash: imageHash(image.image),
                                     time: FrameTime(image.actualTime)), to: directory)
        }
    }
}
