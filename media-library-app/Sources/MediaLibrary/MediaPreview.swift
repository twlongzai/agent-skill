import AppKit
import AVKit
import Combine
import CryptoKit
import ImageIO
import QuickLookThumbnailing
import SwiftUI
import UniformTypeIdentifiers

private struct NativeVideoView: NSViewRepresentable {
    let player: AVPlayer

    func makeNSView(context: Context) -> AVPlayerView {
        let view = AVPlayerView()
        view.controlsStyle = .inline
        view.videoGravity = .resizeAspect
        view.player = player
        return view
    }

    func updateNSView(_ view: AVPlayerView, context: Context) {
        if view.player !== player { view.player = player }
    }

    static func dismantleNSView(_ view: AVPlayerView, coordinator: ()) {
        view.player = nil
    }
}

private final class PreviewImage: @unchecked Sendable {
    let image: CGImage

    init(_ image: CGImage) {
        self.image = image
    }

    var decodedSize: Int { image.bytesPerRow * image.height }
}

private actor ThumbnailLoader {
    static let shared = ThumbnailLoader()

    private let memory = NSCache<NSString, PreviewImage>()
    private let location: URL?
    private var running = 0
    private var waiters: [CheckedContinuation<Void, Never>] = []

    init() {
        memory.totalCostLimit = 96 * 1024 * 1024
        let arguments = CommandLine.arguments
        if let position = arguments.firstIndex(of: "--support-directory"), position + 1 < arguments.count {
            location = URL(fileURLWithPath: arguments[position + 1], isDirectory: true)
                .appendingPathComponent("ThumbnailCache", isDirectory: true)
        } else {
            location = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
                .appendingPathComponent("com.confludata.macos-media-library/Thumbnails", isDirectory: true)
        }
    }

    func thumbnail(for item: MediaItem, access: MediaFileAccess?, pixelSize: Int) async -> PreviewImage? {
        let identity = "\(item.id)|\(item.versionKey)|\(pixelSize)"
        if let image = memory.object(forKey: identity as NSString) { return image }
        await acquire()
        defer { release() }
        guard !Task.isCancelled else { return nil }
        if let image = memory.object(forKey: identity as NSString) { return image }

        let diskURL = location?.appendingPathComponent(cacheFilename(identity))
        let kind = item.kind
        let work = Task.detached(priority: .utility) { () -> PreviewImage? in
            defer { withExtendedLifetime(access) {} }
            if let diskURL,
               let diskSource = CGImageSourceCreateWithURL(diskURL as CFURL, nil),
               let saved = CGImageSourceCreateImageAtIndex(diskSource, 0, nil) {
                return PreviewImage(saved)
            }
            guard let access, !Task.isCancelled,
                  let image = await Self.loadThumbnail(from: access.url, kind: kind, pixelSize: pixelSize) else { return nil }
            if let diskURL, !Task.isCancelled { Self.cache(image, at: diskURL) }
            return image
        }
        let image = await withTaskCancellationHandler {
            await work.value
        } onCancel: {
            work.cancel()
        }
        if let image { memory.setObject(image, forKey: identity as NSString, cost: image.decodedSize) }
        return image
    }

    private func acquire() async {
        if running < 4 {
            running += 1
        } else {
            await withCheckedContinuation { waiters.append($0) }
        }
    }

    private func release() {
        if waiters.isEmpty {
            running -= 1
        } else {
            waiters.removeFirst().resume()
        }
    }

    private func cacheFilename(_ identity: String) -> String {
        let digest = SHA256.hash(data: Data(identity.utf8))
        return digest.map { String(format: "%02x", $0) }.joined() + ".jpg"
    }

    private static func cache(_ image: PreviewImage, at destination: URL) {
        let manager = FileManager.default
        let parent = destination.deletingLastPathComponent()
        guard (try? manager.createDirectory(at: parent, withIntermediateDirectories: true)) != nil else { return }
        let output = NSMutableData()
        guard let encoder = CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil) else { return }
        CGImageDestinationAddImage(encoder, image.image, [kCGImageDestinationLossyCompressionQuality: 0.83] as CFDictionary)
        guard CGImageDestinationFinalize(encoder) else { return }
        let data = output as Data
        try? data.write(to: destination, options: .atomic)
    }

    private static func loadThumbnail(from url: URL, kind: MediaKind, pixelSize: Int) async -> PreviewImage? {
        if kind == .photo, let image = downsample(at: url, pixelSize: pixelSize) { return image }
        if kind == .video {
            let asset = AVURLAsset(url: url)
            let generator = AVAssetImageGenerator(asset: asset)
            generator.appliesPreferredTrackTransform = true
            generator.maximumSize = CGSize(width: pixelSize, height: pixelSize)
            let duration = try? await asset.load(.duration)
            let seconds = duration?.seconds ?? 0
            let timestamp = seconds.isFinite && seconds > 0 ? min(2, seconds / 8) : 0
            if !Task.isCancelled,
               let frame = try? await generator.image(at: CMTime(seconds: timestamp, preferredTimescale: 600)) {
                return PreviewImage(frame.image)
            }
        }
        guard !Task.isCancelled else { return nil }
        let request = QLThumbnailGenerator.Request(
            fileAt: url, size: CGSize(width: pixelSize, height: pixelSize), scale: 1,
            representationTypes: .thumbnail
        )
        let thumbnail = try? await QLThumbnailGenerator.shared.generateBestRepresentation(for: request)
        return thumbnail.map { PreviewImage($0.cgImage) }
    }
}

