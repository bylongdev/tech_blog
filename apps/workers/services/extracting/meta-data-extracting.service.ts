/** Persists extracted article metadata and updates candidate status. */
import { MetaDataExtractingAgent } from "../../agents/extracting/meta-data-extracting.agent.js";
import { prisma } from "@techblog/database/src/client.js";
import { SummarySourceService, type SummarySourceCandidate } from "@techblog/database/src/services/summary-source.service.js";
import type { MetadataArticleDTO, BodyRejectionReason } from "@techblog/shared";

class MetaDataExtractingService extends MetaDataExtractingAgent {
	/** Wires the database-owned source and rejection lifecycle.
	 * @param sources - Committed-source/rejection collaborator.
	 */
	constructor(private readonly sources = new SummarySourceService()) {
		super();
	}

	/** Retrieves the current candidate and its committed article source.
	 * @param candidateId - Candidate carried by the extraction delivery.
	 * @returns Narrow source projection and current processing state.
	 */
	async getSource(candidateId: string): Promise<SummarySourceCandidate> {
		return this.sources.getForCandidate(candidateId);
	}

	/** Delegates terminal rejection without placing new database logic in the worker.
	 * @param candidateId - Invalid candidate.
	 * @param reason - Shared body rejection code.
	 * @returns The durable or already-terminal candidate state.
	 */
	async rejectSource(candidateId: string, reason: BodyRejectionReason): Promise<SummarySourceCandidate> {
		return this.sources.reject(candidateId, reason);
	}

	/** Saves the extracted metadata, summary, and TL;DR in one update.
	 * @param candidateId - Candidate receiving the extraction result.
	 * @param data - Structured metadata returned by the extraction agent.
	 * @returns A promise that resolves when the candidate is updated.
	 */
	async updateCandidate(candidateId: string, data: MetadataArticleDTO): Promise<void> {
		if (!data) {
			throw new Error("No data provided for candidate update.");
		}

		const updated = await prisma.articleCandidate.updateMany({
			where: { id: candidateId, status: { in: ["QUEUED", "FAILED"] } },
			data: {
				category: data.category || null,
				subCategory: data.subCategory || null,
				class: data.class || null,
				entities: data.entities || [],
				products: data.products || [],
				event: data.event || null,
				summary: data.summary || null,
				tldr: data.tldr,
			},
		});
		if (updated.count !== 1) throw new Error(`Candidate ${candidateId} is no longer eligible for metadata persistence.`);

		console.log(`Candidate ${candidateId} updated successfully.`);
	}

	/** Marks successful extraction only while its candidate remains eligible.
	 * @param candidateId - Candidate whose output was successfully persisted.
	 * @returns Completion of the conditional successful transition.
	 */
	async updateStatus(candidateId: string): Promise<void> {
		if (!candidateId) {
			throw new Error("Candidate ID is required to update status.");
		}

		console.log(`Updating status for candidate ${candidateId}.`);

		// Update the candidate status to "EXTRACTED" after successful metadata extraction
		const updated = await prisma.articleCandidate.updateMany({
			where: { id: candidateId, status: { in: ["QUEUED", "FAILED"] } },
			data: { status: "EXTRACTED" },
		});
		if (updated.count !== 1) throw new Error(`Candidate ${candidateId} is no longer eligible for extraction completion.`);

		console.log(`Candidate status updated to "EXTRACTED".`);
	}
}

export { MetaDataExtractingService };
