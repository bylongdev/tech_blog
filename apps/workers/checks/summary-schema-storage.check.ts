/** Exercises the real worker and CLI against disposable schema fixtures only. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { SchemaStatusDto, GeneratedArticleDto } from "@techblog/shared";

const execute = promisify(execFile);
const generated: GeneratedArticleDto = {
	status: "generated",
	summary: "synthetic-private",
	tldr: { headline: "test", context: "", points: [] },
	metadata: { category: "AI", class: "release", subCategory: null, event: null, entities: [], products: [] },
};

/** Invokes the same job executable as the two workspace commands.
 * @param mode - Operator action.
 * @param args - Candidate arguments.
 * @returns Parsed JSON from the final output line.
 */
async function cli(mode: string, ...args: string[]): Promise<SchemaStatusDto[]> {
	const script = fileURLToPath(new URL("../jobs/request-summary-schema.job.ts", import.meta.url));
	const { stdout } = await execute(process.execPath, ["--import", "tsx", script, mode, ...args], { timeout: 15000 });
	assert(!stdout.includes("synthetic-private"));
	return JSON.parse(stdout.trim().split("\n").at(-1)!);
}

/** Verifies suspension across real listener processes on the disposable Redis instance.
 * @param jobId - Synthetic waiting job identity.
 * @returns Completion after restoring queue pause state and removing the fixture.
 */
async function checkPausedQueue(jobId: string): Promise<void> {
	const { Queue } = await import("bullmq");
	const queue = new Queue("article-quality", {
		connection: { host: "127.0.0.1", port: 56396, password: process.env.REDIS_PASSWORD, maxRetriesPerRequest: 1,
			retryStrategy: () => null },
	});
	let restore = false;
	try {
		const paused = await queue.isPaused();
		if (!paused) {
			assert.equal(await queue.count(), 0, "Refuse to pause a populated queue");
			await queue.pause();
			restore = true;
		}
		const before = await queue.count();
		const waiting = await queue.add("assess", { assessmentId: jobId }, { jobId });
		try {
			for (let n = 0; n < 2; n++) {
				const { stdout } = await execute(process.execPath, ["--import", "tsx", "--input-type=module", "-e",
					'import { queueListener } from "./queues/queue-listener.ts"; await queueListener.start(); process.emit("SIGTERM");'],
					{ timeout: 15000, cwd: fileURLToPath(new URL("../", import.meta.url)) });
				assert.match(stdout, /Schema recovery started/);
				assert.equal(await queue.isPaused(), true);
				assert.equal(await queue.count(), before + 1);
				const retained = await queue.getJob(jobId);
				assert.equal(retained?.attemptsMade, 0);
				assert.equal(await retained?.getState(), "waiting");
			}
		} finally {
			await waiting.remove();
		}
	} finally {
		try {
			if (restore) await queue.resume();
		} finally {
			await queue.close();
		}
	}
}

/** Verifies manual and automatic paths without consuming real articles or contacting providers.
 * @returns Completion after fixture and listener cleanup.
 */
