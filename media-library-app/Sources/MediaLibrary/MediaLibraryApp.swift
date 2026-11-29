import AppKit
import Darwin
import SwiftUI

@main
struct MediaLibraryApp: App {
    @StateObject private var library: LibraryStore

    init() {
        let arguments = CommandLine.arguments
        let testRoot = Self.pathArgument("--media-root", in: arguments)
        let support = Self.pathArgument("--support-directory", in: arguments)
        let homePath = getpwuid(getuid()).map { String(cString: $0.pointee.pw_dir) }
            ?? NSHomeDirectory()
        let defaultRoot = URL(fileURLWithPath: homePath, isDirectory: true)
            .appendingPathComponent("my-media-library", isDirectory: true)
        _library = StateObject(wrappedValue: LibraryStore(
            defaultRoot: testRoot ?? defaultRoot,
            supportDirectory: support
        ))
    }

    var body: some Scene {
        WindowGroup("本機媒體庫", id: "library") {
            LibraryView(library: library)
                .frame(minWidth: 860, minHeight: 560)
        }
        .defaultSize(width: 1280, height: 790)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button("選擇媒體資料夾…") { chooseMediaFolder(library: library) }
                    .keyboardShortcut("o")
                Button("重新掃描") { library.refresh() }
                    .keyboardShortcut("r")
                    .disabled(library.rootURL == nil)
            }
        }
    }

    private static func pathArgument(_ option: String, in arguments: [String]) -> URL? {
        guard let index = arguments.firstIndex(of: option), index + 1 < arguments.count else {
            return nil
        }
        return URL(fileURLWithPath: arguments[index + 1], isDirectory: true)
    }
}

@MainActor
func chooseMediaFolder(library: LibraryStore) {
    let panel = NSOpenPanel()
    panel.title = "選擇媒體資料夾"
    panel.prompt = "選擇"
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.allowsMultipleSelection = false
    panel.directoryURL = library.rootURL
    if let window = NSApp.keyWindow {
        panel.beginSheetModal(for: window) { response in
            if response == .OK, let url = panel.url { library.openFolder(url) }
        }
    } else {
        panel.begin { response in
            if response == .OK, let url = panel.url { library.openFolder(url) }
        }
    }
}
