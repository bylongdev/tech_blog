/** Owns quality registration, version identity, attempt leases and atomic results. */
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
	QUALITY_RUBRIC, type QualityErrorReason, type QualityInput, type QualityResult, type QualitySkipReason,
} from "@techblog/shared";
import { Prisma, type QualityAssessment, type QualityOrigin } from "../../generated/prisma/client.js";
import { prisma } from "../client.js";
import { hashQualityInput } from "./quality-input-hash.helper.js";

const NOW = Prisma.sql`timezone('UTC', clock_timestamp())`;
const BATCH_SIZE = 100;
const CANDIDATE = {
	id: true, status: true, summary: true, tldr: true, qualityRegistrationPending: true,
	rawArticle: { select: { id: true, title: true, link: true, bodySource: true, content: true } },
} satisfies Prisma.ArticleCandidateSelect;

export type QualityCandidate = Prisma.ArticleCandidateGetPayload<{ select: typeof CANDIDATE }>;
export type QualityDispatch = Pick<QualityAssessment, "id" | "attempts" | "nextAttemptAt">;
export type RegisteredQuality = QualityDispatch & Pick<QualityAssessment, "state" | "reasonCode">;
export type QualityClaim = { id: string; candidateId: string; token: string; attempt: number; input: QualityInput };
type QualityMutation = { result: QualityResult } | { reason: QualityErrorReason; retryDelayMs: number | null };
type Snapshot = { row: QualityAssessment; candidate: QualityCandidate };

/** Checks whether a stored assessment is scheduled.
 * @param row - Persisted assessment state.
 * @returns Whether the state can be dispatched or reserved.
 */
function queued(row: Pick<QualityAssessment, "state">): boolean {
	return row.state === "PENDING" || row.state === "RETRY_WAIT";
}

/** Determines why this version can no longer run.
 * @param snapshot - Locked assessment, candidate and source.
 * @returns A stale reason or null for an exact match.
 */
function stale({ row, candidate }: Snapshot): "INPUT_CHANGED" | "RUBRIC_CHANGED" | null {
	if (row.rubricVersion !== QUALITY_RUBRIC.version) return "RUBRIC_CHANGED";
	return row.inputHash === hashQualityInput(candidate) ? null : "INPUT_CHANGED";
}

export class QualityRequestError extends Error {}
export class QualityAssessmentService {
	/** Wires the shared assessment database.
	 * @param database - Transaction and query collaborator.
	 */
	constructor(private readonly database = prisma) {}

	/** Locks the candidate and then its publisher source before reading identity fields.
	 * @param tx - Short-lived transaction.
	 * @param id - Candidate identity.
	 * @returns The current candidate and raw evidence, if present.
	 */
	private async lockCandidate(tx: Prisma.TransactionClient, id: string): Promise<QualityCandidate | null> {
		await tx.$queryRaw`SELECT set_config('lock_timeout', '4s', true)`;
		const [candidate] = await tx.$queryRaw<{ rawArticleId: string }[]>`
			SELECT "rawArticleId" FROM "ArticleCandidate" WHERE id = ${id} FOR UPDATE`;
		if (!candidate) return null;
		await tx.$queryRaw`SELECT id FROM "RawArticle" WHERE id = ${candidate.rawArticleId} FOR UPDATE`;
		return tx.articleCandidate.findUnique({ where: { id }, select: CANDIDATE });
	}

	/** Locks input before assessment so every operation uses the same lock order.
	 * @param tx - Short-lived transaction.
	 * @param id - Assessment identity.
	 * @returns Locked source and attempt state, if present.
	 */
	private async lockAssessment(tx: Prisma.TransactionClient, id: string): Promise<Snapshot | null> {
		const identity = await tx.qualityAssessment.findUnique({ where: { id }, select: { candidateId: true } });
		if (!identity) return null;
		const candidate = await this.lockCandidate(tx, identity.candidateId);
		if (!candidate) return null;
		await tx.$queryRaw`SELECT id FROM "QualityAssessment" WHERE id = ${id} FOR UPDATE`;
		const row = await tx.qualityAssessment.findUnique({ where: { id } });
		return row ? { candidate, row } : null;
	}

