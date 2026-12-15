/** Owns atomic schema registration, attempt leases and versioned pair reads. */
import { randomUUID } from "node:crypto";
import { SUMMARY_SCHEMA_VERSION as rulesVersion, type SchemaDecision, type SchemaFailure, type SchemaStatusDto, type SavedPair } from "@techblog/shared";
import { Prisma, type SummarySchemaCheck } from "../../generated/prisma/client.js";
import { prisma } from "../client.js";
import { hashSavedPair } from "./summary-schema-hash.helper.js";

const MAX_ATTEMPTS = 3;
const LEASE_MS = 60_000;
const LIMIT = 100;
const GENERATED = new Set(["EXTRACTED", "EMBEDDED", "GROUPED", "PROCESSED"]);
const REGISTRATION = {
	id: true, updatedAt: true, schemaRunId: true, schemaRegistrationPending: true,
	schemaAttempts: true, schemaToken: true, schemaExpiresAt: true, schemaError: true, schemaDueAt: true,
} satisfies Prisma.ArticleCandidateSelect;
const SELECTION = { ...REGISTRATION, status: true, summary: true, tldr: true } satisfies Prisma.ArticleCandidateSelect;
type Tx = Prisma.TransactionClient;
type Candidate = Prisma.ArticleCandidateGetPayload<{ select: typeof SELECTION }>;
type Run = { candidateId: string; runId: string; token: string; attempts: number };
export type Registration = Run & { stage: "REGISTRATION" };
export type Validation = Run & { stage: "VALIDATION"; checkId: string };
type Failure = { code: SchemaFailure; permanent: boolean };
type Snapshot = SavedPair & { checkId: string; runId: string };

/** Uses database time after acquiring locks.
 * @param tx - Active transaction.
 * @returns Current UTC instant.
 */
async function clock(tx: Tx): Promise<Date> {
	const [row] = await tx.$queryRaw<{ instant: Date }[]>`SELECT clock_timestamp() AS instant`;
	return row!.instant;
}

/** Acquires locks in candidate-first order for all version changes.
 * @param tx - Active transaction.
 * @param id - Candidate identifier.
 * @returns Minimal pair projection or null after deletion.
 */
async function lock(tx: Tx, id: string): Promise<Candidate | null> {
	await tx.$queryRaw`SELECT id FROM "ArticleCandidate" WHERE id = ${id} FOR UPDATE`;
	return tx.articleCandidate.findUnique({ where: { id }, select: SELECTION });
}

/** Computes bounded backoff after a reserved attempt.
 * @param now - Database time.
 * @param attempts - Consumed attempts.
 * @param failure - Safe failure classification.
 * @returns Next due date or terminal reason.
 */
function retry(now: Date, attempts: number, failure: Failure): { due: Date | null; error: SchemaFailure | null } {
	if (failure.permanent) return { due: null, error: failure.code };
	if (attempts >= MAX_ATTEMPTS) return { due: null, error: "RETRIES_EXHAUSTED" };
	return { due: new Date(now.getTime() + (attempts === 1 ? 5000 : 30000)), error: null };
}

/** Restricts operator output to contract fields.
 * @param row - Persisted check.
 * @param current - Whether the decision applies to the current pair.
 * @returns Redacted status.
 */
function statusOf(row: SummarySchemaCheck, current: boolean): SchemaStatusDto {
	const { candidateId, rulesVersion, state, attempts, fieldPath, reasonCode } = row;
	return { candidateId, checkId: row.id, rulesVersion, current, stage: "VALIDATION", state, attempts, fieldPath, reasonCode };
}

export class SummarySchemaService {
	/** Locks registration metadata without fetching a potentially unreadable pair.
	 * @param tx - Active transaction.
	 * @param id - Candidate to reserve or release.
	 * @returns Registration fields only.
	 */
	private async registration(tx: Tx, id: string): Promise<Prisma.ArticleCandidateGetPayload<{ select: typeof REGISTRATION }> | null> {
		await tx.$queryRaw`SELECT id FROM "ArticleCandidate" WHERE id = ${id} FOR UPDATE`;
		return tx.articleCandidate.findUnique({ where: { id }, select: REGISTRATION });
	}

