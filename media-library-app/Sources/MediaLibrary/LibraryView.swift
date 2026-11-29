import AppKit
import SwiftUI

enum LibrarySection: String, CaseIterable, Identifiable, Sendable {
    case all = "所有媒體"
    case photos = "照片"
    case videos = "影片"
    case favorites = "已收藏"

    var id: Self { self }

    var symbol: String {
        switch self {
        case .all: "photo.on.rectangle.angled"
        case .photos: "photo"
        case .videos: "film"
        case .favorites: "heart"
        }
    }
}

enum MediaSort: String, CaseIterable, Identifiable, Sendable {
    case newest = "拍攝日期（新到舊）"
    case oldest = "拍攝日期（舊到新）"
    case filename = "檔名"

    var id: Self { self }
}

private struct GalleryFilters: Equatable, Sendable {
    var section = LibrarySection.all
    var kind: MediaKind?
    var search = ""
    var tag: String?
    var favoritesOnly = false
    var onlyUndated = false
    var firstDay: String?
    var lastDay: String?
    var sort = MediaSort.newest

    var hasFilters: Bool {
        kind != nil || !search.isEmpty || tag != nil || favoritesOnly || onlyUndated
            || firstDay != nil || lastDay != nil
    }
}

private struct GalleryRequest: Equatable, Sendable {
    var filters: GalleryFilters
    var revision: Int
}

private struct GalleryResults: Sendable {
    var items: [MediaItem] = []
    var positions: [String: Int] = [:]
    var countBySection: [LibrarySection: Int] = [:]
    var tags: [String] = []

    static func make(items: [MediaItem], annotations: [String: MediaAnnotation], filters: GalleryFilters) -> Self {
        let query = filters.search.split(whereSeparator: \.isWhitespace).map(String.init)
        var results = Self()
        results.countBySection[.all] = items.count
        var availableTags = Set<String>()

        for item in items {
            if Task.isCancelled { return Self() }
            let annotation = annotations[item.id]
            let favorite = annotation?.favorite ?? false
            let tags = annotation?.tags ?? []
            results.countBySection[item.kind == .photo ? .photos : .videos, default: 0] += 1
            if favorite { results.countBySection[.favorites, default: 0] += 1 }
            availableTags.formUnion(tags)

            if filters.section == .photos && item.kind != .photo { continue }
            if filters.section == .videos && item.kind != .video { continue }
            if (filters.section == .favorites || filters.favoritesOnly) && !favorite { continue }
            if let kind = filters.kind, kind != item.kind { continue }
            if let tag = filters.tag, !tags.contains(where: { matchesExactly($0, tag) }) { continue }
            guard query.allSatisfy({ term in
                item.filename.localizedStandardContains(term)
                    || tags.contains(where: { $0.localizedStandardContains(term) })
            }) else { continue }

            let day = item.captureDate?.localDate
            if filters.onlyUndated && day != nil { continue }
            if let firstDay = filters.firstDay, !filters.onlyUndated, day.map({ $0 >= firstDay }) != true { continue }
            if let lastDay = filters.lastDay, !filters.onlyUndated, day.map({ $0 <= lastDay }) != true { continue }
            results.items.append(item)
        }

        let namesOrdered = { (first: MediaItem, second: MediaItem) in
            let comparison = first.filename.localizedStandardCompare(second.filename)
            if comparison == .orderedSame { return first.relativePath < second.relativePath }
            return comparison == .orderedAscending
        }
        results.items.sort { first, second in
            if filters.sort == .filename { return namesOrdered(first, second) }
            switch (first.captureDate?.localDate, second.captureDate?.localDate) {
            case let (firstDay?, secondDay?) where firstDay != secondDay:
                return filters.sort == .newest ? firstDay > secondDay : firstDay < secondDay
            case (_?, nil): return true
            case (nil, _?): return false
            default: return namesOrdered(first, second)
            }
        }
        results.positions = Dictionary(uniqueKeysWithValues: results.items.enumerated().map { ($0.element.id, $0.offset) })
        results.tags = availableTags.sorted { $0.localizedStandardCompare($1) == .orderedAscending }
        return results
    }

