/** Runs production quality handlers against an explicitly isolated test database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { GeneratedArticleDto, GenerationResultDto, QualityResult } from "@techblog/shared";
import type { Prisma } from "@techblog/database/generated/prisma/client.js";
import type { QualityDispatch } from "@techblog/database/src/services/quality-assessment.service.js";
import { QualityFormatError } from "../agents/quality/quality-result.validator.js";

const freshPair: GeneratedArticleDto = {
	status: "generated",
	metadata: { category: "AI", class: "release", subCategory: null, event: null, entities: [], products: [] },
	summary: "Northwind proposed a release.",
	tldr: { headline: "Northwind proposed a release.", context: "", points: [] },
};
const score = { accuracy: 100, coverage: 100, relevance: 100, clarity: 100, conciseness: 100, language: 100 };
const passed: QualityResult = {
	summary: score, tldr: score, summaryTotal: 10000, tldrTotal: 10000, outcome: "PASSED", findings: [], languageStatus: "MATCH",
};
const failed: QualityResult = {
	...passed, outcome: "FAILED", findings: [{
		target: "summary", field: "summary", relatedField: null, code: "INVENTED_CLAIM", reason: "The draft adds an unsupported detail.",
		evidence: [], absentSupport: "The source does not provide a launch date.",
	}],
};

/** Validates test isolation before loading any database or worker integration.
 * @returns Completion of the controlled persistence and recovery assertions.
 */