	/** Reserves registration separately so failure cannot undo the attempt counter.
	 * @param id - Candidate ID.
	 * @param explicit - Whether an operator requested this run.
	 * @returns Exclusive reservation or null when not due.
	 */
	async claimRegistration(id: string, explicit = false): Promise<Registration | null> {
		return prisma.$transaction(async (tx): Promise<Registration | null> => {
			const c = await this.registration(tx, id);
			if (!c) throw new Error("CANDIDATE_NOT_FOUND");
			const now = await clock(tx);
			if (c.schemaRegistrationPending) {
				if (c.schemaToken || !c.schemaDueAt || c.schemaDueAt > now) return null;
			} else if (!explicit) return null;
			const attempts = c.schemaRegistrationPending ? c.schemaAttempts + 1 : 1;
			const token = randomUUID();
			const reuse = !c.schemaError && c.schemaRunId?.startsWith("manual-");
			const runId = c.schemaRegistrationPending || reuse ? c.schemaRunId! : "manual-" + randomUUID();
			await tx.articleCandidate.update({ where: { id }, data: {
				schemaRegistrationPending: true, schemaAttempts: attempts, schemaToken: token, schemaRunId: runId,
				updatedAt: c.updatedAt, // A schema claim is not an article edit.
				schemaDueAt: null, schemaError: null, schemaExpiresAt: new Date(now.getTime() + LEASE_MS),
			}, select: { id: true } });
			return { stage: "REGISTRATION", candidateId: id, runId, token, attempts };
		});
	}

	/** Atomically records or reuses work and clears only this registration.
	 * @param claim - Durable ownership proof.
	 * @returns Registered check ID or null if superseded.
	 */
	async register(claim: Registration): Promise<string | null> {
		return prisma.$transaction(async (tx): Promise<string | null> => {
			const c = await lock(tx, claim.candidateId);
			if (!c || c.schemaRunId !== claim.runId || c.schemaToken !== claim.token) return null;
			const now = await clock(tx);
			if (!c.schemaExpiresAt || c.schemaExpiresAt <= now) return null;
			const pairHash = hashSavedPair(c);
			const identity = { candidateId: c.id, pairHash };
			// Retire unfinished versions before a later A → B → A transition can reuse an old lease.
			await tx.summarySchemaCheck.updateMany({ where: { candidateId: c.id, pairHash: { not: pairHash },
				state: { in: ["PENDING", "RETRY_WAIT", "RUNNING"] } },
				data: { state: "SKIPPED", reasonCode: "SUPERSEDED", finishedAt: now, dueAt: null, leaseToken: null, leaseExpiresAt: null } });
			const old = await tx.summarySchemaCheck.findUnique({ where: { candidateId_pairHash: identity } });
			const eligible = GENERATED.has(c.status);
			const reopen = !old || (old.state === "ERROR" ? claim.runId.startsWith("manual-")
				: old.rulesVersion !== rulesVersion || old.state === "SKIPPED" || !eligible);
			let checkId = old?.id;
			if (reopen) {
				const data = {
					rulesVersion, runId: randomUUID(), attempts: 0, state: eligible ? "PENDING" as const : "SKIPPED" as const,
					dueAt: eligible ? now : null, finishedAt: eligible ? null : now, fieldPath: null,
					reasonCode: eligible ? null : "NO_GENERATION", leaseToken: null, leaseExpiresAt: null,
				};
				const result = await tx.summarySchemaCheck.upsert({ where: { candidateId_pairHash: identity },
					create: { ...identity, ...data }, update: data, select: { id: true } });
				checkId = result.id;
			}
			const cleared = await tx.articleCandidate.updateMany({ where: {
				id: c.id, schemaToken: claim.token, schemaExpiresAt: { gt: await clock(tx) },
			}, data: { schemaRegistrationPending: false, updatedAt: c.updatedAt, schemaExpiresAt: null, schemaToken: null } });
			if (!cleared.count) throw new Error("LEASE_EXPIRED");
			return checkId ?? null;
		});
	}

	/** Lists status without returning content or hashes.
	 * @param id - Candidate ID.
	 * @returns Registration if outstanding and one row per saved pair.
	 */
	async status(id: string): Promise<SchemaStatusDto[]> {
		return prisma.$transaction(async (tx): Promise<SchemaStatusDto[]> => {
			const c = await tx.articleCandidate.findUniqueOrThrow({ where: { id }, select: REGISTRATION });
			const pending = c.schemaRegistrationPending || !!c.schemaError;
			const pair = pending ? null : await tx.articleCandidate.findUniqueOrThrow({ where: { id }, select: SELECTION });
			const pairHash = pair && hashSavedPair(pair);
			const rows = await tx.summarySchemaCheck.findMany({ where: { candidateId: id }, orderBy: { createdAt: "desc" } });
			const results = rows.map(row => statusOf(row, !!pair && row.pairHash === pairHash && row.rulesVersion === rulesVersion
				&& (GENERATED.has(pair.status) ? row.state !== "SKIPPED" : row.reasonCode === "NO_GENERATION")));
			if (pending) results.unshift({ candidateId: id, checkId: null, current: true, rulesVersion, stage: "REGISTRATION",
				state: c.schemaError ? "ERROR" : c.schemaToken ? "RUNNING" : c.schemaAttempts ? "RETRY_WAIT" : "PENDING",
				attempts: c.schemaAttempts, fieldPath: null, reasonCode: c.schemaError });
			return results;
		}, { isolationLevel: "RepeatableRead" });
	}

