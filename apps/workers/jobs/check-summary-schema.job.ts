/** Orchestrates durable local schema checks and non-overlapping recovery sweeps. */
import { SummarySchemaService, type Registration, type Validation } from "@techblog/database/src/services/summary-schema.service.js";
import { checkSavedPair } from "../utils/helpers/summary-schema.helper.js";

const SWEEP_MS = 60_000;
const PERMANENT = new Set(["P2000", "P2003", "P2004", "P2011", "P2021", "P2022", "P2025"]);

/** Classifies non-recoverable data or configuration errors without logging payloads.
 * @param error - Unknown storage failure.
 * @returns Whether retrying the same operation cannot help.
 */
function permanent(error: unknown): boolean {
	return error instanceof TypeError || error instanceof RangeError ||
		(error instanceof Error && "code" in error && PERMANENT.has(String(error.code)));
}

export class SchemaJob {
	private timer?: ReturnType<typeof setInterval>;
	private active?: Promise<void>;
	private cursor = "";

	/** Shares the application database service across checks.
	 * @param store - Durable schema service.
	 */
	constructor(private readonly store = new SummarySchemaService()) {}

	/** Starts bounded recovery without overlapping cycles.
	 * @returns Completion of the startup sweep.
	 */
	async start(): Promise<void> {
		if (this.timer) return;
		this.timer = setInterval(() => void this.sweep(), SWEEP_MS);
		await this.sweep();
	}

	/** Runs a single operator request or post-commit registration.
	 * @param candidateId - Exact candidate identity.
	 * @param explicit - True only for operator requests.
	 * @returns Completion of immediately due work.
	 */
	async request(candidateId: string, explicit = true): Promise<void> {
		const id = await this.register(candidateId, explicit);
		if (id) await this.validate(id);
	}

	/** Registers work without consuming a sweep's validation allowance.
	 * @param candidateId - Exact candidate identity.
	 * @param explicit - Whether an operator initiated the request.
	 * @returns Registered check ID if available.
	 */
	private async register(candidateId: string, explicit: boolean): Promise<string | null> {
		const claim = await this.store.claimRegistration(candidateId, explicit);
		if (!claim) return null;
		try {
			return await this.store.register(claim);
		} catch (error) {
			await this.failed(claim, error, "WRITE_FAILED");
			return null;
		}
	}

	/** Records a bounded diagnostic. A lost write is recovered by lease expiry.
	 * @param claim - Current reservation.
	 * @param error - Original error for local classification only.
	 * @param code - Safe stage failure.
	 * @returns Completion of failure handling.
	 */
	private async failed(claim: Registration | Validation, error: unknown, code: "READ_FAILED" | "WRITE_FAILED"): Promise<void> {
		console.warn("Schema %s candidate=%s attempt=%d %s", claim.stage, claim.candidateId, claim.attempts, code);
		await this.store.fail(claim, { code, permanent: permanent(error) });
	}

	/** Validates outside the claim transaction.
	 * @param id - Durable check ID.
	 * @returns Completion or no-op for an already claimed check.
	 */
	private async validate(id: string): Promise<void> {
		const claim = await this.store.claimCheck(id);
		if (!claim) return;
		let code: "READ_FAILED" | "WRITE_FAILED" = "READ_FAILED";
		try {
			const input = await this.store.input(claim);
			const decision = input ? checkSavedPair(input) : null;
			code = "WRITE_FAILED";
			await this.store.finish(claim, decision);
		} catch (error) {
			await this.failed(claim, error, code);
		}
	}

	/** Shares a running sweep between callers.
	 * @returns Active recovery pass.
	 */
	sweep(): Promise<void> {
		this.active ??= this.recover().catch(() => console.error("Schema discovery unavailable."))
			.finally(() => { this.active = undefined; });
		return this.active;
	}

	/** Isolates storage errors for each expired or due row.
	 * @returns Completion of a bounded recovery pass.
	 */
	private async recover(): Promise<void> {
		const { registrations, expired } = await this.store.due(this.cursor);
		for (const claim of expired) {
			try { await this.store.fail(claim, { code: "INTERRUPTED", permanent: false }); }
			catch { console.warn("Schema lease recovery failed candidate=%s", claim.candidateId); }
		}
		for (const id of registrations) {
			this.cursor = id;
			try { await this.register(id, false); }
			catch { console.warn("Schema registration unavailable candidate=%s", id); }
		}
		for (const id of await this.store.dueChecks()) {
			try { await this.validate(id); }
			catch { console.warn("Schema validation unavailable check=%s", id); }
		}
	}

	/** Stops scheduling before waiting for active recovery.
	 * @returns Completion of shutdown.
	 */
	async close(): Promise<void> {
		clearInterval(this.timer);
		this.timer = undefined;
		await this.active;
	}
}

export const schemaJob = new SchemaJob();
