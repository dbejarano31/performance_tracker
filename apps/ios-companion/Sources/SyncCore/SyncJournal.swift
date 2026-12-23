import Foundation

public enum HealthMetric: String, Codable, CaseIterable, Sendable {
    case sleep, steps, active_energy, resting_heart_rate
}
public struct HealthSource: Codable, Equatable, Sendable {
    public let bundle_id: String
    public let name: String
    public let version: String
    public init(bundleID: String, name: String, version: String) { self.bundle_id = bundleID; self.name = name; self.version = version }
}
public struct HealthChange: Codable, Equatable, Sendable {
    public let operation: String
    public let source_id: UUID
    public let started_at: String?
    public let ended_at: String?
    public let source: HealthSource?
    public let value: Double?
    public let unit: String?
    public let category: String?
    public init(deleting id: UUID) {
        operation = "delete"; source_id = id; started_at = nil; ended_at = nil; source = nil; value = nil; unit = nil; category = nil
    }
    public init(id: UUID, start: Date, end: Date, source: HealthSource, value: Double?, unit: String?, category: String?) {
        operation = "upsert"; source_id = id
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        started_at = formatter.string(from: start); ended_at = formatter.string(from: end)
        self.source = source; self.value = value; self.unit = unit; self.category = category
    }
    enum CodingKeys: String, CodingKey { case operation, source_id, started_at, ended_at, source, value, unit, category }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(operation, forKey: .operation); try c.encode(source_id, forKey: .source_id)
        if operation == "upsert" {
            try c.encode(started_at, forKey: .started_at); try c.encode(ended_at, forKey: .ended_at)
            try c.encode(source, forKey: .source); try c.encode(value, forKey: .value)
            try c.encode(unit, forKey: .unit); try c.encode(category, forKey: .category)
        }
    }
}
public struct HealthBatch: Codable, Equatable, Sendable {
    public let schema_version = "apple-health.v1"
    public let device_id: UUID
    public let generation: Int
    public let batch_id: UUID
    public let metric: HealthMetric
    public let sequence: Int
    public let previous_checkpoint: UUID?
    public let checkpoint: UUID
    public let changes: [HealthChange]
    enum CodingKeys: String, CodingKey { case schema_version, device_id, generation, batch_id, metric, sequence, previous_checkpoint, checkpoint, changes }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(schema_version, forKey: .schema_version); try c.encode(device_id, forKey: .device_id)
        try c.encode(generation, forKey: .generation); try c.encode(batch_id, forKey: .batch_id)
        try c.encode(metric, forKey: .metric); try c.encode(sequence, forKey: .sequence)
        try c.encode(previous_checkpoint, forKey: .previous_checkpoint); try c.encode(checkpoint, forKey: .checkpoint)
        try c.encode(changes, forKey: .changes)
    }
}
public struct HealthAcknowledgment: Codable, Sendable {
    public let batch_id: UUID
    public let checkpoint: UUID
    public let sequence: Int
    public init(batchID: UUID, checkpoint: UUID, sequence: Int) { self.batch_id = batchID; self.checkpoint = checkpoint; self.sequence = sequence }
}
public enum SyncError: Error { case wrongOwner, pendingBatch, oversizedBatch, mismatchedAcknowledgment, missingBatch }

/// Persist the returned journal before networking. Anchors advance only when the exact batch is acknowledged.
public struct SyncJournal: Codable, Sendable {
    public struct Stream: Codable, Sendable {
        public var sequence: Int = 0
        public var checkpoint: UUID?
        public var anchor: Data?
        public var pending: HealthBatch?
        public var pendingAnchor: Data?
        public var lastHistoryRecovery: Date?
        public var historyRecoveryAnchor: Data?
    }
    public let owner: UUID
    public let device: UUID
    public let generation: Int
    public private(set) var streams: [String: Stream] = [:]
    public init(owner: UUID, device: UUID, generation: Int) { self.owner = owner; self.device = device; self.generation = generation }
    public func stream(_ metric: HealthMetric) -> Stream { streams[metric.rawValue] ?? Stream() }
    /// Re-read the original fixed window without resetting the acknowledged server sequence.
    /// A replay upserts existing sample IDs and never infers deletion from absence.
    public mutating func recoverHistory(owner: UUID, metric: HealthMetric, now: Date) throws -> Bool {
        guard owner == self.owner else { throw SyncError.wrongOwner }
        var s = stream(metric)
        guard s.pending == nil else { throw SyncError.pendingBatch }
        guard let anchor = s.anchor, s.historyRecoveryAnchor == nil else { return false }
        if let last = s.lastHistoryRecovery, now.timeIntervalSince(last) < 86400 { return false }
        s.historyRecoveryAnchor = anchor
        s.anchor = nil
        s.lastHistoryRecovery = now
        streams[metric.rawValue] = s
        return true
    }
    /// Resume the original anchored stream after the historical replay, including concurrent deletions.
    public mutating func finishHistoryRecovery(owner: UUID, metric: HealthMetric) throws -> Bool {
        guard owner == self.owner else { throw SyncError.wrongOwner }
        var s = stream(metric)
        guard s.pending == nil else { throw SyncError.pendingBatch }
        guard let original = s.historyRecoveryAnchor else { return false }
        s.anchor = original
        s.historyRecoveryAnchor = nil
        streams[metric.rawValue] = s
        return true
    }
    public mutating func enqueue(owner: UUID, metric: HealthMetric, changes: [HealthChange], nextAnchor: Data) throws -> HealthBatch {
        guard owner == self.owner else { throw SyncError.wrongOwner }
        guard changes.count <= 100 else { throw SyncError.oversizedBatch }
        var s = stream(metric)
        guard s.pending == nil else { throw SyncError.pendingBatch }
        let batch = HealthBatch(device_id: device, generation: generation, batch_id: UUID(), metric: metric, sequence: s.sequence + 1, previous_checkpoint: s.checkpoint, checkpoint: UUID(), changes: changes)
        guard try JSONEncoder().encode(batch).count <= 262144 else { throw SyncError.oversizedBatch }
        s.pending = batch; s.pendingAnchor = nextAnchor; streams[metric.rawValue] = s
        return batch
    }
    public mutating func acknowledge(owner: UUID, metric: HealthMetric, acknowledgment: HealthAcknowledgment) throws {
        guard owner == self.owner else { throw SyncError.wrongOwner }
        var s = stream(metric)
        guard let batch = s.pending else { throw SyncError.missingBatch }
        guard acknowledgment.batch_id == batch.batch_id, acknowledgment.checkpoint == batch.checkpoint, acknowledgment.sequence == batch.sequence else { throw SyncError.mismatchedAcknowledgment }
        s.anchor = s.pendingAnchor; s.sequence = batch.sequence; s.checkpoint = batch.checkpoint
        s.pending = nil; s.pendingAnchor = nil; streams[metric.rawValue] = s
    }
}
