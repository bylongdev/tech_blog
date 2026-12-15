/** Requests one pair check or reads history without starting the AI workers. */
process.env.DOTENV_CONFIG_QUIET = "true";

/** Parses an exact single candidate request and emits safe JSON.
 * @param args - Mode followed by one candidate ID flag.
 * @returns Completion after database disconnect.
 */
async function main(args: string[]): Promise<void> {
	const [mode, ...rest] = args;
	const flags = rest[0] === "--" ? rest.slice(1) : rest;
	const id = flags[1];
	if ((mode !== "request" && mode !== "status") || flags.length !== 2 || flags[0] !== "--candidate-id"
		|| !id || !/^[\w-]{1,128}$/.test(id)) throw new Error("INVALID_ARGUMENTS");
	const { prisma } = await import("@techblog/database/src/client.js");
	try {
		const { SummarySchemaService } = await import("@techblog/database/src/services/summary-schema.service.js");
		const service = new SummarySchemaService();
		if (mode === "request") {
			const { SchemaJob } = await import("./check-summary-schema.job.js");
			await new SchemaJob(service).request(id);
		}
		const rows = await service.status(id);
		console.log(JSON.stringify(rows));
		if (mode === "request" && rows.some(row => row.current && row.state === "ERROR")) process.exitCode = 1;
	} finally {
		await prisma.$disconnect();
	}
}

try {
	await main(process.argv.slice(2));
} catch (error) {
	const message = error instanceof Error ? error.message : "";
	const code = message === "INVALID_ARGUMENTS" || message === "CANDIDATE_NOT_FOUND" ? message
		: error instanceof Error && "code" in error && error.code === "P2025" ? "CANDIDATE_NOT_FOUND" : "STORAGE_UNAVAILABLE";
	console.error(JSON.stringify({ state: "ERROR", reasonCode: code }));
	process.exitCode = 1;
}
