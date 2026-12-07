/** Downloads bounded image responses from validated public network destinations. */
import { lookup } from "node:dns/promises";
import { once } from "node:events";
import { request as httpRequest, type IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { IMAGE_LIMITS } from "../config/image-worker.config.js";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const EXTRA_SPECIAL_NETWORKS = new BlockList();
EXTRA_SPECIAL_NETWORKS.addSubnet("192.0.0.0", 24, "ipv4");
EXTRA_SPECIAL_NETWORKS.addSubnet("192.88.99.0", 24, "ipv4");
EXTRA_SPECIAL_NETWORKS.addSubnet("2001::", 23, "ipv6");
EXTRA_SPECIAL_NETWORKS.addSubnet("3fff::", 20, "ipv6");
const GLOBAL_IPV6 = new BlockList();
GLOBAL_IPV6.addSubnet("2000::", 3, "ipv6");

type ResolveAddresses = (hostname: string) => Promise<string[]>;
type RequestImage = (url: URL, address: string, signal: AbortSignal) => Promise<IncomingMessage>;

export class ImageDownloadError extends Error {
	/** Supplies a safe diagnostic code and retry classification.
	 * @param code - A constant or an HTTP-status-derived diagnostic code.
	 * @param retryable - Whether another attempt may recover.
	 */
	constructor(public readonly code: string, public readonly retryable: boolean) {
		super(code);
	}
}

/** Resolves every address before selecting an outbound destination.
 * @param hostname - Parsed image URL hostname.
 * @returns Candidate IPv4 and IPv6 addresses.
 */
async function resolveAddresses(hostname: string): Promise<string[]> {
	if (isIP(hostname)) return [hostname];
	const addresses = await lookup(hostname, { all: true });
	return addresses.map((entry) => entry.address);
}

/** Returns a normalized address that can be reached publicly.
 * @param value - DNS answer or literal destination.
 * @returns Canonical address if the network policy permits it.
 */
function publicAddress(value: string): string | undefined {
	if (value.includes("%") || !ipaddr.isValid(value)) return undefined;
	const parsed = ipaddr.process(value);
	if (parsed.range() !== "unicast") return undefined;
	const address = parsed.toString();
	const family = parsed.kind();
	if (EXTRA_SPECIAL_NETWORKS.check(address, family)) return undefined;
	if (family === "ipv6" && !GLOBAL_IPV6.check(address, family)) return undefined;
	return address;
}

/** Connects to the checked address while retaining the URL hostname for HTTP and TLS.
 * @param url - Validated request URL.
 * @param address - The checked IP address to use without a second DNS lookup.
 * @param signal - Deadline shared by all redirects and the response body.
 * @returns The incoming response stream.
 */
function requestImage(url: URL, address: string, signal: AbortSignal): Promise<IncomingMessage> {
	const hostname = url.hostname.replace(/^\[|\]$/g, "");
	const request = url.protocol === "https:" ? httpsRequest : httpRequest;
	return new Promise((resolve, reject) => {
		const operation = request({
			hostname: address,
			port: url.port || (url.protocol === "https:" ? 443 : 80),
			path: `${url.pathname}${url.search}`,
			...(url.protocol === "https:" && !isIP(hostname) ? { servername: hostname } : {}),
			headers: { host: url.host, "accept-encoding": "identity" },
			agent: false,
			signal,
		}, resolve);
		operation.once("error", reject);
		operation.end();
	});
}

export class ImageHttpClient {
	/** Creates a client with the worker's default resolver and pinned transport.
	 * @param resolve - Address resolver, replaceable in controlled tests.
	 * @param request - Pinned transport, replaceable in controlled tests.
	 */
	constructor(
		private readonly resolve: ResolveAddresses = resolveAddresses,
		private readonly request: RequestImage = requestImage,
	) {}

	/** Downloads one image within the shared byte, redirect, and time limits.
	 * @param originalUrl - Image URL from the stored article.
	 * @returns The bounded original response bytes.
	 */
	async download(originalUrl: string): Promise<Buffer> {
		const controller = new AbortController();
		const timeout = setTimeout(() => controller.abort(), IMAGE_LIMITS.networkDeadlineMs);
		const { signal } = controller;
		try {
			let url = this.parseUrl(originalUrl);
			for (let redirects = 0; ; redirects++) {
				const hostname = url.hostname.replace(/^\[|\]$/g, "");
				const values = await Promise.race([
					this.resolve(hostname),
					once(signal, "abort").then(() => { throw new ImageDownloadError("network_timeout", true); }),
				]);
				const addresses = values.map(publicAddress);
				const address = addresses[0];
				if (!address || addresses.some((value) => !value)) throw new ImageDownloadError("unsafe_destination", false);

				const response = await this.request(url, address, signal);
				const status = response.statusCode ?? 0;
				if (!REDIRECT_STATUSES.has(status)) return await this.readBody(response, status);

				const location = response.headers.location;
				response.destroy();
				if (!location || redirects >= IMAGE_LIMITS.maxRedirects) throw new ImageDownloadError("invalid_redirect", false);
				url = this.parseUrl(location, url);
			}
		} catch (error) {
			if (error instanceof ImageDownloadError) throw error;
			throw new ImageDownloadError(signal.aborted ? "network_timeout" : "transport_failure", true);
		} finally {
			clearTimeout(timeout);
		}
	}

	/** Parses an initial URL or redirect and enforces the allowed URL schemes.
	 * @param value - Image URL or redirect value.
	 * @param base - Previous URL for resolving redirects.
	 * @returns A credential-free HTTP(S) URL.
	 */
	private parseUrl(value: string, base?: URL): URL {
		let url: URL;
		try {
			url = new URL(value, base);
		} catch {
			throw new ImageDownloadError("invalid_url", false);
		}
		if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) {
			throw new ImageDownloadError("unsafe_url", false);
		}
		return url;
	}

	/** Reads a successful response under the configured streamed byte cap.
	 * @param response - Raw HTTP response.
	 * @param status - HTTP response status.
	 * @returns Original, unencoded image bytes.
	 */
	private async readBody(response: IncomingMessage, status: number): Promise<Buffer> {
		if (status !== 200) {
			response.destroy();
			throw new ImageDownloadError(`http_${status}`, status === 408 || status === 429 || status >= 500 || status === 0);
		}
		const encoding = response.headers["content-encoding"];
		if (encoding && encoding !== "identity") {
			response.destroy();
			throw new ImageDownloadError("unsupported_encoding", false);
		}
		if (Number(response.headers["content-length"]) > IMAGE_LIMITS.maxBytes) {
			response.destroy();
			throw new ImageDownloadError("download_too_large", false);
		}
		const buffers: Buffer[] = [];
		let size = 0;
		for await (const chunk of response) {
			const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			size += data.length;
			if (size > IMAGE_LIMITS.maxBytes) throw new ImageDownloadError("download_too_large", false);
			buffers.push(data);
		}
		return Buffer.concat(buffers, size);
	}
}