private func downsample(at url: URL, pixelSize: Int) -> PreviewImage? {
    guard let input = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
    let options: [CFString: Any] = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceCreateThumbnailWithTransform: true,
        kCGImageSourceThumbnailMaxPixelSize: pixelSize,
        kCGImageSourceShouldCacheImmediately: true
    ]
    return CGImageSourceCreateThumbnailAtIndex(input, 0, options as CFDictionary).map(PreviewImage.init)
}

struct MediaThumbnail: View {
    let item: MediaItem
    let online: Bool
    let pixelSize: Int
    let access: @MainActor () -> MediaFileAccess?
    @State private var storedImage: PreviewImage?

    var body: some View {
        GeometryReader { geometry in
            ZStack {
                Color(nsColor: .quaternaryLabelColor).opacity(0.56)
                if let storedImage {
                    Image(decorative: storedImage.image, scale: 1)
                        .resizable()
                        .scaledToFill()
                        .frame(width: geometry.size.width, height: geometry.size.height)
                        .clipped()
                } else {
                    Image(systemName: item.kind == .photo ? "photo" : "film")
                        .font(.title3)
                        .foregroundStyle(.tertiary)
                }
            }
        }
        .accessibilityHidden(true)
        .task(id: ThumbnailTaskKey(version: item.versionKey, online: online)) {
            storedImage = nil
            let image = await ThumbnailLoader.shared.thumbnail(for: item, access: online ? access() : nil, pixelSize: pixelSize)
            if !Task.isCancelled { storedImage = image }
        }
    }

    private struct ThumbnailTaskKey: Equatable {
        let version: String
        let online: Bool
    }
}

struct MediaInspector: View {
    let item: MediaItem
    @ObservedObject var library: LibraryStore
    @State private var draftTag = ""
    @State private var photo: PreviewImage?
    @State private var player: AVPlayer?
    @State private var playbackAccess: MediaFileAccess?
    @State private var playbackStatus: AnyCancellable?
    @State private var information = PreviewMetadata()
    @State private var isLoading = false
    @State private var previewProblem: String?
    @State private var enlarged = false

    private var annotation: MediaAnnotation { library.annotation(for: item) }