	/** Finds bounded due work and expired reservations with a rotating registration cursor.
	 * @param cursor - Last registration ID seen.
	 * @returns Separate recovery batches without article text.
	 */
	async due(cursor: string): Promise<{ registrations: string[]; expired: (Registration | Validation)[] }> {
		const now = await clock(prisma);
		const where = { schemaRegistrationPending: true, schemaDueAt: { lte: now } };
		const options = { take: LIMIT, select: { id: true }, orderBy: { id: "asc" as const } };
		let registrations = await prisma.articleCandidate.findMany({ ...options, where: { ...where, id: { gt: cursor } } });
		if (!registrations.length && cursor) registrations = await prisma.articleCandidate.findMany({ ...options, where });
		const stale = await prisma.articleCandidate.findMany({ where: { schemaRegistrationPending: true, schemaExpiresAt: { lte: now } },
			take: LIMIT, orderBy: { schemaExpiresAt: "asc" }, select: { id: true, schemaRunId: true, schemaToken: true, schemaAttempts: true } });
		const leases = await prisma.summarySchemaCheck.findMany({ where: { state: "RUNNING", rulesVersion, leaseExpiresAt: { lte: now } },
			take: LIMIT, orderBy: { leaseExpiresAt: "asc" }, select: { id: true, candidateId: true, runId: true, leaseToken: true, attempts: true } });
		return { registrations: registrations.map(row => row.id), expired: [
			...stale.map(c => ({ stage: "REGISTRATION" as const, candidateId: c.id, runId: c.schemaRunId!, token: c.schemaToken!, attempts: c.schemaAttempts })),
			...leases.map(c => ({ stage: "VALIDATION" as const, candidateId: c.candidateId, checkId: c.id, runId: c.runId, token: c.leaseToken!, attempts: c.attempts })),
		] };
	}

	/** Selects a single oldest-first batch after registration. Retired rules bypass old leases.
	 * @returns Due and obsolete unfinished check identifiers, never completed history.
	 */
	async dueChecks(): Promise<string[]> {
		const now = await clock(prisma);
		const rows = await prisma.summarySchemaCheck.findMany({
			where: { OR: [
				{ state: { in: ["PENDING", "RETRY_WAIT"] }, dueAt: { lte: now } },
				{ state: { in: ["PENDING", "RETRY_WAIT", "RUNNING"] }, rulesVersion: { not: rulesVersion } },
			] },
			take: LIMIT, orderBy: [{ dueAt: { sort: "asc", nulls: "first" } }, { id: "asc" }], select: { id: true },
		});
		return rows.map(row => row.id);
	}

	/** Claims an available validation before reading the pair.
	 * @param id - Check ID.
	 * @returns Committed reservation or null for a duplicate.
	 */
	async claimCheck(id: string): Promise<Validation | null> {
		const now = await clock(prisma);
		const token = randomUUID();
		const [row] = await prisma.summarySchemaCheck.updateManyAndReturn({
			where: { id, rulesVersion, state: { in: ["PENDING", "RETRY_WAIT"] }, dueAt: { lte: now }, attempts: { lt: MAX_ATTEMPTS } },
			data: { state: "RUNNING", attempts: { increment: 1 }, leaseToken: token, reasonCode: null, dueAt: null,
				leaseExpiresAt: new Date(now.getTime() + LEASE_MS) },
			select: { runId: true, candidateId: true, attempts: true },
		});
		if (row) return { ...row, checkId: id, token, stage: "VALIDATION" };
		// Atomically fence the prior owner and start one fresh attempt under the active rules.
		const [fresh] = await prisma.summarySchemaCheck.updateManyAndReturn({
			where: { id, rulesVersion: { not: rulesVersion }, state: { in: ["PENDING", "RETRY_WAIT", "RUNNING"] } },
			data: { rulesVersion, runId: randomUUID(), attempts: 1, state: "RUNNING", leaseToken: token,
				leaseExpiresAt: new Date(now.getTime() + LEASE_MS), dueAt: null, reasonCode: null },
			select: { runId: true, candidateId: true, attempts: true },
		});
		return fresh ? { ...fresh, checkId: id, token, stage: "VALIDATION" } : null;
	}

	/** Reads a consistent input for the owner.
	 * @param claim - Durable check lease.
	 * @returns Minimal stored pair, or null if it changed.
	 */
	async input(claim: Validation): Promise<SavedPair | null> {
		const row = await prisma.summarySchemaCheck.findFirst({ where: { id: claim.checkId, leaseToken: claim.token,
			runId: claim.runId, rulesVersion }, select: { pairHash: true, candidate: { select: { summary: true, tldr: true, status: true } } } });
		if (!row || !GENERATED.has(row.candidate.status) || hashSavedPair(row.candidate) !== row.pairHash) return null;
		return { summary: row.candidate.summary, tldr: row.candidate.tldr };
	}

