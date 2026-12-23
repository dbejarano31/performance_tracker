import XCTest
@testable import HealthSyncCore
final class SyncJournalTests: XCTestCase {
    func testSharedWireContractRoundtrip() throws {
        let path = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../../../packages/contracts/apple-health/synthetic-batch.json").standardized
        let input = try Data(contentsOf: path)
        let batch = try JSONDecoder().decode(HealthBatch.self, from: input)
        XCTAssertEqual(batch.metric, .steps)
        let output = try JSONEncoder().encode(batch)
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: output) as? [String: Any])
        XCTAssertEqual(object.count, 9)
        XCTAssertTrue(object["previous_checkpoint"] is NSNull)
        let changes = try XCTUnwrap(object["changes"] as? [[String: Any]])
        XCTAssertTrue(changes[0]["category"] is NSNull)
        XCTAssertEqual(changes[0]["unit"] as? String, "count")
        XCTAssertEqual(try JSONDecoder().decode(HealthBatch.self, from: output), batch)
    }

    func testLostAckAndCrashReplayExactBatch() throws {
        let owner = UUID(); var journal = SyncJournal(owner: owner, device: UUID(), generation: 1)
        let batch = try journal.enqueue(owner: owner, metric: .steps, changes: [], nextAnchor: Data([1]))
        XCTAssertNil(journal.stream(.steps).anchor)
        var restored = try JSONDecoder().decode(SyncJournal.self, from: JSONEncoder().encode(journal))
        XCTAssertEqual(restored.stream(.steps).pending, batch)
        XCTAssertThrowsError(try restored.enqueue(owner: owner, metric: .steps, changes: [], nextAnchor: Data([2])))
        try restored.acknowledge(owner: owner, metric: .steps, acknowledgment: .init(batchID: batch.batch_id, checkpoint: batch.checkpoint, sequence: 1))
        XCTAssertEqual(restored.stream(.steps).anchor, Data([1])); XCTAssertNil(restored.stream(.steps).pending)
    }
    func testWrongOwnerAndWrongAckCannotAdvance() throws {
        let owner = UUID(); var journal = SyncJournal(owner: owner, device: UUID(), generation: 1)
        XCTAssertThrowsError(try journal.enqueue(owner: UUID(), metric: .sleep, changes: [], nextAnchor: Data()))
        let batch = try journal.enqueue(owner: owner, metric: .sleep, changes: [], nextAnchor: Data([1]))
        XCTAssertThrowsError(try journal.acknowledge(owner: UUID(), metric: .sleep, acknowledgment: .init(batchID: batch.batch_id, checkpoint: batch.checkpoint, sequence: 1)))
        XCTAssertThrowsError(try journal.acknowledge(owner: owner, metric: .sleep, acknowledgment: .init(batchID: UUID(), checkpoint: batch.checkpoint, sequence: 1)))
        XCTAssertNil(journal.stream(.sleep).anchor)
    }
    func testEncodingPreservesExplicitNullsAndDeleteShape() throws {
        let owner = UUID(); var journal = SyncJournal(owner: owner, device: UUID(), generation: 1)
        let batch = try journal.enqueue(owner: owner, metric: .sleep, changes: [.init(deleting: UUID())], nextAnchor: Data())
        let object = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(batch)) as? [String: Any])
        XCTAssertTrue(object["previous_checkpoint"] is NSNull)
        XCTAssertEqual((object["changes"] as? [[String: Any]])?.first?.count, 2)
    }
    func testHistoricalRecoveryPreservesServerSequenceAndThrottlesRescan() throws {
        let owner = UUID(); var journal = SyncJournal(owner: owner, device: UUID(), generation: 1)
        let first = try journal.enqueue(owner: owner, metric: .steps, changes: [], nextAnchor: Data([1]))
        XCTAssertThrowsError(try journal.recoverHistory(owner: owner, metric: .steps, now: Date()))
        try journal.acknowledge(owner: owner, metric: .steps, acknowledgment: .init(batchID: first.batch_id, checkpoint: first.checkpoint, sequence: 1))
        let now = Date()
        XCTAssertTrue(try journal.recoverHistory(owner: owner, metric: .steps, now: now))
        XCTAssertNil(journal.stream(.steps).anchor)
        let next = try journal.enqueue(owner: owner, metric: .steps, changes: [], nextAnchor: Data([2]))
        XCTAssertEqual(next.sequence, 2)
        XCTAssertEqual(next.previous_checkpoint, first.checkpoint)
        try journal.acknowledge(owner: owner, metric: .steps, acknowledgment: .init(batchID: next.batch_id, checkpoint: next.checkpoint, sequence: 2))
        XCTAssertTrue(try journal.finishHistoryRecovery(owner: owner, metric: .steps))
        XCTAssertEqual(journal.stream(.steps).anchor, Data([1]))
        XCTAssertEqual(journal.stream(.steps).sequence, 2)
        XCTAssertFalse(try journal.recoverHistory(owner: owner, metric: .steps, now: now))
    }
    func testBoundedBatch() throws {
        let owner = UUID(); var journal = SyncJournal(owner: owner, device: UUID(), generation: 1)
        XCTAssertThrowsError(try journal.enqueue(owner: owner, metric: .steps, changes: Array(repeating: .init(deleting: UUID()), count: 101), nextAnchor: Data()))
    }
}
