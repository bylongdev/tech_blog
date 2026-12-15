/** Owns committed summary-source reads, terminal rejection, and eligible queue-state transitions. */
import { randomUUID } from "node:crypto";
import type { BodyRejectionReason, GenerationResultDto } from "@techblog/shared";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../client.js";

const SOURCE_SELECTION = {
	id: true, status: true, rejectionReason: true, rejectedAt: true,
	rawArticle: { select: { id: true, sourceId: true, title: true, link: true, content: true, bodySource: true } },
} satisfies Prisma.ArticleCandidateSelect;
// Recovery's fail-fast Redis command deadline is shorter than this lock lifetime.
const RECOVERY_TRANSACTION_TIMEOUT_MS = 30_000;
// Reserve two five-second Redis attempts (including a NOSCRIPT reload) plus rollback margin.
const RECOVERY_HANDOFF_RESERVE_MS = 15_000;

export type SummarySourceCandidate = Prisma.ArticleCandidateGetPayload<{ select: typeof SOURCE_SELECTION }>;
type SummaryDatabase = Pick<typeof prisma, "articleCandidate" | "$transaction">;
type RecoverableCandidate = { id: string; rawArticle: { content: string | null } };

export type GenerationClaim = { id: string; token: string; count: number };
type LockedRow = { status: string; generationToken: string | null; formatFailureCount: number; live: boolean | null; expiry: Date };
type Change = GenerationResultDto | { status: "rejected"; reason: BodyRejectionReason }
	| { status: "renew" | "release" | "format" | "overflow" };
const RELEASE = Prisma.sql`"generationToken" = NULL, "generationExpiresAt" = NULL`;
const EMPTY = Prisma.sql`${RELEASE}, "approvedAt" = NULL, category = NULL, "subCategory" = NULL, class = NULL,
	event = NULL, summary = NULL, tldr = NULL, entities = ARRAY[]::text[], products = ARRAY[]::text[]`;

/** Checks extraction eligibility.
 * @param status - Current state.
 * @returns Whether extraction may proceed.
 */
function eligible(status: string): boolean {
	return status === "QUEUED" || status === "FAILED";
}

/** Maps each validated outcome to one database update.
 * @param change - Requested transition.
 * @param row - Locked candidate state.
 * @returns Atomic field changes.
 */
function mutation(change: Change, row: LockedRow): Prisma.Sql {
	switch (change.status) {
		case "release": return RELEASE;
		case "renew": return Prisma.sql`"generationExpiresAt" = timezone('UTC', clock_timestamp()) + interval '120 seconds'`;
		case "format": return row.formatFailureCount === 2
			? Prisma.sql`${EMPTY}, status = 'FORMAT_FAILED', "formatFailureCount" = 3`
			: Prisma.sql`"formatFailureCount" = "formatFailureCount" + 1`;
		case "overflow": return Prisma.sql`${EMPTY}, status = 'INPUT_TOO_LONG'`;
		case "rejected": return Prisma.sql`${RELEASE}, "approvedAt" = NULL, status = 'REJECTED', "rejectionReason" = ${change.reason},
			"rejectedAt" = timezone('UTC', clock_timestamp()), summary = NULL, tldr = NULL`;
		case "not_summarizable": return Prisma.sql`${EMPTY}, status = 'NOT_SUMMARIZABLE',
			"notSummarizableReason" = ${change.reason}, "notSummarizableAt" = timezone('UTC', clock_timestamp())`;
		case "generated": {
			const m = change.metadata;
			return Prisma.sql`${RELEASE}, "approvedAt" = NULL, status = 'EXTRACTED', category = ${m.category}, "subCategory" = ${m.subCategory},
				class = ${m.class}, event = ${m.event}, entities = ${m.entities}::text[], products = ${m.products}::text[],
				summary = ${change.summary}, tldr = ${JSON.stringify(change.tldr)}::jsonb, "schemaRegistrationPending" = true,
				"schemaRunId" = ${randomUUID()}, "schemaDueAt" = timezone('UTC', clock_timestamp()),
				"schemaAttempts" = 0, "schemaToken" = NULL, "schemaExpiresAt" = NULL, "schemaError" = NULL`;
		}
	}
}

export class SummarySourceService {
	/** Wires the shared database delegate.
	 * @param database - Database collaborator; defaults to the shared Prisma client.
	 */
	constructor(private readonly database: SummaryDatabase = prisma) {}

