/** Records source-level ingestion counts and safe failure details. */
import { prisma } from "@techblog/database/src/client.js";

type FetchLog = Awaited<ReturnType<typeof prisma.fetchLog.create>>;

export class FetchLogService {
	/** Creates an active fetch log.
	 * @param sourceId - Source being processed.
	 * @returns The starting log record.
	 */
	async start(sourceId: string): Promise<FetchLog> {
		return prisma.fetchLog.create({ data: { sourceId, status: "RUNNING", startedAt: new Date() } });
	}
	/** Records a completed fetch and distinguishes clean runs from runs with rejected items.
	 * @param id - Fetch log ID.
	 * @param counts - Entries considered and new records stored.
	 * @param reason - Optional safe explanation for a partial outcome.
	 * @returns The updated log record.
	 */
	async finish(id: string, counts: { itemsFound: number; itemsProcessed: number }, reason?: string): Promise<FetchLog> {
		return prisma.fetchLog.update({
			where: { id },
			data: {
				status: reason ? "PARTIAL" : "SUCCESS",
				finishedAt: new Date(),
				...counts,
				errorMessage: reason ?? null,
			},
		});
	}

	/** Records a source-level failure.
	 * @param id - Fetch log ID.
	 * @param reason - Safe description of the failed stage.
	 * @returns The updated log record.
	 */
	async failed(id: string, reason: string): Promise<FetchLog> {
		return prisma.fetchLog.update({
			where: { id },
			data: { status: "FAILED", finishedAt: new Date(), errorMessage: reason },
		});
	}
}
