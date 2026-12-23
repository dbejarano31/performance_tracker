import Foundation
import SwiftUI
import UIKit
import HealthKit
import Supabase
import HealthSyncCore

@MainActor final class CompanionModel: ObservableObject {
    @Published var status = "Sign in to begin."
    @Published var signedIn = false
    @Published var paired = false
    @Published var busy = false
    @Published var coverage: [String: String] = [:]
    @Published var historyCoverage: [String: String] = [:]
    private var lastHistoryCheck: [HealthMetric: Date] = [:]
    @Published var lastAcknowledgment: Date?
    private let protected = ProtectedStore()
    private let reader = HealthReader()
    private var observers: [HKObserverQuery] = []
    private var lastAutomaticAttempt: Date?
    private var needsRestore = true
    @Published private(set) var backgroundRegistered = false
    private var client: SupabaseClient?
    var cockpitURL: URL? { baseURL }
    private var baseURL: URL?
    private var publicKey: String?
    private var owner: UUID?
    private var state: PairedState?
    private let stateKey = "health-sync-state"
    struct Pairing: Codable {
        let connection_id: UUID; let device_id: UUID; let generation: Int
        let backfill_start_at: String; let device_token: String
    }
    struct PairedState: Codable { let owner: UUID; let pairing: Pairing; var journal: SyncJournal }
    struct Envelope<T: Decodable>: Decodable { let schema_version: String; let data: T }
    enum Failure: Error { case configuration, authentication, server(Int), expiredIdentity, invalidResponse }
    init() {
        guard let raw = Bundle.main.object(forInfoDictionaryKey: "SupabaseURL") as? String,
              let url = URL(string: raw), url.scheme == "https", url.host != nil, url.user == nil, url.password == nil, url.query == nil, url.fragment == nil,
              let key = Bundle.main.object(forInfoDictionaryKey: "SupabaseAnonKey") as? String, !key.isEmpty, !key.contains("$(") else {
            status = "Set the public backend URL and anon key in Local.xcconfig. A trusted HTTPS endpoint reachable from this phone is required."; return
        }
        baseURL = url; publicKey = key
        client = SupabaseClient(supabaseURL: url, supabaseKey: key, options: .init(auth: .init(storage: protected, flowType: .pkce)))
        busy = true
        Task { if UIApplication.shared.isProtectedDataAvailable { await restore(); needsRestore = false }; busy = false; await automaticSync() }
    }
    private func restore() async {
        do {
            guard let client else { throw Failure.configuration }
            let session = try await client.auth.session
            try await establishOwner(session.user.id)
        } catch { status = "Sign in to begin. Existing queued data stays protected until the same owner signs in." }
    }
    private func establishOwner(_ id: UUID) async throws {
        guard let client else { throw Failure.configuration }
        // Activation verifies the current confirmed, invited identity server-side.
        try await client.rpc("activate_profile").execute()
        state = nil
        let saved = try protected.retrieve(key: stateKey)
        if let saved {
            let decoded = try JSONDecoder().decode(PairedState.self, from: saved)
            if decoded.owner == id { state = decoded }
            else { try protected.remove(key: stateKey); state = nil }
        }
        owner = id; signedIn = true; paired = state != nil
        status = paired ? "Ready for automatic sync. Coverage is not yet verified." : "Signed in. Pair this phone explicitly before uploading."
    }
    func dashboardToken() async -> String? {
        guard signedIn, let client, let owner,
              let session = try? await client.auth.session, session.user.id == owner else { return nil }
        return session.accessToken
    }
    func sourcePreferences() -> String {
        guard let owner, let data = try? protected.retrieve(key: "sources-" + owner.uuidString),
              let value = String(data: data, encoding: .utf8) else { return "{}" }
        return value
    }
    func saveSourcePreferences(_ value: String) throws {
        guard let owner, signedIn, value.utf8.count <= 4096,
              let settings = try JSONSerialization.jsonObject(with: Data(value.utf8)) as? [String: String],
              settings.keys.allSatisfy({ key in HealthMetric.allCases.contains { $0.rawValue == key } }) else { throw Failure.invalidResponse }
        try protected.store(key: "sources-" + owner.uuidString, value: Data(value.utf8))
    }
    func installObservers() {
        guard observers.isEmpty, HKHealthStore.isHealthDataAvailable() else { return }
        observers = HealthMetric.allCases.map { metric in
            let query = HKObserverQuery(sampleType: reader.type(metric), predicate: nil) { [weak self] _, completion, error in
                Task { @MainActor in
                    defer { completion() }
                    guard error == nil, let self else { return }
                    // A concurrent pass owns the journal. Allow a short wait for it,
                    // then leave the durable anchor for the next available pass.
                    let deadline = Date().addingTimeInterval(5)
                    while self.busy && Date() < deadline {
                        try? await Task.sleep(for: .milliseconds(200))
                    }
                    await self.automaticSync(metric: metric)
                }
            }
            reader.store.execute(query)
            return query
        }
    }
    private func registerBackgroundDelivery() async {
        guard !backgroundRegistered, paired else { return }
        var registered = true
        for metric in HealthMetric.allCases {
            do { try await reader.store.enableBackgroundDelivery(for: reader.type(metric), frequency: .hourly) }
            catch { registered = false }
        }
        backgroundRegistered = registered
        if !registered { status = "Automatic foreground sync is available. iOS background registration could not be completed." }
    }
    private func disableBackgroundDelivery() async {
        backgroundRegistered = false
        for metric in HealthMetric.allCases {
            try? await reader.store.disableBackgroundDelivery(for: reader.type(metric))
        }
    }
    func automaticSync(metric: HealthMetric? = nil) async {
        guard !busy, UIApplication.shared.isProtectedDataAvailable else { return }
        if needsRestore {
            busy = true
            await restore()
            needsRestore = false
            busy = false
        }
        guard paired, signedIn, !busy else { return }
        if metric == nil {
            if let lastAutomaticAttempt, Date().timeIntervalSince(lastAutomaticAttempt) < 60 { return }
            lastAutomaticAttempt = Date()
        }
        let foreground = UIApplication.shared.applicationState == .active
        await syncNow(metrics: metric.map { [$0] } ?? HealthMetric.allCases, budget: foreground ? 120 : 20)
    }
    func signIn() async { await operation {
        guard let client = self.client else { throw Failure.configuration }
        let session = try await client.auth.signInWithOAuth(provider: .google, redirectTo: URL(string: "performance-tracker://auth/callback")!)
        try await self.establishOwner(session.user.id)
    }; await automaticSync() }
    func requestHealthAccess() async { await operation {
        try await self.reader.requestReadAccess()
        self.status = "Read access requested. Apple does not reveal denied reads. If you changed readable types, sign out and explicitly re-pair to rescan retained history."
    }; await automaticSync() }
    func pair() async { await operation {
        try await self.reader.requestReadAccess()
        guard let owner = self.owner, self.state == nil else { throw Failure.authentication }
        let device = UUID()
        let result: Envelope<Pairing> = try await self.send("pair", body: try JSONSerialization.data(withJSONObject: ["device_id": device.uuidString]))
        guard result.schema_version == "apple-health.v1", result.data.device_id == device else { throw Failure.invalidResponse }
        let journal = SyncJournal(owner: owner, device: device, generation: result.data.generation)
        let state = PairedState(owner: owner, pairing: result.data, journal: journal)
        try self.save(state); self.paired = true; self.status = "Phone paired. Automatic sync imports the fixed 90-day window and retains later history."
    }; await automaticSync() }
    func syncNow(metrics: [HealthMetric] = HealthMetric.allCases, budget: TimeInterval = 120) async { await operation {
        await self.registerBackgroundDelivery()
        guard var current = self.state, let owner = self.owner, current.owner == owner else { throw Failure.authentication }
        let cutoff = try self.cutoff(current.pairing.backfill_start_at)
        var acknowledged = false; var unreadable = false
        var completedMetrics = Set<HealthMetric>()
        let deadline = Date().addingTimeInterval(budget)
        for metric in metrics {
            // Bounded work. The next automatic pass resumes the durable journal.
            for _ in 0..<200 {
                if Date() >= deadline { break }
                var more = true
                if current.journal.stream(metric).pending == nil {
                    let page: HealthPage
                    do { page = try await self.reader.read(metric, anchor: current.journal.stream(metric).anchor, cutoff: cutoff) }
                    catch {
                        unreadable = true
                        self.coverage[metric.rawValue] = "Read unavailable; this stream has not advanced. Unlock/retry or review access."
                        break
                    }
                    _ = try current.journal.enqueue(owner: owner, metric: metric, changes: page.changes, nextAnchor: page.anchor)
                    more = page.mayHaveMore
                    try self.save(current) // Durable outbox before networking.
                }
                guard let pending = current.journal.stream(metric).pending else { throw Failure.invalidResponse }
                let result: Envelope<HealthAcknowledgment> = try await self.send("batch", body: JSONEncoder().encode(pending), deviceToken: current.pairing.device_token)
                guard result.schema_version == "apple-health.v1" else { throw Failure.invalidResponse }
                try current.journal.acknowledge(owner: owner, metric: metric, acknowledgment: result.data)
                try self.save(current); self.lastAcknowledgment = Date(); acknowledged = true
                self.status = "Syncing \(metric.rawValue.replacingOccurrences(of: "_", with: " "))… acknowledged page \(current.journal.stream(metric).sequence)."
                if !more {
                    if try current.journal.finishHistoryRecovery(owner: owner, metric: metric) { try self.save(current) }
                    else { completedMetrics.insert(metric) }
                    break
                }
            }
        }
        if UIApplication.shared.applicationState == .active {
            for metric in metrics {
                do {
                    let latest = try await self.reader.latestReadableDate(metric)
                    self.coverage[metric.rawValue] = latest.map { "Latest readable on this phone: " + $0.formatted() } ?? "No readable records observed; access or upstream data may be unavailable."
                } catch {
                    self.coverage[metric.rawValue] = "HealthKit read unavailable."
                }
            }
        }
        if UIApplication.shared.applicationState == .active {
            for metric in completedMetrics where metric == .steps || metric == .active_energy {
                if let last = self.lastHistoryCheck[metric], Date().timeIntervalSince(last) < 3600 { continue }
                do {
                    let starts = try await self.reader.historyStarts(metric, cutoff: cutoff)
                    guard let client = self.client, try await client.auth.session.user.id == owner else { continue }
                    struct ExistingSample: Decodable { let id: UUID }
                    var missing = false
                    var lines: [String] = []
                    for start in starts {
                        let found: [ExistingSample] = try await client.from("apple_health_samples").select("id")
                            .eq("connection_id", value: current.pairing.connection_id.uuidString)
                            .eq("metric", value: metric.rawValue)
                            .eq("source_id", value: start.sampleID.uuidString).limit(1).execute().value
                        if found.isEmpty { missing = true }
                        lines.append(start.sourceName + " · earliest readable: " + start.date.formatted(date: .abbreviated, time: .omitted))
                    }
                    if missing, try current.journal.recoverHistory(owner: owner, metric: metric, now: Date()) {
                        try self.save(current)
                        lines.append("Earlier readable records are being recovered automatically.")
                    }
                    self.historyCoverage[metric.rawValue] = lines.isEmpty ? "No readable history observed within the import window." : lines.joined(separator: "\n")
                    self.lastHistoryCheck[metric] = Date()
                } catch {
                    self.historyCoverage[metric.rawValue] = "History check unavailable; automatic sync will retry."
                }
            }
        }
        self.status = unreadable ? "Some streams are unreadable and were not advanced. Other acknowledged batches are saved; coverage remains partial." : acknowledged ? "Sync saved to your cockpit. Coverage remains partial. Automatic sync will continue when the phone is available." : "No new acknowledgment. Retry sync when reads are available."
    } }
    func disconnect() async { await operation {
        let _: Envelope<Bool> = try await self.send("disconnect", body: Data("{}".utf8))
        try self.protected.remove(key: self.stateKey); self.state = nil; self.paired = false
        await self.disableBackgroundDelivery()
        self.coverage = [:]; self.historyCoverage = [:]; self.lastHistoryCheck = [:]; self.lastAcknowledgment = nil
        self.status = "Hub copy removed and phone authorization revoked. Original Apple Health/Huawei records are unchanged."
    } }
    func signOut() async { await operation {
        // Sign-out clears local pending copies; explicit disconnect removes server copies.
        try self.protected.remove(key: self.stateKey)
        self.needsRestore = false; self.state = nil; self.owner = nil; self.signedIn = false; self.paired = false
        await self.disableBackgroundDelivery()
        self.coverage = [:]; self.historyCoverage = [:]; self.lastHistoryCheck = [:]; self.lastAcknowledgment = nil
        try await self.client?.auth.signOut(scope: .local)
        self.status = "Signed out. Hub copies remain until an explicit disconnect/delete."
    } }
    private func operation(_ work: () async throws -> Void) async {
        guard !busy else { return }; busy = true; defer { busy = false }
        do { try await work() }
        catch Failure.configuration { status = "Backend configuration is missing or invalid. Configure a trusted HTTPS backend and public key in Local.xcconfig, then rebuild this app. Local Health reads do not need sign-in." }
        catch Failure.server(404) { status = "This backend route is unavailable. Check that the private cockpit proxy is running the current version. Queued batches stay saved." }
        catch Failure.server(503) { status = "Health sync is disabled or temporarily unavailable on the backend. Retry after the local service is ready; queued batches stay saved." }
        catch Failure.server(401) { status = "Your sign-in or device authorization has expired. Sign in again; pair again if this phone was replaced." }
        catch Failure.server(400) { status = "The server rejected the batch format. No checkpoint advanced. Update the companion before retrying." }
        catch let error as URLError { status = error.code == .notConnectedToInternet || error.code == .cannotConnectToHost || error.code == .timedOut || error.code == .cannotFindHost ? "Cannot reach your private hub. Connect Tailscale on the iPhone and Mac, keep the Mac awake, then retry. Queued batches stay saved." : "The secure connection failed. Check the backend HTTPS configuration and retry. Queued batches stay saved." }
        catch Failure.server(409) { status = "Checkpoint conflict. Sign out and explicitly re-pair to rescan; retained hub history stays. The pending batch has not advanced." }
        catch Failure.server(403) { status = "Access denied or phone replaced. No checkpoint advanced; sign in and check enrollment/pairing." }
        catch { status = "Operation could not complete. Unlock the phone, check sign-in/network and retry. Pending checkpoints remain unchanged." }
    }
    private func save(_ value: PairedState) throws {
        guard value.owner == owner else { throw Failure.expiredIdentity }
        try protected.store(key: stateKey, value: JSONEncoder().encode(value)); state = value
    }
    private func cutoff(_ raw: String) throws -> Date {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = f.date(from: raw) { return date }
        f.formatOptions = [.withInternetDateTime]
        guard let date = f.date(from: raw) else { throw Failure.invalidResponse }; return date
    }
    private func send<T: Decodable>(_ action: String, body: Data, deviceToken: String? = nil) async throws -> T {
        guard let client, let baseURL, let publicKey, let owner else { throw Failure.configuration }
        let session = try await client.auth.session
        guard session.user.id == owner else { throw Failure.expiredIdentity }
        var request = URLRequest(url: baseURL.appendingPathComponent("functions/v1/apple-health/" + action))
        request.httpMethod = "POST"; request.httpBody = body; request.timeoutInterval = 30
        request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        request.setValue("Bearer " + session.accessToken, forHTTPHeaderField: "Authorization")
        request.setValue(publicKey, forHTTPHeaderField: "apikey")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let deviceToken { request.setValue(deviceToken, forHTTPHeaderField: "X-Health-Device-Token") }
        let configuration = URLSessionConfiguration.ephemeral
        configuration.urlCache = nil; configuration.httpCookieStorage = nil
        let transport = URLSession(configuration: configuration, delegate: NoRedirects(), delegateQueue: nil); defer { transport.invalidateAndCancel() }
        let (data, response) = try await transport.data(for: request)
        guard let response = response as? HTTPURLResponse else { throw Failure.invalidResponse }
        guard response.statusCode == 200 else { throw Failure.server(response.statusCode) }
        guard data.count <= 262144 else { throw Failure.invalidResponse }
        return try JSONDecoder().decode(T.self, from: data)
    }
}

// Never forward session/device credentials through HTTP redirects.
private final class NoRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
