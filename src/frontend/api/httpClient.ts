import { z } from "zod";
import { checkBuild } from "./build.ts";
import { setOffline } from "./connection.ts";

/** A non-2xx answer. The message is the server's `error` text, or the status when the body has none. */
export class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
		this.name = "ApiError";
	}
}

/** The server gave no answer: no network, the host is unreachable, or a read that waited 10 seconds. */
export class NetworkError extends Error {
	constructor(cause: unknown) {
		super("No connection to the server.", { cause });
		this.name = "NetworkError";
	}
}

const errorBodySchema = z.object({ error: z.string() });

/**
 * Send a request and return the JSON answer unparsed; the caller validates it. A body goes as JSON, a `FormData` as
 * multipart with the boundary the browser sets. A 204 gives undefined. A GET with no answer in 10 seconds is a
 * NetworkError: a dead connection the browser takes for a live one gives no error of its own. A write waits on, since
 * the server may have done it already, and an error would invite the user to send it again.
 */
async function request(method: string, path: string, body?: unknown): Promise<unknown> {
	const controller = new AbortController();
	const timer = method === "GET" ? setTimeout(() => controller.abort(), 10_000) : undefined;
	const res = await fetch(path, {
		method,
		signal: controller.signal,
		headers: body === undefined || body instanceof FormData ? undefined : { "content-type": "application/json" },
		body: body === undefined || body instanceof FormData ? body : JSON.stringify(body),
	})
		.catch((cause: unknown) => {
			setOffline(true);
			throw new NetworkError(cause);
		})
		// The limit is on the wait for the answer: a long one on a slow connection may take its time.
		.finally(() => clearTimeout(timer));
	setOffline(false);
	checkBuild(res.headers.get("x-build"));
	if (!res.ok) {
		// A crash page or a proxy answer is not JSON; then the status is the message.
		const parsed = errorBodySchema.safeParse(await res.json().catch(() => undefined));
		throw new ApiError(res.status, parsed.success ? parsed.data.error : `HTTP ${res.status}`);
	}
	return res.status === 204 ? undefined : await res.json();
}

export const httpClient = {
	get: (path: string) => request("GET", path),
	post: (path: string, body?: unknown) => request("POST", path, body),
	put: (path: string, body: unknown) => request("PUT", path, body),
	patch: (path: string, body: unknown) => request("PATCH", path, body),
	delete: (path: string) => request("DELETE", path),
};