	/** Registers current work or reuses its prior identity and clears a winning AUTO flag atomically.
	 * @param id - Explicit candidate ID or ID from the flagged recovery scan.
	 * @param origin - Operational entry point.
	 * @param prepare - Eligibility policy for zero-attempt stale reactivation.
	 * @returns The persisted identity and dispatch state, or null for a cleared AUTO flag.
	 */
	async register(id: string, origin: QualityOrigin, prepare: (candidate: QualityCandidate) => QualityInput | QualitySkipReason): Promise<RegisteredQuality | null> {
		if (!/^[\w-]{1,128}$/.test(id)) throw new QualityRequestError("INVALID_CANDIDATE_ID");
		return this.database.$transaction(async tx => {
			const candidate = await this.lockCandidate(tx, id);
			if (!candidate) {
				if (origin === "AUTO") return null;
				throw new QualityRequestError("CANDIDATE_NOT_FOUND");
			}
			if (origin === "AUTO" && !candidate.qualityRegistrationPending) return null;
			const identity = { candidateId: id, inputHash: hashQualityInput(candidate), rubricVersion: QUALITY_RUBRIC.version };
			const where = { candidateId_inputHash_rubricVersion: identity };
			let row = await tx.qualityAssessment.findUnique({ where });
			const [clock] = await tx.$queryRaw<{ now: Date }[]>`SELECT ${NOW}::timestamp(3) AS now`;
			if (!row) {
				row = await tx.qualityAssessment.create({ data: { ...identity, state: "PENDING", nextAttemptAt: clock.now, origin } });
			} else if (row.state === "STALE" && row.attempts === 0 && typeof prepare(candidate) !== "string") {
				row = await tx.qualityAssessment.update({
					where: { id: row.id }, data: { state: "PENDING", nextAttemptAt: clock.now, reasonCode: null },
				});
			}

			if (origin === "AUTO") {
				// Bypass Prisma's candidate updatedAt hook. Registration changes only the flag.
				await tx.$executeRaw`UPDATE "ArticleCandidate" SET "qualityRegistrationPending" = false WHERE id = ${id}`;
			}
			const { id: assessmentId, state, attempts, nextAttemptAt, reasonCode } = row;
			return { id: assessmentId, state, attempts, nextAttemptAt, reasonCode };
		});
	}

	/** Looks up only the assessment for current input and the active rubric.
	 * @param id - Candidate identity.
	 * @returns The current assessment, including any operational state, or null.
	 */
	async current(id: string): Promise<QualityAssessment | null> {
		return this.database.$transaction(async tx => {
			const candidate = await this.lockCandidate(tx, id);
			if (!candidate) return null;
			const identity = { candidateId: id, inputHash: hashQualityInput(candidate), rubricVersion: QUALITY_RUBRIC.version };
			return tx.qualityAssessment.findUnique({ where: { candidateId_inputHash_rubricVersion: identity } });
		});
	}

	/** Reserves one paid attempt only after checking identity and input eligibility.
	 * @param id - Delivered assessment ID.
	 * @param prepare - Synchronous worker preparation and skip policy.
	 * @returns Exclusive lease and prepared input or null for work that cannot be reserved.
	 */
	async reserve(id: string, prepare: (candidate: QualityCandidate) => QualityInput | QualitySkipReason): Promise<QualityClaim | null> {
		return this.database.$transaction(async tx => {
			const snapshot = await this.lockAssessment(tx, id);
			if (!snapshot || !queued(snapshot.row)) return null;
			const changed = stale(snapshot);
			if (changed) {
				await tx.qualityAssessment.update({
					where: { id }, data: { state: "STALE", reasonCode: changed, nextAttemptAt: null },
				});
				return null;
			}

			const { row, candidate } = snapshot;
			const input = prepare(candidate);
			if (typeof input === "string") {
				await tx.qualityAssessment.update({ where: { id }, data: {
					state: row.attempts === 0 ? "SKIPPED" : "STALE",
					reasonCode: row.attempts === 0 ? input : "INPUT_CHANGED", nextAttemptAt: null,
				} });
				return null;
			}

			const token = randomUUID();
			const [reserved] = await tx.$queryRaw<{ attempts: number }[]>`
				UPDATE "QualityAssessment"
				SET state = 'IN_FLIGHT', attempts = attempts + 1, "nextAttemptAt" = NULL, "reasonCode" = NULL,
					"leaseToken" = ${token}, "leaseExpiresAt" = ${NOW} + interval '120 seconds', "updatedAt" = ${NOW}
				WHERE id = ${id} AND attempts < 3 AND "nextAttemptAt" <= ${NOW} RETURNING attempts`;
			return reserved ? { id, candidateId: candidate.id, token, attempt: reserved.attempts, input } : null;
		});
	}

	/** Writes a validated completion or a bounded operational transition.
	 * @param claim - Reservation that made the call.
	 * @param change - Complete result or classified failure.
	 * @returns Whether this result or failure was accepted by the current lease.
	 */
	async finish(claim: QualityClaim, change: QualityMutation): Promise<boolean> {
		try {
			return await this.save(claim, change);
		} catch (error) {
			if (!("result" in change)) throw error;
			// A commit acknowledgement can be lost. Re-read and retry only this result.
			return this.save(claim, change);
		}
	}

