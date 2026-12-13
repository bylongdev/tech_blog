/** Coordinates lease renewal with generation without overlapping heartbeat writes. */
import { MetaDataExtractingAgent } from "../../agents/extracting/meta-data-extracting.agent.js";
import { SummarySourceService, type GenerationClaim } from "@techblog/database/src/services/summary-source.service.js";
import type { GenerationResultDto, ReadySummaryInputDto } from "@techblog/shared";

const RENEW_MS = 30_000;

export class LeaseLostError extends Error {}

export class MetaDataExtractingService extends MetaDataExtractingAgent {
	/** Supplies the database owner of generation state.
	 * @param sources - Candidate lifecycle operations.
	 */
	constructor(protected readonly sources = new SummarySourceService()) {
		super();
	}

	/** Renews ownership throughout one provider call.
	 * @param claim - Active attempt.
	 * @param input - Committed verified body.
	 * @returns Provider output if ownership remained certain.
	 */
	protected async generate(claim: GenerationClaim, input: ReadySummaryInputDto): Promise<GenerationResultDto> {
		let live = await this.sources.change(claim, { status: "renew" });
		if (!live) throw new LeaseLostError();
		let pending: Promise<void> | undefined;
		const timer = setInterval(() => {
			if (pending || !live) return;
			pending = this.sources.change(claim, { status: "renew" })
				.then(ok => { live = ok; }, () => { live = false; })
				.finally(() => { pending = undefined; });
		}, RENEW_MS);
		try {
			return await this.extractMetaData(input);
		} finally {
			clearInterval(timer);
			await pending;
			if (!live) throw new LeaseLostError();
		}
	}
}
