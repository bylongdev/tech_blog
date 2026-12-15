/** Registers quality work for one explicit candidate ID and publishes it if due. */
import { redisConfig } from "../queues/connection.js";
import { requireQualityAssessment, requireQualityAi } from "../config/quality-worker.config.js";

/** Validates a single exact candidate argument and reports its durable registration.
 * @param args - Arguments forwarded by the workspace script.
 * @returns Completion after releasing clients.
 */
async function request(args: string[]): Promise<void> {
	requireQualityAssessment();
	const [flag, id] = args[0] === "--" ? args.slice(1) : args;
	if ((args[0] === "--" ? args.length !== 3 : args.length !== 2) || flag !== "--candidate-id" || !/^[\w-]{1,128}$/.test(id ?? "")) {
		throw new Error("Usage: pnpm wk:quality:request --candidate-id <id>");
	}
	requireQualityAi();
	if (!redisConfig.host.trim() || !Number.isInteger(redisConfig.port) || redisConfig.port < 1 || redisConfig.port > 65535) {
		throw new Error("INVALID_REDIS_TARGET");
	}
	const { prisma } = await import("@techblog/database/src/client.js");
	try {
		const [{ QualityAssessmentService, QualityRequestError }, { qualityQueue }, { prepareQuality }] = await Promise.all([
			import("@techblog/database/src/services/quality-assessment.service.js"), import("../queues/quality.queue.js"), import("./assess-quality.job.js"),
		]);
		try {
			let row;
			try { row = await new QualityAssessmentService().register(id, "OPERATOR", prepareQuality); }
			catch (error) { throw new Error(error instanceof QualityRequestError ? error.message : "STORAGE_UNAVAILABLE"); }
			if (!row) throw new Error("CANDIDATE_NOT_FOUND");
			console.log(JSON.stringify({ assessmentId: row.id, state: row.state, reason: row.reasonCode }));
			if (row.state === "STALE") throw new Error("STALE_ASSESSMENT_CONFLICT");
			try { await qualityQueue.publishRegistered(row); }
			catch { throw new Error("QUEUE_UNAVAILABLE_PERSISTED_FOR_RECOVERY"); }
		} finally {
			await qualityQueue.close();
		}
	} finally {
		await prisma.$disconnect();
	}
}

try {
	await request(process.argv.slice(2));
} catch (error) {
	const safe = ["QUALITY_ASSESSMENT_PAUSED", "WORKER_AI_DISABLED", "OPENAI_API_KEY_REQUIRED", "WORKER_AI_ENABLED must be true or false.",
		"INVALID_REDIS_TARGET", "STALE_ASSESSMENT_CONFLICT", "INVALID_CANDIDATE_ID", "CANDIDATE_NOT_FOUND", "STORAGE_UNAVAILABLE", "QUEUE_UNAVAILABLE_PERSISTED_FOR_RECOVERY",
		"Usage: pnpm wk:quality:request --candidate-id <id>"];
	console.error(error instanceof Error && safe.includes(error.message) ? error.message : "QUALITY_REQUEST_FAILED");
	process.exitCode = 1;
}