export async function checkQualityStorage(): Promise<void> {
	const url = new URL(process.env.DATABASE_URL ?? "");
	assert.equal(url.protocol, "postgresql:");
	assert.equal(url.hostname, "127.0.0.1");
	assert(["55486", "55487"].includes(url.port));
	assert.match(url.pathname, /^\/quality006_(fresh|upgrade)$/);
	assert.equal(url.username, "quality006");
	assert.equal(process.env.QUALITY_TEST_DISPOSABLE, "confirmed");
	process.env.OPENAI_API_KEY = "test-only-quality006";
	process.env.WORKER_AI_ENABLED = "true";
	const originalFetch = globalThis.fetch;
	globalThis.fetch = async (): Promise<Response> => { throw new Error("Live HTTP is disabled for controlled quality checks."); };

	const [{ prisma }, { QualityAssessmentService, QualityRequestError }, { MetaDataExtractingJob }, { AssessQualityJob, prepareQuality },
		{ OpenAIClient, ModelOutputError }, { hashQualityInput }, { SummarySourceService }, { QualityWorker }] = await Promise.all([
		import("@techblog/database/src/client.js"),
		import("@techblog/database/src/services/quality-assessment.service.js"),
		import("../jobs/meta-data-extracting.job.js"),
		import("../jobs/assess-quality.job.js"),
		import("../agents/lib/openai/openai.client.js"),
		import("@techblog/database/src/services/quality-input-hash.helper.js"),
		import("@techblog/database/src/services/summary-source.service.js"),
		import("../queues/workers/quality.worker.js"),
	]);
	const prefix = `quality006-${randomUUID()}`;
	const store = new QualityAssessmentService();
	try {
		const [{ current_database: database }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
		if (database === "postgres" && process.env.QUALITY_TEST_EMBEDDED === "true") {
			const [marker] = await prisma.$queryRaw<{ label: string }[]>`SELECT label FROM quality006_disposable LIMIT 1`;
			assert.equal(marker?.label, "quality006-embedded");
		} else {
			assert.equal(database, url.pathname.slice(1));
		}

		await prisma.source.create({ data: { id: prefix, name: "Controlled source", slug: prefix, fetchType: "RSS" } });

		/** Creates a committed candidate without triggering public ingestion.
		 * @param suffix - Synthetic fixture name.
		 * @param historical - Whether the candidate already holds an approved pair.
		 * @returns Candidate ID.
		 */
		const candidate = async (suffix: string, historical = false): Promise<string> => {
			const raw = await prisma.rawArticle.create({ data: {
				sourceId: prefix, title: "Northwind release", link: `https://example.test/${suffix}`, ingestionIdentity: suffix,
				bodySource: "ATOM_CONTENT", content: "Northwind proposed a release.", imageUrl: [],
			} });
			const row = await prisma.articleCandidate.create({ data: {
				id: `${prefix}-${suffix}`, rawArticleId: raw.id, cleanedTitle: raw.title, embeddingText: "", entities: [], products: [],
				...(historical ? { summary: freshPair.summary, tldr: freshPair.tldr, status: "EXTRACTED", approvedAt: new Date("2026-01-01") } : {}),
			} });
			return row.id;
		};

		/** Moves guarded test work past a due or lease timestamp without waiting in real time.
		 * @param id - Synthetic assessment identity.
		 * @param lease - Whether to move a live lease instead of a due time.
		 * @returns Completion of the test mutation.
		 */
		const movePast = async (id: string, lease = false): Promise<void> => {
			if (lease) await prisma.$executeRaw`UPDATE "QualityAssessment" SET "leaseExpiresAt" = timestamp '2000-01-01' WHERE id = ${id}`;
			else await prisma.$executeRaw`UPDATE "QualityAssessment" SET "nextAttemptAt" = timestamp '2000-01-01' WHERE id = ${id}`;
		};

		const historicalId = await candidate("historical", true);
		const original = await prisma.articleCandidate.findUniqueOrThrow({ where: { id: historicalId }, include: { rawArticle: true } });
		assert.deepEqual(await store.flagged(prefix), []);
		assert.equal(await store.register(historicalId, "AUTO", prepareQuality), null);
		assert.equal(await store.current(historicalId), null);
		await assert.rejects(store.register(`${prefix}-missing`, "OPERATOR", prepareQuality), QualityRequestError);
		const history = await store.register(historicalId, "OPERATOR", prepareQuality);
		assert(history);
		const same = await store.register(historicalId, "OPERATOR", prepareQuality);
		assert.equal(history.id, same?.id);
		let paid = 0;
		const captured: QualityDispatch[] = [];
		const queue = { async publish(delivery: QualityDispatch): Promise<void> { captured.push(delivery); } };
		const runner = new AssessQualityJob(store, async () => { paid++; return passed; }, queue);
		await runner.run(history.id);
		await new AssessQualityJob(store, async () => { assert.fail("Duplicate delivery called evaluator"); }, queue).run(history.id);
		assert.equal(paid, 1);
		assert.equal((await store.current(historicalId))?.outcome, "PASSED");
		assert.deepEqual(await prisma.articleCandidate.findUniqueOrThrow({ where: { id: historicalId }, include: { rawArticle: true } }), original);

		let generations = 0;
		class InterruptedRegistration extends MetaDataExtractingJob {
			/** Simulates one successful generation. @returns Controlled pair. */
			protected override async generate(): Promise<GenerationResultDto> { generations++; return freshPair; }
			/** Simulates a post-commit registration interruption. @returns Rejected handoff. */
			protected override async registerSchema(): Promise<void> { throw new Error("Controlled registration interruption"); }
		}
		const automaticId = await candidate("automatic");
		const interrupted = new InterruptedRegistration();
		await interrupted.extract(automaticId);
		await interrupted.extract(automaticId);
		assert.equal(generations, 1);
		assert(!(await store.flagged(prefix)).includes(automaticId));
		// Simulate a registration flag left by a pre-cutover generation.
		await prisma.articleCandidate.update({ where: { id: automaticId }, data: { qualityRegistrationPending: true } });
		assert((await store.flagged(prefix)).includes(automaticId));
		assert.equal(await store.current(automaticId), null);
		const recovery = new QualityAssessmentService();
		const recoveredRows = await Promise.all([
			recovery.register(automaticId, "AUTO", prepareQuality),
			store.register(automaticId, "AUTO", prepareQuality),
		]);
		const recovered = recoveredRows.find(row => row !== null);
		assert.equal(recoveredRows.filter(row => row !== null).length, 1);
		assert(recovered);
		assert.equal(await store.register(automaticId, "AUTO", prepareQuality), null);
		assert.equal(await prisma.qualityAssessment.count({ where: { candidateId: automaticId } }), 1);
		assert(!(await recovery.flagged(prefix)).includes(automaticId));

		const claim = await store.reserve(recovered.id, prepareQuality);
		assert(claim);
		assert.equal(await store.reserve(recovered.id, prepareQuality), null);
		assert.equal(claim.attempt, 1);
		await prisma.articleCandidate.update({ where: { id: automaticId }, data: { summary: "A replacement pair.", qualityRegistrationPending: true } });
		assert.equal(await store.finish(claim, { result: passed }), false);
		assert.equal((await prisma.qualityAssessment.findUniqueOrThrow({ where: { id: recovered.id } })).state, "STALE");
		assert((await store.flagged(prefix)).includes(automaticId));
		const replacement = await store.register(automaticId, "AUTO", prepareQuality);
		assert(replacement);
		assert.notEqual(replacement.id, recovered.id);
		await runner.run(replacement.id);
		assert.equal((await store.current(automaticId))?.outcome, "PASSED");
		assert.equal(generations, 1);

		const skipId = await candidate("skip", true);
		await prisma.rawArticle.update({ where: { id: (await prisma.articleCandidate.findUniqueOrThrow({ where: { id: skipId } })).rawArticleId },
			data: { bodySource: null } });
		const skip = await store.register(skipId, "OPERATOR", prepareQuality);
		assert(skip);
		await runner.run(skip.id);
		const skipped = await store.current(skipId);
		assert.deepEqual([skipped?.state, skipped?.attempts, skipped?.reasonCode], ["SKIPPED", 0, "MISSING_EVIDENCE"]);

		const scenarios = [
			{ name: "third-failed", errors: [new OpenAIClient.APIConnectionTimeoutError(), new QualityFormatError()], result: failed, calls: 3, state: "COMPLETED", reason: null },
			{ name: "exhausted", errors: [new QualityFormatError(), new QualityFormatError(), new QualityFormatError()], result: passed, calls: 3, state: "ERROR", reason: "INVALID_FORMAT" },
			{ name: "refusal", errors: [new ModelOutputError("MODEL_REFUSAL")], result: passed, calls: 1, state: "ERROR", reason: "REFUSAL" },
		];
		for (const scenario of scenarios) {
			const id = await candidate(scenario.name, true);
			const row = await store.register(id, "OPERATOR", prepareQuality);
			assert(row);
			let calls = 0;
			for (let delivery = 1; delivery <= 4; delivery++) {
				await new AssessQualityJob(new QualityAssessmentService(), async () => {
					const error = scenario.errors[calls++];
					if (error) throw error;
					return scenario.result;
				}, queue).run(row.id);
				const current = await store.current(id);
				if (current?.state === "RETRY_WAIT") {
					assert(current.nextAttemptAt);
					const postpone = current.nextAttemptAt.getTime() - Date.now();
					assert(postpone >= (delivery === 1 ? 4_000 : 29_000));
					await movePast(row.id);
				}
			}
			const current = await store.current(id);
			assert.deepEqual([calls, current?.attempts, current?.state, current?.reasonCode],
				[scenario.calls, scenario.calls, scenario.state, scenario.reason]);
			assert.equal(current?.outcome, scenario.state === "COMPLETED" ? "FAILED" : null);
		}
		assert.equal(captured.length, 4);

		const missedId = await candidate("redis-loss", true);
		const missed = await store.register(missedId, "OPERATOR", prepareQuality);
		assert(missed);
		assert((await store.due()).some(item => item.id === missed.id));
		await store.backOff(missed);
		assert(!(await store.due()).some(item => item.id === missed.id));
		await movePast(missed.id);
		assert((await new QualityAssessmentService().due()).some(item => item.id === missed.id));

		const unknownId = await candidate("unknown", true);
		const unknown = await store.register(unknownId, "OPERATOR", prepareQuality);
		assert(unknown);
		const unknownClaim = await store.reserve(unknown.id, prepareQuality);
		assert(unknownClaim);
		await movePast(unknown.id, true);
		assert.equal(await store.finish(unknownClaim, { result: passed }), false);
		assert(await store.expire() > 0);
		assert.equal(await store.reserve(unknown.id, prepareQuality), null);
		const uncertain = await store.current(unknownId);
		assert.deepEqual([uncertain?.state, uncertain?.reasonCode, uncertain?.result], ["ERROR", "UNKNOWN_COMPLETION", null]);

		const republished: string[] = [];
		let redisAvailable = false;
		const sweeper = new QualityWorker(store, {
			async publish(delivery): Promise<void> {
				if (!redisAvailable) throw new Error("Controlled Redis outage");
				republished.push(delivery.id);
			},
			async close(): Promise<void> {},
		});
		await sweeper.recover();
		assert(!(await store.due()).some(item => item.id === missed.id));
		await movePast(missed.id);
		redisAvailable = true;
		await sweeper.recover();
		assert(republished.includes(missed.id));

		const rollbackId = await candidate("rollback");
		let rollback = false;
		const rollbackDb = new Proxy(prisma, {
			get(target, key, receiver) {
				if (key !== "$transaction") return Reflect.get(target, key, receiver);
				return (callback: (tx: Prisma.TransactionClient) => Promise<unknown>) =>
					target.$transaction(async tx => {
						const result = await callback(tx);
						if (rollback) throw new Error("Controlled generation rollback");
						return result;
					});
			},
		});
		const source = new SummarySourceService(rollbackDb);
		const generationClaim = await source.claim(rollbackId);
		assert(generationClaim);
		rollback = true;
		await assert.rejects(source.change(generationClaim, freshPair), /Controlled generation rollback/);
		rollback = false;
		const uncommitted = await prisma.articleCandidate.findUniqueOrThrow({ where: { id: rollbackId } });
		assert.deepEqual([uncommitted.summary, uncommitted.qualityRegistrationPending], [null, false]);
		await source.change(generationClaim, { status: "release" });

		const acknowledgementId = await candidate("acknowledgement", true);
		const acknowledgement = await store.register(acknowledgementId, "OPERATOR", prepareQuality);
		assert(acknowledgement);
		const acknowledgementClaim = await store.reserve(acknowledgement.id, prepareQuality);
		assert(acknowledgementClaim);
		let lost = false;
		const interruptions = new Proxy(prisma, {
			get(target, key, receiver) {
				if (key !== "$transaction") return Reflect.get(target, key, receiver);
				return async (callback: Parameters<typeof prisma.$transaction>[0]) => {
					const value = await target.$transaction(callback);
					if (lost) return value;
					lost = true;
					throw new Error("Controlled lost commit acknowledgement");
				};
			},
		});
		assert.equal(await new QualityAssessmentService(interruptions).finish(acknowledgementClaim, { result: passed }), true);
		assert(lost);
		assert.equal((await store.current(acknowledgementId))?.outcome, "PASSED");

		const storageFailureId = await candidate("save-unavailable", true);
		const storageFailure = await store.register(storageFailureId, "OPERATOR", prepareQuality);
		assert(storageFailure);
		class UnavailableWrite extends QualityAssessmentService {
			/** Simulates a failed result save. @returns Rejected persistence attempt. */
			override async finish(): Promise<boolean> { throw new Error("Controlled result write failure"); }
		}
		let saveCalls = 0;
		const lostSave = new AssessQualityJob(new UnavailableWrite(), async () => { saveCalls++; return passed; }, queue);
		await lostSave.run(storageFailure.id);
		await lostSave.run(storageFailure.id);
		await movePast(storageFailure.id, true);
		await store.expire();
		await lostSave.run(storageFailure.id);
		assert.equal(saveCalls, 1);
		assert.equal((await store.current(storageFailureId))?.outcome, null);
		assert.equal((await store.current(storageFailureId))?.reasonCode, "UNKNOWN_COMPLETION");

		const snapshot = { rawArticle: original.rawArticle, summary: original.summary, tldr: original.tldr };
		assert.equal(hashQualityInput(snapshot), hashQualityInput({ ...snapshot, tldr: { context: "", points: [], headline: freshPair.tldr.headline } }));
		assert.notEqual(hashQualityInput(snapshot), hashQualityInput({ ...snapshot, rawArticle: { ...original.rawArticle, bodySource: null } }));
		assert.notEqual(hashQualityInput({ ...snapshot, tldr: { points: [null, 1] } }), hashQualityInput({ ...snapshot, tldr: { points: [1, null] } }));
		console.log("Controlled database checks passed (004 commit, unchanged approval/source, durable retries, stale/duplicate handling and recovery).");
		console.log(`Synthetic historical candidate for optional CLI replay: ${await candidate("manual-replay", true)}`);
	} finally {
		globalThis.fetch = originalFetch;
		await prisma.$disconnect();
	}
}
