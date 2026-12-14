/** Forwards public browsing to the configured backend without session data. */

/** Load a fresh public page with the original query parameters.
 * @param request - Incoming list request.
 * @returns The backend status and JSON result.
 */
export async function GET(request: Request): Promise<Response> {
	const origin = process.env.SERVER_API_URL;
	if (!origin) throw new Error("SERVER_API_URL is required.");
	const url = new URL("/api/v2/articles", origin);
	url.search = new URL(request.url).search;
	const response = await fetch(url, {
		cache: "no-store",
		headers: { Category: request.headers.get("Category") ?? "all" },
	});
	return Response.json(await response.json(), {
		status: response.status,
		headers: { "Cache-Control": "no-store" },
	});
}
