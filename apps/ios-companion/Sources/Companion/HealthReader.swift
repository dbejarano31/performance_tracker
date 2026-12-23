import Foundation
import HealthKit
import HealthSyncCore

struct HealthPage {
    let changes: [HealthChange]
    let anchor: Data
    let sources: [String]
    let mayHaveMore: Bool
}
final class HealthReader {
    let store = HKHealthStore()
    enum Failure: Error { case unavailable, invalidAnchor, unsupportedSample, noAnchor }
    func type(_ metric: HealthMetric) -> HKSampleType {
        switch metric {
        case .sleep: return HKObjectType.categoryType(forIdentifier: .sleepAnalysis)!
        case .steps: return HKObjectType.quantityType(forIdentifier: .stepCount)!
        case .active_energy: return HKObjectType.quantityType(forIdentifier: .activeEnergyBurned)!
        case .resting_heart_rate: return HKObjectType.quantityType(forIdentifier: .restingHeartRate)!
        }
    }
    func requestReadAccess() async throws {
        guard HKHealthStore.isHealthDataAvailable() else { throw Failure.unavailable }
        try await store.requestAuthorization(toShare: [], read: Set(HealthMetric.allCases.map { type($0) }))
    }
    struct HistoryStart {
        let sourceName: String
        let date: Date
        let sampleID: UUID
    }
    func historyStarts(_ metric: HealthMetric, cutoff: Date) async throws -> [HistoryStart] {
        let window = HKQuery.predicateForSamples(withStart: cutoff, end: nil, options: [])
        let sources: Set<HKSource> = try await withCheckedThrowingContinuation { continuation in
            let query = HKSourceQuery(sampleType: type(metric), samplePredicate: window) { _, sources, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: sources ?? []) }
            }
            store.execute(query)
        }
        var result: [HistoryStart] = []
        for source in sources.sorted(by: { $0.bundleIdentifier < $1.bundleIdentifier }).prefix(20) {
            let predicate = NSCompoundPredicate(andPredicateWithSubpredicates: [window, HKQuery.predicateForObjects(from: source)])
            let sample: HKSample? = try await withCheckedThrowingContinuation { continuation in
                let query = HKSampleQuery(sampleType: type(metric), predicate: predicate, limit: 1,
                    sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, samples, error in
                    if let error { continuation.resume(throwing: error) }
                    else { continuation.resume(returning: samples?.first) }
                }
                store.execute(query)
            }
            if let sample { result.append(HistoryStart(sourceName: source.name, date: sample.startDate, sampleID: sample.uuid)) }
        }
        return result
    }
    func latestReadableDate(_ metric: HealthMetric) async throws -> Date? {
        try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(sampleType: type(metric), predicate: nil, limit: 1,
                sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)]) { _, samples, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: samples?.first?.endDate) }
            }
            store.execute(query)
        }
    }
    func read(_ metric: HealthMetric, anchor data: Data?, cutoff: Date) async throws -> HealthPage {
        var anchor: HKQueryAnchor?
        if let data {
            anchor = try NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data)
            guard anchor != nil else { throw Failure.invalidAnchor }
        }
        let predicate = HKQuery.predicateForSamples(withStart: cutoff, end: nil, options: [])
        return try await withCheckedThrowingContinuation { continuation in
            // 50 results leaves room for additions and deletions within the 100-change wire bound.
            let query = HKAnchoredObjectQuery(type: type(metric), predicate: predicate, anchor: anchor, limit: 50) { _, samples, deletions, nextAnchor, error in
                if let error { continuation.resume(throwing: error); return }
                do {
                    guard let nextAnchor else { throw Failure.noAnchor }
                    var changes: [UUID: HealthChange] = [:]; var sources = Set<String>()
                    for sample in samples ?? [] {
                        changes[sample.uuid] = try HealthReader.map(sample, metric: metric)
                        sources.insert(sample.sourceRevision.source.name)
                    }
                    for deletion in deletions ?? [] { changes[deletion.uuid] = HealthChange(deleting: deletion.uuid) }
                    let encoded = try NSKeyedArchiver.archivedData(withRootObject: nextAnchor, requiringSecureCoding: true)
                    continuation.resume(returning: HealthPage(changes: changes.sorted { $0.key.uuidString < $1.key.uuidString }.map(\.value), anchor: encoded, sources: sources.sorted(), mayHaveMore: (samples?.count ?? 0) + (deletions?.count ?? 0) >= 50))
                } catch { continuation.resume(throwing: error) }
            }
            store.execute(query)
        }
    }
    private static func map(_ sample: HKSample, metric: HealthMetric) throws -> HealthChange {
        let revision = sample.sourceRevision
        let source = HealthSource(bundleID: revision.source.bundleIdentifier, name: revision.source.name, version: revision.version ?? "unknown")
        var value: Double?; var unit: String?; var category: String?
        if metric == .sleep {
            guard let sample = sample as? HKCategorySample else { throw Failure.unsupportedSample }
            switch sample.value {
            case HKCategoryValueSleepAnalysis.inBed.rawValue: category = "in_bed"
            case HKCategoryValueSleepAnalysis.awake.rawValue: category = "awake"
            case HKCategoryValueSleepAnalysis.asleepUnspecified.rawValue: category = "asleep_unspecified"
            case HKCategoryValueSleepAnalysis.asleepCore.rawValue: category = "asleep_core"
            case HKCategoryValueSleepAnalysis.asleepDeep.rawValue: category = "asleep_deep"
            case HKCategoryValueSleepAnalysis.asleepREM.rawValue: category = "asleep_rem"
            default: throw Failure.unsupportedSample
            }
        } else {
            guard let sample = sample as? HKQuantitySample else { throw Failure.unsupportedSample }
            switch metric {
            case .steps: unit = "count"; value = sample.quantity.doubleValue(for: .count())
            case .active_energy: unit = "kcal"; value = sample.quantity.doubleValue(for: .kilocalorie())
            case .resting_heart_rate: unit = "bpm"; value = sample.quantity.doubleValue(for: HKUnit.count().unitDivided(by: .minute()))
            case .sleep: break
            }
        }
        return HealthChange(id: sample.uuid, start: sample.startDate, end: sample.endDate, source: source, value: value, unit: unit, category: category)
    }
}