	/** Loads only the committed fields required to validate summary evidence.
	 * @param candidateId - Candidate identity carried by the legacy queue envelope.
	 * @returns Current candidate state and narrow article projection.
	 * @throws For invalid ID, missing candidate/relation, or failed database read.
	 */
	async getForCandidate(candidateId: string): Promise<SummarySourceCandidate> {
		if (typeof candidateId !== "string" || !/^[\w-]+$/.test(candidateId)) throw new Error("A valid candidate ID is required.");
		const candidate = await this.database.articleCandidate.findUnique({ where: { id: candidateId }, select: SOURCE_SELECTION });
		if (!candidate?.rawArticle) throw new Error(`Summary source not found for candidate ${candidateId}.`);
		return candidate;
	}

	/** Locks one row before checking expiry against the database clock.
	 * @param tx - Short transaction.
	 * @param id - Candidate ID.
	 * @returns Current expiry and processing state.
	 */
	private async lock(tx: Prisma.TransactionClient, id: string): Promise<LockedRow> {
		await tx.$executeRaw`SELECT set_config('lock_timeout', '5s', true)`;
		await tx.$queryRaw`SELECT id FROM "ArticleCandidate" WHERE id = ${id} FOR UPDATE`;
		const [row] = await tx.$queryRaw<LockedRow[]>`
			SELECT status, "generationToken", "formatFailureCount",
				"generationExpiresAt" > timezone('UTC',clock_timestamp()) AS live,
				timezone('UTC',clock_timestamp()) + interval '120 seconds' AS expiry
			FROM "ArticleCandidate" WHERE id = ${id}`;
		if (!row) throw new Error("Missing candidate.");
		return row;
	}

	/** Claims eligible work without holding a transaction across inference.
	 * @param id - Candidate ID.
	 * @returns Exclusive claim or null for skipped work.
	 */
	async claim(id: string): Promise<GenerationClaim | null> {
		return this.database.$transaction(async tx => {
			const row = await this.lock(tx, id);
			if (row.live || !eligible(row.status)) return null;
			const token = randomUUID();
			await tx.articleCandidate.update({ where: { id }, data: { generationToken: token, generationExpiresAt: row.expiry } });
			return { id, token, count: row.formatFailureCount };
		});
	}

	/** Applies a mutation only while this claim owns the locked row.
	 * @param claim - Expected token and committed failure count.
	 * @param change - Atomic update or lease renewal.
	 * @returns False when another owner or terminal result won.
	 */
	async change(claim: GenerationClaim, change: Change): Promise<boolean> {
		return this.database.$transaction(async tx => {
			const row = await this.lock(tx, claim.id);
			if (!eligible(row.status) || !row.live || row.generationToken !== claim.token) return false;
			if (row.formatFailureCount !== claim.count) throw new Error("Unexpected format count.");
			// The row lock serializes writers, but time can advance after the locked read.
			const updated = await tx.$executeRaw`
				UPDATE "ArticleCandidate"
				SET ${mutation(change, row)}, "updatedAt" = timezone('UTC', clock_timestamp())
				WHERE id = ${claim.id} AND "generationToken" = ${claim.token}
					AND "formatFailureCount" = ${claim.count} AND status IN ('QUEUED', 'FAILED')
					AND "generationExpiresAt" > timezone('UTC', clock_timestamp())`;
			return updated === 1;
		});
	}

	/** Lists only old eligible extraction work for reconciliation.
	 * @param before - Grace-period boundary excluding newly touched candidates.
	 * @returns Candidate IDs and legacy snapshot fields for compatible delivery.
	 */
	async getRecoverable(before: Date): Promise<RecoverableCandidate[]> {
		return this.database.articleCandidate.findMany({
			where: { status: { in: ["QUEUED", "FAILED"] }, updatedAt: { lte: before } },
			select: { id: true, rawArticle: { select: { content: true } } },
		});
	}

	/** Publishes recovery work while serializing against rejection/completion writes.
	 * @param candidateId - Candidate selected by an earlier recovery scan.
	 * @param publish - Fail-fast queue operation, called only under the eligible row lock.
	 * @returns Whether eligible work was published and its queued state committed.
	 * @throws When the transaction or queue handoff fails; database changes roll back.
	 */
	async recoverIfEligible(candidateId: string, publish: () => Promise<void>): Promise<boolean> {
		const startedAt = performance.now();
		return this.database.$transaction(async (tx): Promise<boolean> => {
			const candidate = await this.lock(tx, candidateId);
			if (candidate.live || !eligible(candidate.status)) return false;
			if (performance.now() - startedAt >= RECOVERY_TRANSACTION_TIMEOUT_MS - RECOVERY_HANDOFF_RESERVE_MS) {
				throw new Error(`Recovery deadline exhausted for candidate ${candidateId}.`);
			}
			await publish();
			await tx.articleCandidate.update({ where: { id: candidateId }, data: { status: "QUEUED" } });
			return true;
		}, { timeout: RECOVERY_TRANSACTION_TIMEOUT_MS });
	}

}
