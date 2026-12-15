/** Builds numbered source passages and retains their exact locations in the verified text. */
import type { QualityInput, QualityReference } from "@techblog/shared";

const SENTENCES = new Intl.Segmenter(undefined, { granularity: "sentence" });
type BodyPassage = { id: number; text: string };
export type QualitySource = { body: BodyPassage[]; references: QualityReference[] };

/** Numbers the source passages without rewriting or omitting the body.
 * @param input - Verified article with its original title and body.
 * @returns Numbered body text and the matching source offsets, with the title at index zero.
 */
export function qualitySource(input: QualityInput): QualitySource {
	const body: BodyPassage[] = [];
	const references: QualityReference[] = [{ source: "title", start: 0, end: input.title.length }];
	for (const { segment, index } of SENTENCES.segment(input.body)) {
		body.push({ id: references.length, text: segment });
		references.push({ source: "body", start: index, end: index + segment.length });
	}
	return { body, references };
}
