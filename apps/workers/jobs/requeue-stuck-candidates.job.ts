/** Reconciles eligible extraction work without reviving terminal or completed candidates. */
import { SummarySourceService } from "@techblog/database/src/services/summary-source.service.js";
import { QueueProducer } from "../queues/producer.queue.js";

// A candidate is only "stuck" if it hasn't been touched recently - this avoids
// racing with a push that is still in flight for the current fetch cycle.
const GRACE_PERIOD_MS = 2 * 60 * 1000; // 2 minutes

/*
 * Reconciles ArticleCandidate rows against BullMQ: a candidate with status
 * QUEUED must have a real job in the "extracting" queue, and a FAILED
 * candidate that never made it into the queue should be retried. Both cases
 * are repaired the same way - re-add the job with the same deterministic
 * jobId (extract-<candidateId>) only if it's missing, so we never create a
 * duplicate job for a candidate that is already waiting/active/delayed.
 *
 * This only covers the extracting stage (raw article -> metadata extraction),
 * which is where candidates are created via RawArticleService.bulkSave.
 */
/** Repairs old eligible handoffs through database-owned conditional state operations.
 * @param sources - Source/recovery lifecycle collaborator.
 * @returns Completion of reconciliation and producer cleanup.
 */
async function requeueStuckCandidates(sources = new SummarySourceService()): Promise<void> {
	const candidates = await sources.getRecoverable(new Date(Date.now() - GRACE_PERIOD_MS));

	if (!candidates.length) {
		return;
	}

	let queueProducer = new QueueProducer("extracting", true);

	try {
		for (const candidate of candidates) {
			const jobId = `extract-${candidate.id}`;

			try {
				const existingJob = await queueProducer.getJob(jobId);

				if (existingJob) {
					// A job is already waiting/active/delayed for this candidate - the
					// previous QUEUED push succeeded, nothing to repair here.
					continue;
				}

				const recovered = await sources.recoverIfEligible(candidate.id, async (): Promise<void> => {
					await queueProducer.add(
						"meta_extracting",
						{
							rawArticleId: candidate.id,
							content: candidate.rawArticle?.content || "",
						},
						jobId,
					);
				});
				if (!recovered) continue;

				console.log(`Re-queued stuck candidate ${candidate.id} (jobId: ${jobId})`);
			} catch {
				console.error(
					`Failed to re-queue candidate=${candidate.id} stage=queue-handoff.`,
				);
				// Failed recovery publication disconnects to cancel deferred Redis commands.
				// Give independent candidates a fresh connection instead of reusing it.
				await queueProducer.close();
				queueProducer = new QueueProducer("extracting", true);
			}
		}
	} finally {
		await queueProducer.close();
	}
}

export { requeueStuckCandidates };
