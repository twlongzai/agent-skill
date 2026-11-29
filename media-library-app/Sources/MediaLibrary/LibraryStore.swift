import AVFoundation
import Combine
import CryptoKit
import Darwin
import Foundation
import ImageIO
import UniformTypeIdentifiers

enum MediaKind: String, Codable, CaseIterable, Sendable {
    case photo
    case video
}

struct MediaCaptureDate: Codable, Hashable, Sendable {
    let rawValue: String
    let localDate: String?
    let offset: String?
    let source: String

    static func parse(_ rawValue: String, offset: String? = nil, source: String) -> Self? {
        let value = rawValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let prefix = value.range(
            of: #"^\d{4}([:\-])\d{2}\1\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[ ]?(?:Z|[+\-]\d{2}:?\d{2}))?)?$"#,
            options: .regularExpression
        ), prefix == value.startIndex..<value.endIndex else { return nil }

        let day = value.prefix(10).replacingOccurrences(of: ":", with: "-")
        let fields = day.split(separator: "-").compactMap { Int($0) }
        guard fields.count == 3 else { return nil }
        let (year, month, date) = (fields[0], fields[1], fields[2])
        let leapYear = year.isMultiple(of: 4) && (!year.isMultiple(of: 100) || year.isMultiple(of: 400))
        let daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
        guard (1800...2200).contains(year), (1...12).contains(month),
              (1...daysPerMonth[month - 1]).contains(date) else { return nil }

        let suffix = value.range(of: #"(?:Z|[+\-]\d{2}:?\d{2})$"#, options: .regularExpression)
        let explicitOffset = value.count > 10 ? suffix.map { String(value[$0]) } : nil
        let storedOffset = offset.flatMap { candidate in
            candidate.range(of: #"^(?:Z|[+\-]\d{2}:?\d{2})$"#, options: .regularExpression) == nil
                ? nil : candidate
        }
        return Self(rawValue: rawValue, localDate: day, offset: storedOffset ?? explicitOffset, source: source)
    }
}

struct MediaItem: Identifiable, Codable, Hashable, Sendable {
    let id: String
    let relativePath: String
    let filename: String
    let kind: MediaKind
    let byteCount: Int64
    let modifiedAt: Date
    var captureDate: MediaCaptureDate?
    var available: Bool
    let versionKey: String
    fileprivate let fileIdentity: String
}

struct MediaAnnotation: Codable, Hashable, Sendable {
    var favorite = false
    var tags: [String] = []

    var isEmpty: Bool { !favorite && tags.isEmpty }
}

enum LibraryState: Equatable {
    case noFolder
    case scanning(Int)
    case ready
    case offline(String)
    case partial(String)
}

private struct LibraryLocation: Codable, Identifiable, Sendable {
    let id: UUID
    var path: String
    var identity: String?
    var bookmark: Data?
}

private struct LibraryConfiguration: Codable {
    var active: UUID?
    var locations: [LibraryLocation] = []
}

private final class ScopedRootAccess: @unchecked Sendable {
    let url: URL
    private let started: Bool

    init(_ url: URL) {
        self.url = url
        started = url.startAccessingSecurityScopedResource()
    }

    deinit {
        if started { url.stopAccessingSecurityScopedResource() }
    }
}

struct MediaFileAccess: Sendable {
    let url: URL
    fileprivate let rootAccess: ScopedRootAccess
}

private struct StoredIndex: Codable, Sendable {
    var version = 1
    let items: [MediaItem]
}

private struct StoredAnnotation: Codable {
    let value: MediaAnnotation
    let lastKnownPath: String
    let fileIdentity: String
    let fileVersion: String

    init(value: MediaAnnotation, item: MediaItem) {
        self.value = value
        lastKnownPath = item.relativePath
        fileIdentity = item.fileIdentity
        fileVersion = item.versionKey
    }
}

private actor IndexWriter {
    private var writtenGenerations: [URL: Int] = [:]

    func save(items: [MediaItem], to url: URL, generation: Int) throws {
        guard generation >= writtenGenerations[url, default: 0] else { return }
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(StoredIndex(items: items)).write(to: url, options: .atomic)
        writtenGenerations[url] = generation
    }

    static func load(from url: URL) throws -> [MediaItem] {
        guard FileManager.default.fileExists(atPath: url.path) else { return [] }
        let value = try JSONDecoder().decode(StoredIndex.self, from: Data(contentsOf: url))
        guard value.version == 1 else { throw CocoaError(.coderReadCorrupt) }
        return value.items
    }
}

@MainActor
final class LibraryStore: ObservableObject {
    @Published private(set) var rootURL: URL?
    @Published private(set) var items: [MediaItem] = []
    @Published private(set) var annotations: [String: MediaAnnotation] = [:]
    @Published private(set) var state: LibraryState = .noFolder
    @Published private(set) var message: String?
    @Published private(set) var unlinkedAnnotationCount = 0

    private let supportDirectory: URL
    private let indexWriter = IndexWriter()
    private var configuration = LibraryConfiguration()
    private var activeAccess: ScopedRootAccess?
    private var indexTask: Task<Void, Never>?
    private var generation = 0
    private var annotationsReadable = true
    private var annotationRecords: [String: StoredAnnotation] = [:]

    private var currentLocation: LibraryLocation? {
        configuration.locations.first { $0.id == configuration.active }
    }

    private var configurationURL: URL { supportDirectory.appendingPathComponent("libraries.json") }

    init(defaultRoot: URL? = nil, supportDirectory: URL? = nil) {
        self.supportDirectory = supportDirectory ?? FileManager.default.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask
        )[0].appendingPathComponent("Confludata/Media Library", isDirectory: true)

        if FileManager.default.fileExists(atPath: configurationURL.path) {
            do {
                configuration = try JSONDecoder().decode(LibraryConfiguration.self, from: Data(contentsOf: configurationURL))
            } catch {
                message = "無法讀取已儲存的媒體庫設定。請重新選取資料夾。"
            }
        }

        if let saved = currentLocation {
            activate(saved)
        } else if let defaultRoot, message == nil {
            openFolder(defaultRoot)
        }
    }

    func openFolder(_ url: URL) {
        guard url.isFileURL else {
            message = "請選取本機或掛載磁碟上的資料夾。"
            return
        }

        let selectedAccess = ScopedRootAccess(url)
        let resolved = url.standardizedFileURL.resolvingSymlinksInPath()
        let identity = LibraryScanner.rootIdentity(at: resolved)
        let matched = configuration.locations.first { location in
            if let identity { return location.identity == identity || (location.identity == nil && location.path == resolved.path) }
            return location.path == resolved.path
        }
        var location = matched ?? LibraryLocation(id: UUID(), path: resolved.path, identity: identity)
        location.path = resolved.path
        location.identity = identity ?? location.identity
        location.bookmark = makeBookmark(for: selectedAccess) ?? location.bookmark
        let keepItems = configuration.active == location.id && rootURL != nil
        remember(location)
        message = nil
        saveConfiguration()
        activate(location, keepItems: keepItems, selectedAccess: selectedAccess)
    }

    func refresh() {
        guard let location = currentLocation else { return }
        activate(location, keepItems: true, selectedAccess: location.bookmark == nil ? activeAccess : nil)
    }

    func annotation(for item: MediaItem) -> MediaAnnotation {
        annotations[item.id] ?? MediaAnnotation()
    }

    func setFavorite(_ favorite: Bool, for item: MediaItem) {
        var value = annotation(for: item)
        value.favorite = favorite
        updateAnnotation(value, for: item)
    }

    func setTags(_ tags: [String], for item: MediaItem) {
        var identifiers = Set<String>()
        var value = annotation(for: item)
        value.tags = tags.compactMap { name in
            let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
            let key = clean.precomposedStringWithCanonicalMapping.folding(options: .caseInsensitive, locale: .current)
            return !clean.isEmpty && identifiers.insert(key).inserted ? clean : nil
        }
        updateAnnotation(value, for: item)
    }

    func fileURL(for item: MediaItem) -> URL? {
        access(for: item)?.url
    }

    func canRead(_ item: MediaItem) -> Bool {
        if case .offline = state { return false }
        return item.available && activeAccess != nil
    }

    func access(for item: MediaItem) -> MediaFileAccess? {
        guard canRead(item), let rootURL, let location = currentLocation, let activeAccess else { return nil }
        guard let identity = LibraryScanner.rootIdentity(at: rootURL),
              location.identity == nil || location.identity == identity,
              let url = LibraryScanner.checkedFileURL(for: item, in: rootURL) else { return nil }
        return MediaFileAccess(url: url, rootAccess: activeAccess)
    }

    private func updateAnnotation(_ value: MediaAnnotation, for item: MediaItem) {
        guard let location = currentLocation, items.contains(where: { $0.id == item.id }) else { return }
        guard annotationsReadable else {
            message = "既有標籤與收藏無法讀取，暫停更新以保護原有資料。"
            return
        }
        var updated = annotationRecords
        updated[item.id] = value.isEmpty ? nil : StoredAnnotation(value: value, item: item)
        do {
            try FileManager.default.createDirectory(at: libraryDirectory(location.id), withIntermediateDirectories: true)
            try JSONEncoder().encode(updated).write(to: annotationURL(location.id), options: .atomic)
            annotationRecords = updated
            annotations[item.id] = value.isEmpty ? nil : value
            recountUnlinkedAnnotations()
        } catch {
            message = "無法儲存標籤與收藏。\(error.localizedDescription)"
        }
    }

    private func recountUnlinkedAnnotations() {
        guard !annotations.isEmpty else {
            unlinkedAnnotationCount = 0
            return
        }
        let linked = Set(items.map(\.id))
        unlinkedAnnotationCount = annotations.keys.reduce(into: 0) { count, id in
            if !linked.contains(id) { count += 1 }
        }
    }

    private func remember(_ location: LibraryLocation) {
        configuration.locations.removeAll { $0.id == location.id }
        configuration.locations.append(location)
        configuration.active = location.id
    }

    private func saveConfiguration() {
        do {
            try FileManager.default.createDirectory(at: supportDirectory, withIntermediateDirectories: true)
            try JSONEncoder().encode(configuration).write(to: configurationURL, options: .atomic)
        } catch {
            message = "無法儲存媒體庫位置。\(error.localizedDescription)"
        }
    }

    private func activate(_ location: LibraryLocation, keepItems: Bool = false, selectedAccess: ScopedRootAccess? = nil) {
        indexTask?.cancel()
        generation += 1
        let requestedGeneration = generation
        let (resolvedLocation, rootAccess) = resolve(location, selectedAccess: selectedAccess)
        let root = rootAccess.url.standardizedFileURL.resolvingSymlinksInPath()
        activeAccess = rootAccess
        rootURL = root
        if !keepItems {
            items = []
            annotationsReadable = true
            let url = annotationURL(location.id)
            do {
                annotationRecords = FileManager.default.fileExists(atPath: url.path)
                    ? try JSONDecoder().decode([String: StoredAnnotation].self, from: Data(contentsOf: url))
                    : [:]
                annotations = annotationRecords.mapValues(\.value)
            } catch {
                annotationRecords = [:]
                annotations = [:]
                annotationsReadable = false
                message = "標籤與收藏讀取失敗。"
            }
            unlinkedAnnotationCount = 0
        }

        state = .scanning(items.count)
        let existingItems = items
        let indexURL = libraryDirectory(resolvedLocation.id).appendingPathComponent("index.json")
        let writer = indexWriter

        indexTask = Task.detached(priority: .userInitiated) { [weak self] in
            defer { withExtendedLifetime(rootAccess) {} }
            var previous = existingItems
            if !keepItems {
                do {
                    previous = try IndexWriter.load(from: indexURL)
                    await self?.showPrevious(previous, generation: requestedGeneration)
                } catch {
                    await self?.report("既有索引無法讀取，正在從資料夾重建。", generation: requestedGeneration)
                }
            }

            do {
                let hasPreviousIndex = !previous.isEmpty
                let result = try await LibraryScanner.scan(root: root, expectedIdentity: resolvedLocation.identity, previous: previous) { [weak self] batch, count in
                    await self?.showProgress(batch, count: count, generation: requestedGeneration, hasPreviousIndex: hasPreviousIndex)
                }
                try Task.checkCancellation()
                await self?.finish(result, location: resolvedLocation, generation: requestedGeneration)
                try Task.checkCancellation()
                do {
                    try await writer.save(items: result.items, to: indexURL, generation: requestedGeneration)
                } catch {
                    await self?.report("無法儲存索引。\(error.localizedDescription)", generation: requestedGeneration)
                }
            } catch is CancellationError {
                return
            } catch {
                await self?.showOffline(error.localizedDescription, with: previous, generation: requestedGeneration)
            }
        }
    }

    private func makeBookmark(for access: ScopedRootAccess) -> Data? {
        try? access.url.bookmarkData(
            options: [.withSecurityScope, .securityScopeAllowOnlyReadAccess],
            includingResourceValuesForKeys: nil,
            relativeTo: nil
        )
    }

    private func resolve(_ location: LibraryLocation, selectedAccess: ScopedRootAccess?) -> (LibraryLocation, ScopedRootAccess) {
        if let selectedAccess { return (location, selectedAccess) }
        let storedURL = URL(fileURLWithPath: location.path, isDirectory: true)
        guard let bookmark = location.bookmark else { return (location, ScopedRootAccess(storedURL)) }
        var stale = false
        guard let resolved = try? URL(
            resolvingBookmarkData: bookmark,
            options: [.withSecurityScope, .withoutUI, .withoutMounting],
            relativeTo: nil,
            bookmarkDataIsStale: &stale
        ) else { return (location, ScopedRootAccess(storedURL)) }

        let access = ScopedRootAccess(resolved)
        let realURL = resolved.standardizedFileURL.resolvingSymlinksInPath()
        guard LibraryScanner.rootIdentity(at: realURL) == location.identity else {
            return (location, ScopedRootAccess(storedURL))
        }
        var updated = location
        updated.path = realURL.path
        if stale { updated.bookmark = makeBookmark(for: access) ?? updated.bookmark }
        if updated.path != location.path || updated.bookmark != location.bookmark {
            remember(updated)
            saveConfiguration()
        }
        return (updated, access)
    }

    private func showPrevious(_ previous: [MediaItem], generation: Int) {
        guard generation == self.generation else { return }
        items = previous
        state = .scanning(previous.count)
        recountUnlinkedAnnotations()
    }

    private func showProgress(_ batch: [MediaItem], count: Int, generation: Int, hasPreviousIndex: Bool) {
        guard generation == self.generation else { return }
        if !hasPreviousIndex { items.append(contentsOf: batch) }
        state = .scanning(count)
    }

    private func finish(_ result: LibraryScanner.Result, location: LibraryLocation, generation: Int) {
        guard generation == self.generation else { return }
        if location.identity == nil {
            var identified = location
            identified.identity = result.rootIdentity
            remember(identified)
            saveConfiguration()
        }
        items = result.items
        state = result.unreadableBranches == 0
            ? .ready
            : .partial("有 \(result.unreadableBranches) 個檔案或資料夾暫時無法讀取。重新整理可重試。")
        recountUnlinkedAnnotations()
    }

    private func showOffline(_ description: String, with previous: [MediaItem], generation: Int) {
        guard generation == self.generation else { return }
        items = previous
        state = .offline(description)
        recountUnlinkedAnnotations()
    }

    private func report(_ description: String, generation: Int) {
        guard generation == self.generation else { return }
        message = description
    }

    private func libraryDirectory(_ id: UUID) -> URL {
        supportDirectory.appendingPathComponent(id.uuidString, isDirectory: true)
    }

    private func annotationURL(_ id: UUID) -> URL {
        libraryDirectory(id).appendingPathComponent("annotations.json")
    }
}

enum LibraryScanner {
    struct Result: Sendable {
        let items: [MediaItem]
        let rootIdentity: String
        let unreadableBranches: Int
    }