    private static func matchesExactly(_ first: String, _ second: String) -> Bool {
        first.compare(second, options: [.caseInsensitive, .widthInsensitive]) == .orderedSame
    }
}

struct LibraryView: View {
    private final class GridVisibility {
        var items: Set<String> = []
    }

    @ObservedObject var library: LibraryStore
    @State private var filters = GalleryFilters()
    @State private var results = GalleryResults()
    @State private var revision = 0
    @State private var selection: String?
    @State private var navigationSelection: LibrarySection? = .all
    @State private var inspectorShown = true
    @State private var filtersShown = false
    @State private var listMode = false
    @State private var gridVisibility = GridVisibility()
    @State private var firstDay = Calendar.current.startOfDay(for: .now)
    @State private var lastDay = Calendar.current.startOfDay(for: .now)
    @FocusState private var gridFocused: Bool

    var body: some View {
        NavigationSplitView {
            sidebar
                .navigationSplitViewColumnWidth(min: 190, ideal: 216, max: 275)
        } detail: {
            HSplitView {
                gallery
                    .frame(minWidth: 350, maxWidth: .infinity, maxHeight: .infinity)
                if inspectorShown {
                    inspector
                        .frame(minWidth: 280, idealWidth: 385, maxWidth: 500, maxHeight: .infinity)
                        .layoutPriority(-1)
                }
            }
            .navigationTitle("本機媒體庫")
            .toolbar { toolbar }
            .searchable(text: $filters.search, prompt: "搜尋檔名或標籤")
        }
        .onReceive(library.$items) { _ in revision += 1 }
        .onReceive(library.$annotations) { _ in revision += 1 }
        .onChange(of: navigationSelection) { _, section in
            if let section {
                filters.section = section
                filters.kind = nil
            }
        }
        .onChange(of: library.rootURL) { _, _ in
            selection = nil
            revision += 1
        }
        .task(id: GalleryRequest(filters: filters, revision: revision)) {
            let items = library.items
            let annotations = library.annotations
            let activeFilters = filters
            let work = Task.detached(priority: .userInitiated) {
                GalleryResults.make(items: items, annotations: annotations, filters: activeFilters)
            }
            let snapshot = await withTaskCancellationHandler {
                await work.value
            } onCancel: {
                work.cancel()
            }
            guard !Task.isCancelled else { return }
            results = snapshot
            if let selection, snapshot.positions[selection] == nil { self.selection = nil }
        }
    }

    private var sidebar: some View {
        List(selection: $navigationSelection) {
            Section {
                ForEach(LibrarySection.allCases) { section in
                    Label {
                        HStack(spacing: 7) {
                            Text(section.rawValue)
                            Spacer(minLength: 0)
                            Text(results.countBySection[section, default: 0].formatted())
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(.secondary)
                                .accessibilityHidden(true)
                        }
                    } icon: {
                        Image(systemName: section.symbol)
                    }
                    .tag(section)
                }
            } header: {
                Text("媒體庫")
            }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(alignment: .leading, spacing: 8) {
                Divider()
                Button { chooseMediaFolder(library: library) } label: {
                    Label {
                        Text(library.rootURL?.lastPathComponent ?? "選擇媒體資料夾")
                            .lineLimit(1)
                            .truncationMode(.middle)
                    } icon: {
                        Image(systemName: "folder")
                    }
                }
                .help(library.rootURL?.path ?? "選擇媒體資料夾")
                .buttonStyle(.borderless)
                .padding(.horizontal, 15)
                .padding(.bottom, 6)
            }
            .padding(.bottom, 6)
        }
    }

