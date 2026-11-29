// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "MediaLibrary",
    platforms: [.macOS(.v14)],
    products: [.executable(name: "MediaLibrary", targets: ["MediaLibrary"])],
    targets: [.executableTarget(name: "MediaLibrary")]
)