    private struct FileFacts: Sendable {
        let mode: mode_t
        let device: Int32
        let inode: UInt64
        let linkCount: UInt16
        let birthSeconds: Int
        let birthNanoseconds: Int
        let changedSeconds: Int
        let changedNanoseconds: Int
        let byteCount: Int64
        let flags: UInt32

        init?(_ url: URL) {
            var result = stat()
            guard url.withUnsafeFileSystemRepresentation({ path in
                path.map { Darwin.lstat($0, &result) } ?? -1
            }) == 0 else { return nil }
            mode = result.st_mode
            device = result.st_dev
            inode = result.st_ino
            linkCount = result.st_nlink
            birthSeconds = result.st_birthtimespec.tv_sec
            birthNanoseconds = result.st_birthtimespec.tv_nsec
            changedSeconds = result.st_mtimespec.tv_sec
            changedNanoseconds = result.st_mtimespec.tv_nsec
            byteCount = result.st_size
            flags = result.st_flags
        }

        var isDirectory: Bool { mode & S_IFMT == S_IFDIR }
        var isRegular: Bool { mode & S_IFMT == S_IFREG }
        var isSymbolicLink: Bool { mode & S_IFMT == S_IFLNK }
        var isDataless: Bool { flags & UInt32(SF_DATALESS) != 0 }
        var modifiedAt: Date {
            Date(timeIntervalSince1970: Double(changedSeconds) + Double(changedNanoseconds) / 1_000_000_000)
        }
        var version: String { "\(byteCount):\(changedSeconds):\(changedNanoseconds)" }
        var node: String { "\(inode):\(birthSeconds):\(birthNanoseconds)" }
    }