    @ToolbarContentBuilder
    private var toolbar: some ToolbarContent {
        ToolbarItemGroup {
            Button { library.refresh() } label: {
                Label("重新掃描", systemImage: "arrow.clockwise")
            }
            .disabled(library.rootURL == nil)
            .help("重新掃描媒體資料夾")

            Button { filtersShown.toggle() } label: {
                Label("篩選", systemImage: filters.hasFilters ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle")
            }
            .help("篩選媒體")
            .popover(isPresented: $filtersShown) { filterPanel }

            Button { inspectorShown.toggle() } label: {
                Label(inspectorShown ? "隱藏詳細資料" : "顯示詳細資料", systemImage: "sidebar.right")
            }
            .help(inspectorShown ? "隱藏詳細資料" : "顯示詳細資料")
        }
    }

    private var gallery: some View {
        VStack(spacing: 0) {
            galleryHeader
            if let message = library.message {
                Label(message, systemImage: "exclamationmark.circle")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 19)
                    .padding(.vertical, 7)
            }
            if library.unlinkedAnnotationCount > 0 {
                Label("\(library.unlinkedAnnotationCount.formatted()) 筆標籤或收藏等待重新連結", systemImage: "link.badge.plus")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .font(.callout)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 20)
                    .padding(.bottom, 8)
            }
            statusBanner
            Divider()
            if results.items.isEmpty {
                emptyGallery
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if listMode {
                galleryList
            } else {
                galleryGrid
            }
        }
        .background(Color(nsColor: .windowBackgroundColor))
    }

    private var galleryHeader: some View {
        HStack(alignment: .bottom, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text(filters.section.rawValue)
                    .font(.system(size: 27, weight: .semibold))
                    .accessibilityAddTraits(.isHeader)
                Text("\(results.items.count.formatted()) 個項目")
                    .font(.callout)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            Menu {
                Picker("排序", selection: $filters.sort) {
                    ForEach(MediaSort.allCases) { sort in Text(sort.rawValue).tag(sort) }
                }
            } label: {
                Label("排序", systemImage: "arrow.up.arrow.down")
                    .labelStyle(.iconOnly)
            }
            .fixedSize()
            .help("排序")

            Picker("顯示方式", selection: $listMode) {
                Image(systemName: "square.grid.2x2").accessibilityLabel("縮圖格").tag(false)
                Image(systemName: "list.bullet").accessibilityLabel("列表").tag(true)
            }
            .labelsHidden()
            .pickerStyle(.segmented)
            .fixedSize()
            .help("切換縮圖格或列表")
        }
        .padding(.horizontal, 20)
        .padding(.top, 17)
        .padding(.bottom, 13)
    }

