/** Consumes compatible extraction deliveries through the committed-body gate. */
import { Worker, type Job } from "bullmq";
import { redisConfig } from "../connection.js";
import { metaDataExtractingJob } from "../../jobs/meta-data-extracting.job.js";

/** Processes the legacy envelope without trusting its content snapshot.
 * @param job - BullMQ delivery; rawArticleId historically carries a candidate ID.
 * @returns Completion of extraction or a durable domain rejection.
 */
export async function processExtractionJob(job: Job): Promise<void> {
	if (job.name !== "meta_extracting") {
		console.warn("Unknown extraction job name.");
		return;
	}
	await metaDataExtractingJob.extract(job.data?.rawArticleId);
}

export const extractingWorker = new Worker(
	"extracting", processExtractionJob,
	{
		connection: redisConfig,
		concurrency: 2, // Adjust concurrency as needed
	},
);

console.log("Starting extracting listener...");
