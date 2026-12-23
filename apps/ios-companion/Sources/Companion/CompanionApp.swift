import SwiftUI
import UIKit
import WebKit
import HealthSyncCore

@MainActor final class CompanionDelegate: NSObject, UIApplicationDelegate {
    let model = CompanionModel()
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        model.installObservers()
        return true
    }
}

@main struct CompanionApp: App {
    @UIApplicationDelegateAdaptor(CompanionDelegate.self) private var delegate
    @Environment(\.scenePhase) private var scenePhase
    private var model: CompanionModel { delegate.model }
    var body: some Scene {
        WindowGroup {
            TrackerView(model: model)
                .task(id: scenePhase) {
                    guard scenePhase == .active else { return }
                    while !Task.isCancelled {
                        await model.automaticSync()
                        do { try await Task.sleep(for: .seconds(60)) } catch { break }
                    }
                }
        }
    }
}

private struct TrackerView: View {
    @ObservedObject var model: CompanionModel
    @State private var showConnections = false
    var body: some View {
        if model.signedIn, let url = model.cockpitURL {
            VStack(spacing: 0) {
                CockpitWebView(url: url, model: model, connections: { showConnections = true })
            }
            .sheet(isPresented: $showConnections) { CompanionView(model: model) }
            .onAppear { if !model.paired { showConnections = true } }
        } else {
            VStack(spacing: 20) {
                Text("Performance Tracker").font(.largeTitle.bold())
                Text(model.status).font(.footnote).multilineTextAlignment(.center)
                if model.busy { ProgressView() }
                Button("Sign in with Google") { Task { await model.signIn() } }
                    .buttonStyle(.borderedProminent).disabled(model.busy)
            }.padding()
        }
    }
}

private struct CockpitWebView: UIViewRepresentable {
    let url: URL
    let model: CompanionModel
    let connections: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(model: model, url: url, connections: connections) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "tracker")
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData))
        return view
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "tracker", contentWorld: .page)
        uiView.stopLoading()
    }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandlerWithReply {
        let model: CompanionModel
        let url: URL
        let connections: () -> Void
        init(model: CompanionModel, url: URL, connections: @escaping () -> Void) {
            self.model = model; self.url = url; self.connections = connections
        }
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let destination = navigationAction.request.url
            decisionHandler(destination?.scheme == url.scheme && destination?.host == url.host && destination?.port == url.port ? .allow : .cancel)
        }
        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
            let origin = message.frameInfo.securityOrigin
            guard message.frameInfo.isMainFrame, origin.protocol == url.scheme, origin.host == url.host,
                  origin.port == 0 || origin.port == (url.port ?? 443),
                  let action = message.body as? String else { replyHandler(nil, "Invalid request"); return }
            Task {
                switch action {
                case "token":
                    replyHandler(await model.dashboardToken(), nil)
                case "sources":
                    replyHandler(model.sourcePreferences(), nil)
                case "signin":
                    await model.signIn(); replyHandler(model.signedIn, nil)
                case "connections":
                    connections(); replyHandler(true, nil)
                case "hevy":
                    // Keep the private WebView on the configured hub origin.
                    let opened = await UIApplication.shared.open(URL(string: "https://hevy.com/profile")!)
                    replyHandler(opened, nil)
                case "signout":
                    if model.busy { replyHandler(nil, "Sync in progress; try again shortly") } else { await model.signOut(); replyHandler(true, nil) }
                default:
                    if action.hasPrefix("sources:") {
                        do { try model.saveSourcePreferences(String(action.dropFirst(8))); replyHandler(true, nil) }
                        catch { replyHandler(nil, "Unable to save preferences") }
                    } else { replyHandler(nil, "Unknown request") }
                }
            }
        }
    }
}

private struct CompanionView: View {
    @ObservedObject var model: CompanionModel
    @State private var confirmDisconnect = false
    @Environment(\.dismiss) private var dismiss
    var body: some View {
            NavigationStack {
                Form {
                    Section("Connection") {
                        Text(model.status).accessibilityIdentifier("sync-status")
                        if model.signedIn {
                            if !model.paired { Button("Enable Apple Health sync") { Task { await model.pair() } }.disabled(model.busy) }
                            Button("Sign out") { Task { await model.signOut() } }.disabled(model.busy)
                        } else { Button("Sign in with Google") { Task { await model.signIn() } } }
                    }

                    Section("Apple Health — read only") {
                        Text("Sleep, steps, active energy and resting heart rate. No workouts or HealthKit writes.")
                        Button("Request Health access") { Task { await model.requestHealthAccess() } }.disabled(model.busy)
                        ForEach(HealthMetric.allCases, id: \.rawValue) { metric in
                            if let text = model.coverage[metric.rawValue] {
                                VStack(alignment: .leading) { Text(metric.rawValue.replacingOccurrences(of: "_", with: " ")).font(.headline); Text(text).font(.footnote); if let history = model.historyCoverage[metric.rawValue] { Text(history).font(.caption).foregroundStyle(.secondary) } }
                            }
                        }
                    }
                    if model.paired {
                        Section("Automatic updates") {

                            Text(model.backgroundRegistered ? "Background updates registered" : "Background updates pending").font(.footnote)
                            if let date = model.lastAcknowledgment { Text("Last server acknowledgment: \(date.formatted())").font(.footnote) }
                            Text("Updates run when the app opens and when iOS delivers Health changes. Locked reads or network failures retry when available.").font(.footnote)
                        }
                    }
                    if model.signedIn {
                        Section("Remove imported Apple Health data") {
                            Button("Disconnect and remove hub copy", role: .destructive) { confirmDisconnect = true }.disabled(model.busy)
                            Text("Removing read permission in iOS Settings may not be detectable. Use disconnect to revoke uploads and remove the hub copy. Apple Health/Huawei originals remain.").font(.footnote)
                        }
                    }
                }
                .navigationTitle("Phone connections")
                .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
                .confirmationDialog("Revoke this phone and delete imported Apple Health records from the hub?", isPresented: $confirmDisconnect, titleVisibility: .visible) {
                    Button("Disconnect and remove hub copy", role: .destructive) { Task { await model.disconnect() } }
                }

            }
    }
}
