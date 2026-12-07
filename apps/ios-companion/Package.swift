// swift-tools-version: 5.10
import PackageDescription
let package = Package(name: "HealthSyncCore", platforms: [.macOS(.v13), .iOS(.v17)], products: [.library(name: "HealthSyncCore", targets: ["HealthSyncCore"])], targets: [.target(name: "HealthSyncCore", path: "Sources/SyncCore"), .testTarget(name: "HealthSyncCoreTests", dependencies: ["HealthSyncCore"], path: "Tests/SyncCoreTests")])