	/** Records a decision only while the original run still owns this pair.
	 * @param claim - Validation reservation.
	 * @param decision - Validated result or null for a changed input.
	 * @returns Whether the decision was accepted.
	 */
	async finish(claim: Validation, decision: SchemaDecision | null): Promise<boolean> {
		return prisma.$transaction(async (tx): Promise<boolean> => {
			const c = await lock(tx, claim.candidateId);
			if (!c) return false;
			const row = await tx.summarySchemaCheck.findUnique({ where: { id: claim.checkId } });
			if (!row || row.leaseToken !== claim.token || row.runId !== claim.runId) return false;
			const current = decision && GENERATED.has(c.status) && row.pairHash === hashSavedPair(c) && row.rulesVersion === rulesVersion;
			const now = await clock(tx);
			const result = await tx.summarySchemaCheck.updateMany({ where: { id: row.id, state: "RUNNING", runId: claim.runId,
				leaseToken: claim.token, attempts: claim.attempts, leaseExpiresAt: { gt: now } },
				data: { ...(current ? decision : { state: "SKIPPED", reasonCode: "SUPERSEDED", fieldPath: null }),
					leaseToken: null, leaseExpiresAt: null, finishedAt: now } });
			return !!current && result.count === 1;
		});
	}

	/** Releases only the matching reservation, independently budgeting each stage.
	 * @param claim - Active or expired reservation.
	 * @param failure - Bounded error cause and retry classification.
	 * @returns Completion of the conditional write.
	 */
	async fail(claim: Registration | Validation, failure: Failure): Promise<void> {
		const now = await clock(prisma);
		const expires = failure.code === "INTERRUPTED" ? { lte: now } : { gt: now };
		const { due, error } = retry(now, claim.attempts, failure);
		if (claim.stage === "REGISTRATION") {
			await prisma.$transaction(async (tx): Promise<void> => {
				const c = await this.registration(tx, claim.candidateId);
				if (!c) return;
				await tx.articleCandidate.updateMany({ where: { id: claim.candidateId, schemaRunId: claim.runId,
					schemaToken: claim.token, schemaAttempts: claim.attempts, schemaExpiresAt: expires },
					data: { updatedAt: c.updatedAt, schemaRegistrationPending: !!due, schemaDueAt: due, schemaToken: null,
						schemaExpiresAt: null, schemaError: error } });
			});
			return;
		}
		await prisma.summarySchemaCheck.updateMany({ where: { id: claim.checkId, state: "RUNNING", runId: claim.runId,
			leaseToken: claim.token, attempts: claim.attempts, leaseExpiresAt: expires },
			data: { state: due ? "RETRY_WAIT" : "ERROR", dueAt: due, reasonCode: error ?? failure.code,
				leaseToken: null, leaseExpiresAt: null, finishedAt: due ? null : now } });
	}

	/** Reads the approved structure under a candidate lock held through dependent writes.
	 * @param id - Candidate identity.
	 * @param tx - Optional dependent transaction.
	 * @returns Exact validated snapshot or null while blocked.
	 */
	async readValid(id: string, tx?: Tx): Promise<Snapshot | null> {
		if (!tx) return prisma.$transaction(inner => this.readValid(id, inner));
		const c = await lock(tx, id);
		if (!c || !GENERATED.has(c.status) || c.schemaRegistrationPending || c.schemaError) return null;
		const row = await tx.summarySchemaCheck.findFirst({ where: { candidateId: id, pairHash: hashSavedPair(c), rulesVersion, state: "VALID" },
			select: { id: true, runId: true } });
		return row ? { checkId: row.id, runId: row.runId, summary: c.summary, tldr: c.tldr } : null;
	}

	/** Returns a content-free reason for dependent steps that cannot proceed.
	 * @param id - Candidate to consume.
	 * @returns The exact snapshot or a blocked result without input fields.
	 */
	async forConsumer(id: string): Promise<Snapshot | { blocked: "PAIR_BLOCKED" }> {
		return await this.readValid(id) ?? { blocked: "PAIR_BLOCKED" };
	}

	/** Requires the original valid run immediately before a dependent mutation.
	 * @param tx - Transaction performing the write.
	 * @param id - Candidate ID.
	 * @param expected - Earlier guarded read.
	 * @returns Completion while the transaction holds the lock.
	 * @throws When the pair is no longer usable.
	 */
	async requireCurrent(tx: Tx, id: string, expected: Snapshot): Promise<void> {
		const current = await this.readValid(id, tx);
		if (!current || current.checkId !== expected.checkId || current.runId !== expected.runId) throw new Error("PAIR_BLOCKED");
	}
}