    private enum ScanError: LocalizedError {
        case unavailable
        case replacement

        var errorDescription: String? {
            switch self {
            case .unavailable: "媒體資料夾目前離線或無法讀取。請重新掛載、確認資料夾權限或重新選取。"
            case .replacement: "原資料夾位置現在指向其他資料夾。請重新接上原媒體庫或另行選取。"
            }
        }
    }

    private final class UnreadablePaths {
        var values = Set<String>()
    }

    private static let photoExtensions: Set<String> = [
        "arw", "avif", "bmp", "cr2", "cr3", "crw", "dng", "erf", "gif", "heic", "heics", "heif",
        "jfif", "jp2", "jpeg", "jpg", "jxl", "mrw", "nef", "nrw", "orf", "pef", "png", "psd", "raf",
        "raw", "rw2", "sr2", "srf", "tif", "tiff", "webp"
    ]
    private static let videoExtensions: Set<String> = [
        "3g2", "3gp", "asf", "avi", "dv", "f4v", "flv", "m2t", "m2ts", "m4v", "mkv", "mov",
        "mp4", "mpeg", "mpg", "mts", "ogv", "vob", "webm", "wmv"
    ]
    private static let packageExtensions: Set<String> = [
        "app", "aplibrary", "bundle", "framework", "imovielibrary", "iphotolibrary",
        "musiclibrary", "photoslibrary", "photolibrary", "systemextension", "xcodeproj", "xcworkspace"
    ]

