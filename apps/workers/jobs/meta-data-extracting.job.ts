/** Extracts metadata and updates the candidate's processing state. */
import { MetaDataExtractingService } from "../services/extracting/meta-data-extracting.service.js";

class MetaDataExtractingJob extends MetaDataExtractingService {
	constructor() {
		super();
	}

	/** Processes one candidate using the existing extraction service.
	 * @param candidateId - Candidate that receives the extracted metadata.
	 * @param input - Standardized article text.
	 * @returns A promise that resolves when the candidate is updated.
	 */
	async extract(candidateId: string, input: string): Promise<void> {
		console.log(
			`Starting metadata extraction for candidate ID: ${candidateId}`,
		);
		const data = await this.extractMetaData(input);

		await this.updateCandidate(candidateId, data);

		await this.updateStatus(candidateId); // Update the candidate status to "EXTRACTED" after successful metadata extraction

		console.log(
			`Metadata extraction completed for candidate ID: ${candidateId}\n`,
		);
	}
}

export const metaDataExtractingJob = new MetaDataExtractingJob();