    @ViewBuilder
    private var statusBanner: some View {
        switch library.state {
        case .scanning(let count):
            HStack(spacing: 8) {
                ProgressView().controlSize(.small)
                Text("正在掃描，已找到 \(count.formatted()) 個項目")
            }
            .font(.callout)
            .foregroundStyle(.secondary)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 20)
            .padding(.bottom, 10)
        case .offline(let reason), .partial(let reason):
            HStack(spacing: 8) {
                Image(systemName: "externaldrive.badge.exclamationmark")
                Text(reason)
                Spacer()
                Button("重試") { library.refresh() }
                Button("選擇資料夾…") { chooseMediaFolder(library: library) }
            }
            .font(.callout)
            .padding(.horizontal, 20)
            .padding(.vertical, 9)
            .background(.orange.opacity(0.11))
        case .noFolder, .ready:
            EmptyView()
        }
    }

    @ViewBuilder
    private var emptyGallery: some View {
        if library.rootURL == nil {
            ContentUnavailableView {
                Label("選擇媒體資料夾", systemImage: "folder")
            } description: {
                Text("開啟存有照片與影片的本機資料夾。")
            } actions: {
                Button("選擇資料夾…") { chooseMediaFolder(library: library) }
                    .buttonStyle(.borderedProminent)
            }
        } else if case .scanning = library.state {
            ContentUnavailableView("正在索引媒體", systemImage: "photo.on.rectangle.angled")
        } else if case .offline = library.state {
            ContentUnavailableView("媒體資料夾目前無法使用", systemImage: "externaldrive.badge.exclamationmark")
        } else if filters.hasFilters {
            ContentUnavailableView {
                Label("找不到相符的媒體", systemImage: "magnifyingglass")
            } actions: {
                Button("清除篩選") { clearFilters() }
            }
        } else if filters.section == .favorites {
            ContentUnavailableView("尚無收藏", systemImage: "heart")
        } else {
            ContentUnavailableView("沒有\(filters.section == .all ? "照片或影片" : filters.section.rawValue)", systemImage: filters.section.symbol)
        }
    }

    private var galleryGrid: some View {
        GeometryReader { geometry in
            let columns = max(1, Int((geometry.size.width - 24) / 158))
            ScrollViewReader { scroll in
                ScrollView {
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12), count: columns), spacing: 13) {
                        ForEach(results.items) { item in
                            Button {
                                selection = item.id
                                gridFocused = true
                            } label: {
                                MediaTile(item: item, online: library.canRead(item),
                                          favorite: library.annotation(for: item).favorite, selected: selection == item.id) {
                                    library.access(for: item)
                                }
                            }
                            .buttonStyle(.plain)
                            .id(item.id)
                            .help(item.relativePath)
                            .onGeometryChange(for: Bool.self) { geometry in
                                let space = NamedCoordinateSpace.scrollView(axis: .vertical)
                                guard let viewport = geometry.bounds(of: space) else { return false }
                                let tile = geometry.frame(in: space)
                                return tile.maxY > 0 && tile.minY < viewport.height
                            } action: { isVisible in
                                if isVisible {
                                    gridVisibility.items.insert(item.id)
                                } else {
                                    gridVisibility.items.remove(item.id)
                                }
                            }
                            .onDisappear { gridVisibility.items.remove(item.id) }
                        }
                    }
                    .padding(17)
                }
                .focusable()
                .focused($gridFocused)
                .onMoveCommand { direction in
                    let offset: Int
                    switch direction {
                    case .left: offset = -1
                    case .right: offset = 1
                    case .up: offset = -columns
                    case .down: offset = columns
                    @unknown default: return
                    }
                    guard !results.items.isEmpty else { return }
                    let current = selection.flatMap { results.positions[$0] }
                    let next = current.map { min(max(0, $0 + offset), results.items.count - 1) } ?? 0
                    let id = results.items[next].id
                    guard id != selection else { return }
                    selection = id
                    if !gridVisibility.items.contains(id) {
                        scroll.scrollTo(id)
                    }
                }
            }
        }
    }

    private var galleryList: some View {
        List(selection: $selection) {
            ForEach(results.items) { item in
                HStack(spacing: 12) {
                    MediaThumbnail(item: item, online: library.canRead(item), pixelSize: 96) {
                        library.access(for: item)
                    }
                        .frame(width: 56, height: 42)
                        .clipShape(.rect(cornerRadius: 5))
                    VStack(alignment: .leading, spacing: 3) {
                        Text(item.filename).lineLimit(1).truncationMode(.middle)
                        Text(item.captureDate?.localDate ?? "拍攝日期不明")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                    if library.annotation(for: item).favorite {
                        Image(systemName: "heart.fill")
                            .foregroundStyle(.pink)
                    }
                }
                .tag(item.id)
                .help(item.relativePath)
            }
        }
        .listStyle(.inset)
    }

    @ViewBuilder
    private var inspector: some View {
        if let selection, let position = results.positions[selection] {
            MediaInspector(item: results.items[position], library: library)
                .id(selection)
        } else {
            ContentUnavailableView("選擇照片或影片", systemImage: "info.circle", description: Text("預覽媒體、查看檔案資料或管理標籤。"))
        }
    }

    private var filterPanel: some View {
        VStack(alignment: .leading, spacing: 11) {
            Text("篩選媒體").font(.headline)
            Picker("類型", selection: $filters.kind) {
                Text("全部").tag(MediaKind?.none)
                Text("照片").tag(MediaKind?.some(.photo))
                Text("影片").tag(MediaKind?.some(.video))
            }
            .disabled(filters.section == .photos || filters.section == .videos)

            Picker("標籤", selection: $filters.tag) {
                Text("全部").tag(String?.none)
                ForEach(results.tags, id: \.self) { tag in Text(tag).tag(String?.some(tag)) }
            }
            Toggle("只顯示收藏", isOn: $filters.favoritesOnly)
                .disabled(filters.section == .favorites)
            Toggle("拍攝日期不明", isOn: $filters.onlyUndated)
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Toggle("起日", isOn: dateEnabled($filters.firstDay, date: $firstDay))
                    DatePicker("起日", selection: $firstDay, displayedComponents: .date)
                        .labelsHidden()
                        .disabled(filters.firstDay == nil)
                        .onChange(of: firstDay) { _, value in
                            if filters.firstDay != nil { filters.firstDay = isoDay(value) }
                        }
                }
                HStack {
                    Toggle("迄日", isOn: dateEnabled($filters.lastDay, date: $lastDay))
                    DatePicker("迄日", selection: $lastDay, displayedComponents: .date)
                        .labelsHidden()
                        .disabled(filters.lastDay == nil)
                        .onChange(of: lastDay) { _, value in
                            if filters.lastDay != nil { filters.lastDay = isoDay(value) }
                        }
                }
            }
            .disabled(filters.onlyUndated)

            Divider()
            Button("清除篩選") { clearFilters() }
                .disabled(!filters.hasFilters)
        }
        .toggleStyle(.checkbox)
        .padding(16)
        .frame(width: 275)
    }

    private func clearFilters() {
        filters = GalleryFilters(section: filters.section, sort: filters.sort)
    }

    private func dateEnabled(_ value: Binding<String?>, date: Binding<Date>) -> Binding<Bool> {
        Binding(get: { value.wrappedValue != nil }, set: { value.wrappedValue = $0 ? isoDay(date.wrappedValue) : nil })
    }

    private func isoDay(_ date: Date) -> String {
        let parts = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    }
}