    static func rootIdentity(at root: URL) -> String? {
        guard let facts = FileFacts(root), facts.isDirectory, !facts.isSymbolicLink else { return nil }
        let volume = volumeKey(at: root, facts: facts)
        return "\(volume):\(facts.node)"
    }

    static func checkedFileURL(for item: MediaItem, in root: URL) -> URL? {
        guard let rootFacts = FileFacts(root), rootFacts.isDirectory else { return nil }
        return checkedFileURL(for: item, in: root, rootFacts: rootFacts, rootVolume: volumeKey(at: root, facts: rootFacts))
    }

    private static func checkedFileURL(for item: MediaItem, in root: URL, rootFacts: FileFacts, rootVolume: String) -> URL? {
        let parts = item.relativePath.split(separator: "/", omittingEmptySubsequences: false)
        guard !parts.isEmpty,
              parts.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." && !$0.hasPrefix(".") }) else { return nil }
        var candidate = root
        for (index, part) in parts.enumerated() {
            candidate = candidate.appendingPathComponent(String(part), isDirectory: index < parts.count - 1)
            guard let facts = FileFacts(candidate), !facts.isSymbolicLink else { return nil }
            if index == parts.count - 1 {
                guard facts.isRegular, !facts.isDataless,
                      identity(for: facts, rootFacts: rootFacts, rootVolume: rootVolume) == item.fileIdentity,
                      facts.version == item.versionKey else { return nil }
            } else {
                guard facts.isDirectory else { return nil }
                let properties = try? candidate.resourceValues(forKeys: [.isPackageKey])
                if properties?.isPackage == true || isPackagePath(candidate) { return nil }
            }
        }
        return candidate
    }