export async function checkStorage(): Promise<void> {
	const url = new URL(process.env.DATABASE_URL ?? "");
	assert.equal(url.protocol, "postgresql:");
	assert.equal(url.host, "127.0.0.1:55496");
	assert.equal(url.username, "schema006");
	assert.equal(url.search, "");
	assert.match(url.pathname, /^\/schema006(_upgrade)?$/);
	assert.equal(process.env.REDIS_HOST, "127.0.0.1");
	assert.equal(process.env.REDIS_PORT, "56396");
	assert.equal(process.env.WORKER_AI_ENABLED, "false");
	process.env.OPENAI_API_KEY = "disabled";
	const original = globalThis.fetch;
	let calls = 0;
	globalThis.fetch = async (): Promise<Response> => { calls++; throw new Error("HTTP disabled"); };
	const { prisma } = await import("@techblog/database/src/client.js");
	const { SummarySchemaService } = await import("@techblog/database/src/services/summary-schema.service.js");
	const { SummarySourceService } = await import("@techblog/database/src/services/summary-source.service.js");
	const { SchemaJob } = await import("../jobs/check-summary-schema.job.js");
	const service = new SummarySchemaService();
	const job = new SchemaJob(service);
	const sourceId = "schema-" + randomUUID();
	const candidate = prisma.articleCandidate;
	const checks = prisma.summarySchemaCheck;
	const past = new Date(0);
	/** Creates a single synthetic historical or queued input.
	 * @param queued - Whether to exercise generation.
	 * @returns Candidate ID.
	 */
	async function seed(queued = false): Promise<string> {
		const id = randomUUID();
		await prisma.rawArticle.create({ data: { id, sourceId, title: "sample", link: "https://example.invalid/" + id,
			ingestionIdentity: id, imageUrl: [] } });
		await candidate.create({ data: { id, rawArticleId: id, cleanedTitle: "sample", embeddingText: "sample",
			status: queued ? "QUEUED" : "EXTRACTED", ...(queued ? {} : { summary: generated.summary,
				tldr: { headline: "test", context: "", points: [] }, approvedAt: new Date() }) } });
		return id;
	}
	try {
		await prisma.source.create({ data: { id: sourceId, name: "Test", slug: sourceId, fetchType: "RSS" } });
		const id = await seed();
		const where = { id };
		const before = await candidate.findUniqueOrThrow({ where });
		await job.start();
		assert.equal(await checks.count({ where: { candidateId: id } }), 0);
		assert.equal(await service.readValid(id), null);
		const args = ["--candidate-id", id];
		await cli("request", ...args);
		let rows = await cli("status", ...args);
		for (let n = 0; n < 5 && rows[0]?.state !== "VALID"; n++) {
			await delay(100);
			await job.sweep();
			rows = await cli("status", ...args);
		}
		assert.equal(rows[0]?.state, "VALID");
		await cli("request", ...args);
		assert.equal((await cli("status", ...args)).length, 1);
		await assert.rejects(cli("request", ...args, ...args));
		await assert.rejects(cli("status", "--candidate-id", randomUUID()));
		await job.close();
		const first = await service.readValid(id);
		assert(first);
		const after = await candidate.findUniqueOrThrow({ where });
		for (const key of ["summary", "tldr", "status", "approvedAt", "updatedAt", "qualityRegistrationPending"] as const) {
			assert.deepEqual(after[key], before[key]);
		}
		const prior = await checks.findUniqueOrThrow({ where: { id: first.checkId } });
		await candidate.update({ where, data: { summary: null } });
		assert.equal(await service.readValid(id), null);
		await assert.rejects(prisma.$transaction(tx => service.requireCurrent(tx, id, first)), /PAIR_BLOCKED/);
		await job.request(id);
		assert.deepEqual(await service.forConsumer(id), { blocked: "PAIR_BLOCKED" });
		const invalid = await checks.findFirstOrThrow({ where: { candidateId: id, state: "INVALID" } });
		assert.equal(invalid.fieldPath, "summary");
		await job.request(id);
		await candidate.update({ where, data: { summary: before.summary } });
		await job.request(id);
		assert.equal((await checks.findUniqueOrThrow({ where: { id: prior.id } })).runId, prior.runId);
		await candidate.update({ where, data: { summary: null } });
		await job.request(id);
		assert.equal((await checks.findUniqueOrThrow({ where: { id: invalid.id } })).runId, invalid.runId);
		assert.equal((await service.status(id)).length, 2);
		await candidate.update({ where, data: { summary: before.summary } });
		await checks.update({ where: { id: prior.id }, data: { rulesVersion: "old" } });
		assert.equal(await service.readValid(id), null);
		await job.request(id);
		assert.notEqual((await checks.findUniqueOrThrow({ where: { id: prior.id } })).runId, prior.runId);

		const skipped = await seed(true);
		await job.request(skipped);
		assert.equal((await service.status(skipped))[0]?.state, "SKIPPED");
		const auto = await seed(true);
		const source = new SummarySourceService();
		const claim = await source.claim(auto);
		assert(claim);
		assert.equal(await source.change(claim, generated), true);
		assert.equal(await source.change(claim, generated), false);
		assert.equal(await prisma.qualityAssessment.count({ where: { candidateId: auto } }), 0);
		const autoWhere = { id: auto };
		for (let n = 1; n <= 3; n++) {
			const owner = await service.claimRegistration(auto);
			assert(owner);
			assert.equal(await service.claimRegistration(auto), null);
			await candidate.update({ where: autoWhere, data: { schemaExpiresAt: past } });
			await new SchemaJob().sweep();
			const row = await candidate.findUniqueOrThrow({ where: autoWhere });
			assert.equal(row.schemaAttempts, n);
			if (n < 3) await candidate.update({ where: autoWhere, data: { schemaDueAt: past } });
		}
		assert.equal((await service.status(auto))[0]?.state, "ERROR");
		assert.equal(await service.claimRegistration(auto), null);
		assert.equal(await service.readValid(auto), null);
		await job.request(auto);
		assert(await service.readValid(auto));

		const recovering = await seed();
		const registration = await service.claimRegistration(recovering, true);
		assert(registration);
		const checkId = await service.register(registration);
		assert(checkId);
		const target = { id: checkId };
		for (let n = 1; n <= 3; n++) {
			const owner = await service.claimCheck(checkId);
			assert(owner);
			assert.equal(await service.claimCheck(checkId), null);
			await checks.update({ where: target, data: { leaseExpiresAt: past } });
			await new SchemaJob().sweep();
			assert.equal(await service.finish(owner, { state: "VALID", reasonCode: null, fieldPath: null }), false);
			assert.equal((await checks.findUniqueOrThrow({ where: target })).attempts, n);
			if (n < 3) await checks.update({ where: target, data: { dueAt: past } });
		}
		assert.equal(await service.claimCheck(checkId), null);
		assert.equal((await service.status(recovering))[0]?.state, "ERROR");
		const exhausted = await candidate.findUniqueOrThrow({ where: { id: recovering } });
		await job.request(recovering);
		assert(await service.readValid(recovering));
		assert.equal((await candidate.findUniqueOrThrow({ where: { id: recovering } })).schemaRunId, exhausted.schemaRunId);

		// Force two failures in each stage without sleeping through backoff.
		const third = await seed();
		for (let i = 1; i <= 2; i++) {
			const reserved = await service.claimRegistration(third, i === 1);
			assert(reserved);
			await service.fail(reserved, { code: "WRITE_FAILED", permanent: false });
			assert.equal(await service.claimRegistration(third), null);
			await candidate.update({ where: { id: third }, data: { schemaDueAt: past } });
		}
		const last = await service.claimRegistration(third);
		assert.equal(last?.attempts, 3);
		const thirdId = await service.register(last!);
		assert(thirdId);
		for (let i = 1; i <= 2; i++) {
			const held = await service.claimCheck(thirdId);
			assert(held);
			await service.fail(held, { code: "READ_FAILED", permanent: false });
			assert.equal(await service.claimCheck(thirdId), null);
			await checks.update({ where: { id: thirdId }, data: { dueAt: past } });
		}
		const restart = new SchemaJob();
		await restart.sweep();
		assert.equal((await service.status(third))[0]?.attempts, 3);
		assert(await service.readValid(third));
		assert.equal((await checks.findUniqueOrThrow({ where: { id: invalid.id } })).attempts, 1);

		const changing = await seed();
		const token = await service.claimRegistration(changing, true);
		assert(token);
		const pending = await service.register(token);
		assert(pending);
		const held = await service.claimCheck(pending);
		assert(held);
		await candidate.update({ where: { id: changing }, data: { summary: "replacement" } });
		await job.request(changing);
		assert.equal(await service.finish(held, { state: "VALID", fieldPath: null, reasonCode: null }), false);
		assert.equal((await checks.findUniqueOrThrow({ where: { id: pending } })).reasonCode, "SUPERSEDED");
		await candidate.update({ where: { id: changing }, data: { summary: generated.summary } });
		await job.request(changing);
		assert(await service.readValid(changing));
		// Registration failures must not stop an unrelated pair or consume validation attempts.
		const broken = await seed();
		const healthy = await seed();
		const permanent = await seed();
		const queuePair = { schemaRegistrationPending: true, schemaRunId: randomUUID(), schemaDueAt: past };
		await candidate.updateMany({ where: { id: { in: [broken, healthy, permanent] } }, data: queuePair });
		class ReadFailureStore extends SummarySchemaService {
			/** Simulates a storage error after reservation.
			 * @param claim - Durable registration token.
			 * @returns The registered check for readable input.
			 */
			override async register(claim: import("@techblog/database/src/services/summary-schema.service.js").Registration): Promise<string | null> {
				if (claim.candidateId === broken) throw new Error("temporary");
				if (claim.candidateId === permanent) throw new TypeError("permanent");
				return super.register(claim);
			}
		}
		for (let n = 1; n <= 3; n++) {
			await new SchemaJob(new ReadFailureStore()).sweep();
			const [failed] = await service.status(broken);
			assert.equal(failed?.attempts, n);
			assert.equal(failed?.state, n === 3 ? "ERROR" : "RETRY_WAIT");
			if (n < 3) await candidate.update({ where: { id: broken }, data: { schemaDueAt: past } });
		}
		assert(await service.readValid(healthy));
		assert.equal((await service.status(permanent))[0]?.attempts, 1);
		assert.equal((await service.status(permanent))[0]?.state, "ERROR");
		assert.equal(await service.claimRegistration(broken), null);
		await job.request(broken);
		assert.equal((await service.status(broken))[0]?.attempts, 1);
		assert(await service.readValid(broken));

		// Restart with old rules in each unfinished state and an exhausted error.
		for (const state of ["PENDING", "RETRY_WAIT", "RUNNING", "ERROR"] as const) {
			const key = await seed();
			const reservation = await service.claimRegistration(key, true);
			assert(reservation);
			const checkId = await service.register(reservation);
			assert(checkId);
			const lease = state === "PENDING" ? null : await service.claimCheck(checkId);
			if (lease && state !== "RUNNING") await service.fail(lease, { code: "READ_FAILED", permanent: state === "ERROR" });
			const stale = await checks.update({ where: { id: checkId }, data: { rulesVersion: "legacy" } });
			assert.equal(stale.state, state);
			await new SchemaJob().sweep();
			const next = await checks.findUniqueOrThrow({ where: { id: checkId } });
			if (state === "ERROR") {
				assert.deepEqual(next, stale);
				continue;
			}
			assert.equal(next.state, "VALID");
			assert.equal(next.attempts, 1);
			assert.notEqual(next.runId, stale.runId);
			if (lease) assert.equal(await service.finish(lease, { state: "VALID", reasonCode: null, fieldPath: null }), false);
		}

		// A mixed backlog shares one validation allowance.
		const ids = Array.from({ length: 200 }, () => randomUUID());
		await prisma.rawArticle.createMany({ data: ids.map(id => ({ id, sourceId, title: "batch", imageUrl: [],
			link: "https://example.invalid/" + id, ingestionIdentity: id })) });
		await candidate.createMany({ data: ids.map((id, index) => ({
			id, rawArticleId: id, cleanedTitle: "batch", embeddingText: "batch", summary: generated.summary,
			tldr: { headline: "batch", points: [], context: "" }, status: "EXTRACTED" as const,
			...(index < 100 ? {} : { ...queuePair, schemaRunId: randomUUID() }),
		})) });
		const { hashSavedPair } = await import("@techblog/database/src/services/summary-schema-hash.helper.js");
		const { SUMMARY_SCHEMA_VERSION } = await import("@techblog/shared");
		const pairHash = hashSavedPair({ summary: generated.summary, tldr: { headline: "batch", points: [], context: "" } });
		await checks.createMany({ data: ids.slice(0, 100).map(candidateId => ({ candidateId, pairHash,
			rulesVersion: SUMMARY_SCHEMA_VERSION, state: "PENDING" as const, dueAt: past, runId: randomUUID() })) });
		await job.sweep();
		assert.equal(await checks.count({ where: { candidateId: { in: ids }, attempts: { gt: 0 } } }), 100);
		assert.equal(await checks.count({ where: { candidateId: { in: ids.slice(0, 100) }, state: "VALID" } }), 100);
		await job.sweep();
		assert.equal(await checks.count({ where: { candidateId: { in: ids }, state: "VALID" } }), 200);
		/** Checks the public worker gate without returning any pair fields.
		 * @param key - Fixture candidate ID.
		 * @param state - Expected current state.
		 * @returns Completion after confirming the blocked result.
		 */
		async function blocked(key: string, state: SchemaStatusDto["state"]): Promise<void> {
			assert.equal((await service.status(key)).find(row => row.current)?.state, state);
			assert.deepEqual(await service.forConsumer(key), { blocked: "PAIR_BLOCKED" });
		}
		await blocked(skipped, "SKIPPED");
		await blocked(permanent, "ERROR");
		const gate = await seed();
		const gateClaim = await service.claimRegistration(gate, true);
		assert(gateClaim);
		const gateCheck = await service.register(gateClaim);
		assert(gateCheck);
		await blocked(gate, "PENDING");
		const gateOwner = await service.claimCheck(gateCheck);
		assert(gateOwner);
		await blocked(gate, "RUNNING");
		await service.fail(gateOwner, { code: "READ_FAILED", permanent: false });
		await blocked(gate, "RETRY_WAIT");
		await checks.update({ where: { id: gateCheck }, data: { dueAt: past } });
		const gateRetry = await service.claimCheck(gateCheck);
		assert(gateRetry);
		await service.fail(gateRetry, { code: "READ_FAILED", permanent: true });
		await blocked(gate, "ERROR");

		// Abort the real generation transaction after its guarded UPDATE has succeeded.
		const rollback = await seed(true);
		const rollbackClaim = await source.claim(rollback);
		assert(rollbackClaim);
		const interrupted = new SummarySourceService(new Proxy(prisma, {
			get(target, prop, receiver) {
				if (prop !== "$transaction") return Reflect.get(target, prop, receiver);
				return (action: (tx: import("@techblog/database/generated/prisma/client.js").Prisma.TransactionClient) => Promise<boolean>) =>
					target.$transaction(async tx => {
						assert.equal(await action(tx), true);
						assert.equal((await tx.articleCandidate.findUniqueOrThrow({ where: { id: rollback } })).schemaRegistrationPending, true);
						throw new Error("Controlled generation rollback");
					});
			},
		}));
		await assert.rejects(interrupted.change(rollbackClaim, generated), /Controlled generation rollback/);
		const rolledBack = await candidate.findUniqueOrThrow({ where: { id: rollback } });
		assert.equal(rolledBack.schemaRegistrationPending, false);
		assert.equal(rolledBack.summary, null);

		const restartId = await seed(true);
		const restartClaim = await source.claim(restartId);
		assert(restartClaim);
		assert(await source.change(restartClaim, generated));
		const qualityCount = await prisma.qualityAssessment.count();
		await checkPausedQueue(sourceId);
		assert(await service.readValid(restartId));
		assert.equal(await prisma.qualityAssessment.count(), qualityCount);
		assert.equal((await candidate.findUniqueOrThrow({ where: { id: restartId } })).qualityRegistrationPending, false);
		assert.equal(await checks.count({ where: { candidateId: rollback } }), 0);
		assert.equal(calls, 0);
		console.log("Schema recovery, CLI, version history and gating passed");
	} finally {
		globalThis.fetch = original;
		await job.close();
		try {
			await candidate.deleteMany({ where: { rawArticle: { sourceId } } });
			await prisma.rawArticle.deleteMany({ where: { sourceId } });
			await prisma.source.deleteMany({ where: { id: sourceId } });
		} finally {
			await prisma.$disconnect();
		}
	}
}
