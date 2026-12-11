import SwiftUI
import HealthSyncCore

@main struct CompanionApp: App {
    @StateObject private var model = CompanionModel()
    @State private var confirmDisconnect = false
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                Form {
                    Section("Connection") {
                        Text(model.status).accessibilityIdentifier("sync-status")
                        if model.signedIn {
                            if !model.paired { Button("Pair this phone") { Task { await model.pair() } } }
                            Button("Sign out") { Task { await model.signOut() } }
                        } else { Button("Sign in with Google") { Task { await model.signIn() } } }
                    }
                    if let url = model.cockpitURL { Section("Your dashboard") { Link("Open Performance Tracker cockpit", destination: url) } }
                    Section("Apple Health — read only") {
                        Text("Sleep, steps, active energy and resting heart rate. No workouts or HealthKit writes.")
                        Button("Request Health access") { Task { await model.requestHealthAccess() } }
                        Button("Check readable data on this phone") { Task { await model.inspectCoverage() } }
                        ForEach(HealthMetric.allCases, id: \.rawValue) { metric in
                            if let text = model.coverage[metric.rawValue] {
                                VStack(alignment: .leading) { Text(metric.rawValue.replacingOccurrences(of: "_", with: " ")).font(.headline); Text(text).font(.footnote) }
                            }
                        }
                    }
                    if model.paired {
                        Section("Upload to your private hub") {
                            Button("Sync now") { Task { await model.syncNow() } }
                            if let date = model.lastAcknowledgment { Text("Last server acknowledgment: \(date.formatted())").font(.footnote) }
                            Text("The initial window is 90 days. Later history accumulates. An empty read does not prove no activity or denied access. Foreground sync is required in this first build.").font(.footnote)
                        }
                    }
                    if model.signedIn {
                        Section("Remove imported Apple Health data") {
                            Button("Disconnect and remove hub copy", role: .destructive) { confirmDisconnect = true }
                            Text("Removing read permission in iOS Settings may not be detectable. Use disconnect to revoke uploads and remove the hub copy. Apple Health/Huawei originals remain.").font(.footnote)
                        }
                    }
                }
                .disabled(model.busy)
                .navigationTitle("Performance companion")
                .confirmationDialog("Revoke this phone and delete imported Apple Health records from the hub?", isPresented: $confirmDisconnect, titleVisibility: .visible) {
                    Button("Disconnect and remove hub copy", role: .destructive) { Task { await model.disconnect() } }
                }
                .overlay { if model.busy { VStack(spacing: 12) { ProgressView(); Text(model.status).font(.footnote).multilineTextAlignment(.center) }.padding().frame(maxWidth: 300).background(.regularMaterial).clipShape(RoundedRectangle(cornerRadius: 12)) } }
            }
        }
    }
}