    var body: some View {
        let online = library.canRead(item)
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                header(online: online)
                if enlarged {
                    Color.clear.frame(height: 224)
                } else {
                    preview(online: online, height: 224)
                        .onTapGesture(count: 2) {
                            if photo != nil { enlarged = true }
                        }
                }
                details
                Divider()
                tags
            }
            .padding(17)
        }
        .background(Color(nsColor: .controlBackgroundColor))
        .task(id: MediaPreviewKey(version: item.versionKey, online: online)) {
            await loadPreview(access: online ? library.access(for: item) : nil)
        }
        .sheet(isPresented: $enlarged) {
            VStack(spacing: 12) {
                HStack {
                    Text(item.filename).font(.headline).lineLimit(1).truncationMode(.middle)
                    Spacer()
                    Button("關閉") { enlarged = false }.keyboardShortcut(.cancelAction)
                }
                preview(online: online, height: nil)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .padding(16)
            .frame(minWidth: 550, idealWidth: 880, minHeight: 360, idealHeight: 580)
        }
        .onDisappear(perform: stopPlayback)
    }

    private func header(online: Bool) -> some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 4) {
                Text(item.filename)
                    .font(.headline)
                    .lineLimit(2)
                    .truncationMode(.middle)
                    .textSelection(.enabled)
                Label(item.kind == .photo ? "照片" : "影片", systemImage: item.kind == .photo ? "photo" : "film")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            Spacer(minLength: 0)
            Button {
                enlarged = true
            } label: {
                Image(systemName: "arrow.up.left.and.arrow.down.right")
            }
            .accessibilityLabel("放大預覽")
            .help("放大預覽")
            .disabled(photo == nil && player == nil)

            Button {
                library.setFavorite(!annotation.favorite, for: item)
            } label: {
                Image(systemName: annotation.favorite ? "heart.fill" : "heart")
                    .foregroundStyle(annotation.favorite ? Color.pink : Color.primary)
            }
            .accessibilityLabel(annotation.favorite ? "取消收藏" : "加入收藏")
            .help(annotation.favorite ? "取消收藏" : "加入收藏")

            Button {
                guard let access = library.access(for: item) else { return }
                withExtendedLifetime(access) {
                    NSWorkspace.shared.activateFileViewerSelecting([access.url])
                }
            } label: {
                Image(systemName: "folder")
            }
            .accessibilityLabel("在 Finder 顯示")
            .help("在 Finder 顯示")
            .disabled(!online)
        }
        .buttonStyle(.borderless)
    }

    private func preview(online: Bool, height: CGFloat?) -> some View {
        ZStack {
            Color(nsColor: .quaternaryLabelColor).opacity(0.44)
            if let player {
                NativeVideoView(player: player)
                    .accessibilityLabel("影片預覽")
            } else if let photo {
                Image(photo.image, scale: 1, label: Text("媒體預覽"))
                    .resizable()
                    .scaledToFit()
                if !online {
                    Label("離線縮圖", systemImage: "externaldrive.badge.exclamationmark")
                        .font(.caption)
                        .padding(5)
                        .background(.regularMaterial, in: .capsule)
                        .padding(7)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
                }
            } else if isLoading {
                ProgressView()
                    .controlSize(.small)
                    .accessibilityLabel("正在載入預覽")
            } else if let previewProblem {
                VStack(spacing: 8) {
                    Image(systemName: "exclamationmark.triangle")
                    Text(previewProblem).multilineTextAlignment(.center)
                    if online {
                        Button("開啟原始檔") {
                            guard let access = library.access(for: item) else { return }
                            withExtendedLifetime(access) { _ = NSWorkspace.shared.open(access.url) }
                        }
                        .controlSize(.small)
                    }
                }
                .font(.callout)
                .foregroundStyle(.secondary)
                .padding(12)
            } else {
                MediaThumbnail(item: item, online: false, pixelSize: 400) { nil }
            }
        }
        .frame(height: height)
        .clipShape(.rect(cornerRadius: 9))
    }

    private var details: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("檔案資訊").font(.headline)
            Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: 7) {
                detail("拍攝日期", item.captureDate?.localDate ?? "未知")
                if let capture = item.captureDate {
                    detail("時間原值", capture.rawValue)
                    if let offset = capture.offset { detail("時區偏移", offset) }
                    detail("日期來源", capture.source)
                }
                detail("大小", ByteCountFormatter.string(fromByteCount: item.byteCount, countStyle: .file))
                if let width = information.width, let height = information.height {
                    detail("尺寸", "\(width.formatted()) × \(height.formatted()) px")
                }
                if let duration = information.duration { detail("長度", durationLabel(duration)) }
                if let orientation = information.orientation { detail("方向", orientationLabel(orientation)) }
                detail("格式", URL(fileURLWithPath: item.filename).pathExtension.uppercased())
                detail("檔案修改", item.modifiedAt.formatted(date: .abbreviated, time: .shortened))
                detail("相對路徑", item.relativePath)
            }
            .font(.callout)
        }
    }

    private func detail(_ name: String, _ value: String) -> some View {
        GridRow(alignment: .firstTextBaseline) {
            Text(name).foregroundStyle(.secondary).fixedSize()
            Text(value)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var tags: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("標籤").font(.headline)
            HStack(spacing: 7) {
                TextField("新增標籤", text: $draftTag)
                    .onSubmit(addTags)
                Button("新增", action: addTags)
                    .disabled(draftTag.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
            if !annotation.tags.isEmpty {
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 102), alignment: .leading)], alignment: .leading, spacing: 7) {
                    ForEach(annotation.tags, id: \.self) { tag in
                        HStack(spacing: 4) {
                            Text(tag)
                                .lineLimit(1)
                            Button {
                                library.setTags(annotation.tags.filter { $0 != tag }, for: item)
                            } label: {
                                Image(systemName: "xmark.circle.fill")
                                    .foregroundStyle(.secondary)
                            }
                            .buttonStyle(.plain)
                            .accessibilityLabel("移除標籤 \(tag)")
                        }
                        .help(tag)
                        .font(.callout)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 4)
                        .background(.regularMaterial, in: .capsule)
                    }
                }
            }
        }
    }

    @MainActor
    private func loadPreview(access: MediaFileAccess?) async {
        defer { withExtendedLifetime(access) {} }
        stopPlayback()
        photo = nil
        previewProblem = nil
        information = PreviewMetadata()
        guard let access else {
            isLoading = false
            var cached = await ThumbnailLoader.shared.thumbnail(for: item, access: nil, pixelSize: 400)
            if cached == nil && !Task.isCancelled {
                cached = await ThumbnailLoader.shared.thumbnail(for: item, access: nil, pixelSize: 96)
            }
            guard !Task.isCancelled else { return }
            if let cached {
                photo = cached
            } else {
                previewProblem = "檔案目前無法讀取"
            }
            return
        }
        let url = access.url
        isLoading = true
        if item.kind == .photo {
            let work = Task.detached(priority: .userInitiated) {
                let properties = photoMetadata(at: url)
                let image = downsample(at: url, pixelSize: 1900)
                return (image, properties)
            }
            let (image, properties) = await withTaskCancellationHandler {
                await work.value
            } onCancel: {
                work.cancel()
            }
            guard !Task.isCancelled else { return }
            information = properties
            if let image {
                photo = image
            } else {
                let quickLookImage = await ThumbnailLoader.shared.thumbnail(for: item, access: access, pixelSize: 800)
                guard !Task.isCancelled else { return }
                photo = quickLookImage
                if quickLookImage == nil { previewProblem = "無法解碼這張照片" }
            }
        } else {
            let asset = AVURLAsset(url: url)
            let playable = (try? await asset.load(.isPlayable)) ?? false
            let metadata = await videoMetadata(for: asset)
            guard !Task.isCancelled else { return }
            information = metadata
            if playable {
                let playerItem = AVPlayerItem(asset: asset)
                playbackAccess = access
                player = AVPlayer(playerItem: playerItem)
                playbackStatus = playerItem.publisher(for: \.status, options: [.initial, .new])
                    .receive(on: DispatchQueue.main)
                    .sink { status in
                        if status == .failed {
                            stopPlayback()
                            previewProblem = "播放失敗，請試著開啟原始檔"
                        }
                    }
            } else {
                previewProblem = "無法播放這部影片"
            }
        }
        isLoading = false
    }

    private func stopPlayback() {
        playbackStatus?.cancel()
        playbackStatus = nil
        player?.pause()
        player?.replaceCurrentItem(with: nil)
        player = nil
        playbackAccess = nil
    }

    private func addTags() {
        let added = draftTag.split(whereSeparator: { $0 == "," || $0 == "，" }).map(String.init)
        library.setTags(annotation.tags + added, for: item)
        draftTag = ""
    }

    private func durationLabel(_ seconds: Double) -> String {
        let duration = Duration.seconds(seconds)
        return duration.formatted(.time(pattern: seconds >= 3600 ? .hourMinuteSecond : .minuteSecond))
    }

    private func orientationLabel(_ orientation: Int) -> String {
        switch orientation {
        case 1: "正常"
        case 2: "水平翻轉"
        case 3: "旋轉 180°"
        case 4: "垂直翻轉"
        case 5, 7: "旋轉及翻轉（\(orientation)）"
        case 6: "順時針旋轉 90°"
        case 8: "逆時針旋轉 90°"
        default: "\(orientation)"
        }
    }

    private struct MediaPreviewKey: Equatable {
        let version: String
        let online: Bool
    }
}