	/** Checks live ownership and exact version inside the result mutation.
	 * @param claim - Reservation expected to still own the work.
	 * @param change - Complete result or classified failure.
	 * @returns Whether a matching result exists or the owned write succeeded.
	 */
	private async save(claim: QualityClaim, change: QualityMutation): Promise<boolean> {
		return this.database.$transaction(async tx => {
			const snapshot = await this.lockAssessment(tx, claim.id);
			if (!snapshot) return false;
			const { row } = snapshot;
			const changed = stale(snapshot);
			if (!changed && "result" in change && row.state === "COMPLETED") {
				return row.attempts === claim.attempt && isDeepStrictEqual(row.result, change.result);
			}
			const mutation = changed ? Prisma.sql`state = 'STALE', "reasonCode" = ${changed}` : this.resultMutation(claim, change);
			const updated = await tx.$executeRaw`
				UPDATE "QualityAssessment" SET ${mutation}, "leaseToken" = NULL, "leaseExpiresAt" = NULL, "updatedAt" = ${NOW}
				WHERE id = ${claim.id} AND "candidateId" = ${claim.candidateId} AND state = 'IN_FLIGHT'
					AND "leaseToken" = ${claim.token} AND attempts = ${claim.attempt} AND "leaseExpiresAt" > ${NOW}`;
			return updated === 1 && !changed;
		});
	}

	/** Builds the state-specific fields for an owned attempt.
	 * @param claim - Known attempt number.
	 * @param change - Valid result or classified failure.
	 * @returns Parameterized fields for the atomic update.
	 */
	private resultMutation(claim: QualityClaim, change: QualityMutation): Prisma.Sql {
		if ("result" in change) {
			return Prisma.sql`state = 'COMPLETED', result = ${JSON.stringify(change.result)}::jsonb,
				outcome = ${change.result.outcome}::"QualityOutcome", "completedAt" = ${NOW}`;
		}
		if (change.retryDelayMs !== null && claim.attempt < 3) {
			return Prisma.sql`state = 'RETRY_WAIT', "reasonCode" = ${change.reason},
				"nextAttemptAt" = ${NOW} + ${change.retryDelayMs}::double precision * interval '1 millisecond'`;
		}
		return Prisma.sql`state = 'ERROR', "reasonCode" = ${change.reason}`;
	}

	/** Lists the earliest due queue publications.
	 * @returns A bounded batch using the database clock.
	 */
	async due(): Promise<QualityDispatch[]> {
		return this.database.$queryRaw<QualityDispatch[]>`
			SELECT id, attempts, "nextAttemptAt" FROM "QualityAssessment"
			WHERE state IN ('PENDING', 'RETRY_WAIT') AND "nextAttemptAt" <= ${NOW}
			ORDER BY "nextAttemptAt", id LIMIT ${BATCH_SIZE}`;
	}

	/** Delays a failed publication without spending an inference attempt.
	 * @param delivery - Exact queued snapshot that failed publication.
	 * @returns Completion after applying a conditional backoff.
	 */
	async backOff(delivery: QualityDispatch): Promise<void> {
		await this.database.$executeRaw`
			UPDATE "QualityAssessment" SET "nextAttemptAt" = GREATEST("nextAttemptAt", ${NOW} + interval '60 seconds'), "updatedAt" = ${NOW}
			WHERE id = ${delivery.id} AND attempts = ${delivery.attempts} AND "nextAttemptAt" = ${delivery.nextAttemptAt}::timestamp
				AND state IN ('PENDING', 'RETRY_WAIT')`;
	}

	/** Finalizes bounded expired calls without resubmitting inference.
	 * @returns Number of leases finalized.
	 */
	async expire(): Promise<number> {
		return this.database.$executeRaw`
			WITH expired AS (
				SELECT id FROM "QualityAssessment" WHERE state = 'IN_FLIGHT' AND "leaseExpiresAt" <= ${NOW}
				ORDER BY "leaseExpiresAt", id LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED
			)
			UPDATE "QualityAssessment" AS assessment SET state = 'ERROR', "reasonCode" = 'UNKNOWN_COMPLETION',
				"leaseToken" = NULL, "leaseExpiresAt" = NULL, "updatedAt" = ${NOW}
			FROM expired WHERE assessment.id = expired.id`;
	}

	/** Lists a bounded page of flagged candidates.
	 * @param after - Previous page's last ID, or null when wrapping.
	 * @returns Flagged candidate IDs in cursor order.
	 */
	async flagged(after: string | null): Promise<string[]> {
		const rows = await this.database.articleCandidate.findMany({
			where: { qualityRegistrationPending: true, ...(after === null ? {} : { id: { gt: after } }) },
			select: { id: true }, orderBy: { id: "asc" }, take: BATCH_SIZE,
		});
		return rows.map(row => row.id);
	}
}
