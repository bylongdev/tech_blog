/** Owns committed summary-source reads, terminal rejection, and eligible queue-state transitions. */
import type { BodyRejectionReason } from "@techblog/shared";
import { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../client.js";

const SOURCE_SELECTION = {
	id: true, status: true, rejectionReason: true, rejectedAt: true,
	rawArticle: { select: { id: true, sourceId: true, title: true, link: true, content: true, bodySource: true } },
} satisfies Prisma.ArticleCandidateSelect;
const BODY_REASONS: ReadonlySet<string> = new Set(["MISSING_BODY", "UNVERIFIED_BODY", "EMPTY_BODY", "NAVIGATION_ONLY_BODY"]);
// Recovery's fail-fast Redis command deadline is shorter than this lock lifetime.
const RECOVERY_TRANSACTION_TIMEOUT_MS = 30_000;
const RECOVERY_LOCK_TIMEOUT_MS = 5_000;
// Reserve two five-second Redis attempts (including a NOSCRIPT reload) plus rollback margin.
const RECOVERY_HANDOFF_RESERVE_MS = 15_000;

export type SummarySourceCandidate = Prisma.ArticleCandidateGetPayload<{ select: typeof SOURCE_SELECTION }>;
type SummaryDatabase = Pick<typeof prisma, "articleCandidate" | "$transaction">;
type RecoverableCandidate = { id: string; rawArticle: { content: string | null } };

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

	/** Records a permanent input rejection without overwriting terminal/completed work.
	 * @param candidateId - Candidate receiving the rejection.
	 * @param reason - Stable shared body rejection code.
	 * @returns The persisted state after the conditional write or an already-handled state.
	 * @throws If rejection cannot be persisted or its resulting state is inconsistent.
	 */
	async reject(candidateId: string, reason: BodyRejectionReason): Promise<SummarySourceCandidate> {
		if (!BODY_REASONS.has(reason)) throw new Error("Unsupported body rejection reason.");
		await this.database.articleCandidate.updateMany({
			where: { id: candidateId, status: { in: ["QUEUED", "FAILED"] } },
			data: { status: "REJECTED", rejectionReason: reason, rejectedAt: new Date(), summary: null, tldr: Prisma.DbNull },
		});
		const candidate = await this.getForCandidate(candidateId);
		if (candidate.status === "REJECTED") {
			if (!candidate.rejectedAt || !candidate.rejectionReason || !BODY_REASONS.has(candidate.rejectionReason)) {
				throw new Error(`Invalid rejection state for candidate ${candidateId}.`);
			}
			return candidate;
		}
		if (candidate.status === "QUEUED" || candidate.status === "FAILED") throw new Error(`Rejection was not persisted for candidate ${candidateId}.`);
		return candidate;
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
			await tx.$executeRaw`SELECT set_config('lock_timeout', ${`${RECOVERY_LOCK_TIMEOUT_MS}ms`}, true)`;
			// SQL UPDATEs in rejection/completion acquire this same row lock automatically.
			const rows = await tx.$queryRaw<{ id: string; status: string }[]>`
				SELECT id, status FROM "ArticleCandidate" WHERE id = ${candidateId} FOR UPDATE`;
			const candidate = rows[0];
			if (!candidate) throw new Error(`Recovery candidate ${candidateId} was not found.`);
			if (candidate.status !== "QUEUED" && candidate.status !== "FAILED") return false;
			if (performance.now() - startedAt >= RECOVERY_TRANSACTION_TIMEOUT_MS - RECOVERY_HANDOFF_RESERVE_MS) {
				throw new Error(`Recovery deadline exhausted for candidate ${candidateId}.`);
			}
			await publish();
			await tx.articleCandidate.update({ where: { id: candidateId }, data: { status: "QUEUED" } });
			return true;
		}, { timeout: RECOVERY_TRANSACTION_TIMEOUT_MS });
	}

	/** Marks a handoff queued only while the candidate is still eligible.
	 * @param candidateId - Candidate whose delivery was just published.
	 * @returns Whether an eligible row was updated; terminal/completed states are preserved.
	 */
	async markQueuedIfEligible(candidateId: string): Promise<boolean> {
		return (await this.database.articleCandidate.updateMany({
			where: { id: candidateId, status: { in: ["QUEUED", "FAILED"] } }, data: { status: "QUEUED" },
		})).count === 1;
	}
}