private struct PreviewMetadata: Sendable {
    var width: Int?
    var height: Int?
    var orientation: Int?
    var duration: Double?
}

private func photoMetadata(at url: URL) -> PreviewMetadata {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary),
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any] else {
        return PreviewMetadata()
    }
    let width = properties[kCGImagePropertyPixelWidth] as? Int
    let height = properties[kCGImagePropertyPixelHeight] as? Int
    let orientation = properties[kCGImagePropertyOrientation] as? Int
    let rotated = orientation.map { (5...8).contains($0) } ?? false
    return PreviewMetadata(width: rotated ? height : width, height: rotated ? width : height, orientation: orientation)
}

private func videoMetadata(for asset: AVURLAsset) async -> PreviewMetadata {
    var result = PreviewMetadata()
    if let time = try? await asset.load(.duration), time.seconds.isFinite && time.seconds >= 0 {
        result.duration = time.seconds
    }
    if let track = try? await asset.loadTracks(withMediaType: .video).first,
       let size = try? await track.load(.naturalSize),
       let transform = try? await track.load(.preferredTransform) {
        let bounds = CGRect(origin: .zero, size: size).applying(transform)
        if bounds.width.isFinite, bounds.height.isFinite {
            result.width = Int(abs(bounds.width).rounded())
            result.height = Int(abs(bounds.height).rounded())
        }
    }
    return result
}