    static func scan(
        root: URL,
        expectedIdentity: String? = nil,
        previous: [MediaItem] = [],
        progress: @Sendable ([MediaItem], Int) async -> Void = { _, _ in }
    ) async throws -> Result {
        let fm = FileManager.default
        guard let rootFacts = FileFacts(root), rootFacts.isDirectory, !isPackagePath(root),
              fm.isReadableFile(atPath: root.path) else {
            throw ScanError.unavailable
        }
        let rootVolume = volumeKey(at: root, facts: rootFacts)
        let rootIdentity = "\(rootVolume):\(rootFacts.node)"
        guard expectedIdentity == nil || expectedIdentity == rootIdentity else { throw ScanError.replacement }

        let unreadable = UnreadablePaths()
        let keys: Set<URLResourceKey> = [
            .isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey,
            .isUbiquitousItemKey, .ubiquitousItemDownloadingStatusKey
        ]
        guard let enumerator = fm.enumerator(
            at: root, includingPropertiesForKeys: Array(keys), options: [.skipsHiddenFiles, .skipsPackageDescendants],
            errorHandler: { url, _ in
                unreadable.values.insert(url.standardizedFileURL.path)
                return true
            }
        ) else { throw ScanError.unavailable }

        let rootPath = root.standardizedFileURL.path
        let rootPrefix = rootPath == "/" ? "/" : rootPath + "/"
        let previousByID = Dictionary(previous.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var found: [MediaItem] = []
        var firstNewItem = 0
        while let url = enumerator.nextObject() as? URL {
            try Task.checkCancellation()
            let entryPath = url.standardizedFileURL.path
            guard entryPath.hasPrefix(rootPrefix) else {
                enumerator.skipDescendants()
                continue
            }
            let values: URLResourceValues
            do {
                values = try url.resourceValues(forKeys: keys)
            } catch {
                unreadable.values.insert(entryPath)
                enumerator.skipDescendants()
                continue
            }
            if values.isSymbolicLink == true {
                enumerator.skipDescendants()
                continue
            }
            if values.isDirectory == true && isPackagePath(url) {
                enumerator.skipDescendants()
                continue
            }
            guard values.isRegularFile == true, let kind = detectKind(url) else { continue }
            guard let facts = FileFacts(url), facts.isRegular else {
                unreadable.values.insert(entryPath)
                continue
            }

            let relative = String(entryPath.dropFirst(rootPrefix.count))
            let fileIdentity = identity(for: facts, rootFacts: rootFacts, rootVolume: rootVolume)
            let hardLinkPath = facts.linkCount == 1 && facts.birthSeconds != 0 ? "" : relative
            let id = digest("\(rootIdentity)\n\(fileIdentity)\n\(facts.version)\n\(hardLinkPath)")
            let pendingDownload = facts.isDataless ||
                (values.isUbiquitousItem == true && values.ubiquitousItemDownloadingStatus == .notDownloaded)
            let item = MediaItem(
                id: id, relativePath: relative, filename: url.lastPathComponent, kind: kind,
                byteCount: facts.byteCount, modifiedAt: facts.modifiedAt,
                captureDate: previousByID[id]?.captureDate, available: !pendingDownload,
                versionKey: facts.version, fileIdentity: fileIdentity
            )
            found.append(item)
            if found.count == 128 || (found.count - firstNewItem) >= 2048 {
                await progress(Array(found[firstNewItem...]), found.count)
                firstNewItem = found.count
            }
        }

        guard !unreadable.values.contains(rootPath) else { throw ScanError.unavailable }
        if firstNewItem < found.count {
            await progress(Array(found[firstNewItem...]), found.count)
        }
        try Task.checkCancellation()
        try await loadCaptureDates(in: &found, root: root, rootFacts: rootFacts, rootVolume: rootVolume, previous: previousByID)
        try Task.checkCancellation()
        guard Self.rootIdentity(at: root) == rootIdentity else { throw ScanError.unavailable }

        if !unreadable.values.isEmpty {
            let present = Set(found.map(\.relativePath))
            for var previousItem in previous where !present.contains(previousItem.relativePath) {
                let absolute = rootPrefix + previousItem.relativePath
                if unreadable.values.contains(where: { absolute == $0 || absolute.hasPrefix($0 + "/") }) {
                    previousItem.available = false
                    found.append(previousItem)
                }
            }
        }

        return Result(items: found, rootIdentity: rootIdentity, unreadableBranches: unreadable.values.count)
    }

    private static func loadCaptureDates(
        in items: inout [MediaItem],
        root: URL,
        rootFacts: FileFacts,
        rootVolume: String,
        previous: [String: MediaItem]
    ) async throws {
        let indices = items.indices.filter { index in
            let item = items[index]
            return item.available && (previous[item.id]?.available != true || previous[item.id]?.relativePath != item.relativePath)
        }
        var queue = indices.makeIterator()

        await withTaskGroup(of: (Int, MediaCaptureDate?).self) { tasks in
            for _ in 0..<min(8, indices.count) {
                if let index = queue.next() {
                    let item = items[index]
                    tasks.addTask { (index, await captureDate(for: item, in: root, rootFacts: rootFacts, rootVolume: rootVolume)) }
                }
            }
            while let (index, date) = await tasks.next() {
                if Task.isCancelled {
                    tasks.cancelAll()
                    break
                }
                items[index].captureDate = date
                if let next = queue.next() {
                    let item = items[next]
                    tasks.addTask { (next, await captureDate(for: item, in: root, rootFacts: rootFacts, rootVolume: rootVolume)) }
                }
            }
        }
        try Task.checkCancellation()
    }

    private static func captureDate(for item: MediaItem, in root: URL, rootFacts: FileFacts, rootVolume: String) async -> MediaCaptureDate? {
        guard !Task.isCancelled, let url = checkedFileURL(for: item, in: root, rootFacts: rootFacts, rootVolume: rootVolume) else { return nil }
        switch item.kind {
        case .photo:
            let options = [kCGImageSourceShouldCache: false] as CFDictionary
            guard let image = CGImageSourceCreateWithURL(url as CFURL, options),
                  let properties = CGImageSourceCopyPropertiesAtIndex(image, 0, options) as? [CFString: Any],
                  let exif = properties[kCGImagePropertyExifDictionary] as? [CFString: Any],
                  let original = exif[kCGImagePropertyExifDateTimeOriginal] as? String else { return nil }
            return MediaCaptureDate.parse(original, offset: exif[kCGImagePropertyExifOffsetTimeOriginal] as? String, source: "EXIF DateTimeOriginal")
        case .video:
            let asset = AVURLAsset(url: url)
            guard let metadata = try? await asset.loadMetadata(for: .quickTimeMetadata) else { return nil }
            for item in AVMetadataItem.metadataItems(from: metadata, filteredByIdentifier: .quickTimeMetadataCreationDate) {
                if let rawValue = try? await item.load(.stringValue),
                   let capture = MediaCaptureDate.parse(rawValue, source: "QuickTime Creation Date") {
                    return capture
                }
            }
            return nil
        }
    }

    private static func detectKind(_ url: URL) -> MediaKind? {
        let suffix = url.pathExtension.lowercased()
        if photoExtensions.contains(suffix) { return .photo }
        if videoExtensions.contains(suffix) { return .video }
        let type = (try? url.resourceValues(forKeys: [.contentTypeKey]))?.contentType
        if type?.conforms(to: .image) == true { return .photo }
        if type?.conforms(to: .movie) == true || type?.conforms(to: .video) == true { return .video }
        return nil
    }

    private static func isPackagePath(_ url: URL) -> Bool {
        packageExtensions.contains(url.pathExtension.lowercased())
    }

    private static func volumeKey(at url: URL, facts: FileFacts) -> String {
        ((try? url.resourceValues(forKeys: [.volumeUUIDStringKey]))?.volumeUUIDString)
            ?? "device-\(facts.device)"
    }

    private static func identity(for facts: FileFacts, rootFacts: FileFacts, rootVolume: String) -> String {
        let volume = facts.device == rootFacts.device ? rootVolume : "device-\(facts.device)"
        return "\(volume):\(facts.node)"
    }

    private static func digest(_ value: String) -> String {
        SHA256.hash(data: Data(value.utf8))
            .compactMap { String(format: "%02x", $0) }
            .joined()
    }
}