private struct MediaTile: View {
    let item: MediaItem
    let online: Bool
    let favorite: Bool
    let selected: Bool
    let access: @MainActor () -> MediaFileAccess?

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            MediaThumbnail(item: item, online: online, pixelSize: 400, access: access)
                .frame(height: 114)
                .clipShape(.rect(cornerRadius: 7))
                .overlay(alignment: .bottomLeading) {
                    if item.kind == .video {
                        Image(systemName: "play.fill")
                            .font(.caption2.weight(.bold))
                            .foregroundStyle(.white)
                            .padding(6)
                            .background(.black.opacity(0.63), in: .capsule)
                            .padding(6)
                            .accessibilityHidden(true)
                    }
                }
            HStack(spacing: 4) {
                Text(item.filename)
                    .font(.callout.weight(.medium))
                    .lineLimit(1)
                    .truncationMode(.middle)
                Spacer(minLength: 0)
                if favorite {
                    Image(systemName: "heart.fill")
                        .font(.caption)
                        .foregroundStyle(.pink)
                        .accessibilityLabel("已收藏")
                }
            }
            Text(item.captureDate?.localDate ?? "拍攝日期不明")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .padding(6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(selected ? Color.accentColor.opacity(0.15) : .clear, in: .rect(cornerRadius: 10))
        .overlay {
            RoundedRectangle(cornerRadius: 10)
                .strokeBorder(selected ? Color.accentColor.opacity(0.65) : .clear)
                .allowsHitTesting(false)
        }
        .contentShape(.rect)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}
