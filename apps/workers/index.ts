/** Runs RSS ingestion cycles and starts the optional AI workers. */
import { registerSources } from "./jobs/register-sources.job.js";
import { fetchSources } from "./jobs/fetch-sources.job.js";

const CYCLE_DELAY_MS = 5 * 60 * 1000;
const aiSetting = process.env.WORKER_AI_ENABLED ?? "true";
if (aiSetting !== "true" && aiSetting !== "false") {
	throw new Error("WORKER_AI_ENABLED must be true or false.");
}
const aiEnabled = aiSetting === "true";

if (aiEnabled) {
	const { queueListener } = await import("./queues/queue-listener.js");
	await queueListener.start();
}

/** Runs one worker cycle and schedules its successor after completion.
 * @returns A promise that resolves after the next cycle is scheduled.
 */
async function run(): Promise<void> {
	console.log(`Worker cycle started at ${new Date().toISOString()}.`);
	try {
		await registerSources();
		await fetchSources(aiEnabled);
		if (aiEnabled) {
			const { requeueStuckCandidates } = await import("./jobs/requeue-stuck-candidates.job.js");
			await requeueStuckCandidates();
		}
	} catch {
		console.error("Worker cycle failed while registering sources, running RSS ingestion, or requeueing candidates.");
	} finally {
		console.log(`Worker cycle finished at ${new Date().toISOString()}.`);
		setTimeout(run, CYCLE_DELAY_MS);
	}
}

void run();
