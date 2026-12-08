/** Extracts metadata and updates the candidate's processing state. */
import { MetaDataExtractingService } from "../services/extracting/meta-data-extracting.service.js";
import { SummarySourceService } from "@techblog/database/src/services/summary-source.service.js";
import { prepareSummaryInput } from "../utils/helpers/prepare-summary-input.helper.js";

export class MetaDataExtractingJob extends MetaDataExtractingService {
	/** Wires source retrieval/rejection through the existing extraction service.
	 * @param sources - Database lifecycle collaborator.
	 */
	constructor(sources = new SummarySourceService()) {
		super(sources);
	}

	/** Processes one candidate using the existing extraction service.
	 * @param candidateId - Candidate that receives the extracted metadata.
	 * @returns A promise that resolves when the candidate is updated.
	 */
	async extract(candidateId: string): Promise<void> {
		if (typeof candidateId !== "string" || !/^[\w-]+$/.test(candidateId)) throw new Error("A valid extraction candidate ID is required.");
		let stage = "source-read";
		try {
			const candidate = await this.getSource(candidateId);
			if (candidate.status !== "QUEUED" && candidate.status !== "FAILED") {
				console.log(`Skipping extraction candidate=${candidateId} status=${candidate.status}.`);
				return;
			}
			stage = "body-validation";
			const article = candidate.rawArticle;
			const input = prepareSummaryInput({ title: article.title, link: article.link, body: article.content, bodySource: article.bodySource });
			if (input.status === "rejected") {
				stage = "rejection-write";
				const outcome = await this.rejectSource(candidateId, input.reason);
				stage = "rejection-log";
				if (outcome.status === "REJECTED") {
					console.warn(`Summary input rejected candidate=${candidateId} article=${article.id} source=${article.sourceId} reason=${outcome.rejectionReason}.`);
				} else {
					console.log(`Skipping extraction candidate=${candidateId} status=${outcome.status}.`);
				}
				return;
			}
			stage = "model";
			const data = await this.extractMetaData(input);
			stage = "output-write";
			await this.updateCandidate(candidateId, data);
			stage = "completion-write";
			await this.updateStatus(candidateId);
			console.log(`Metadata extraction completed candidate=${candidateId} source=${article.sourceId}.`);
		} catch {
			// Provider/Prisma exceptions can include source text or credentials; expose safe stage context.
			const message = `Metadata extraction failed candidate=${candidateId} stage=${stage}.`;
			console.error(message);
			throw new Error(message);
		}
	}
}

export const metaDataExtractingJob = new MetaDataExtractingJob();
