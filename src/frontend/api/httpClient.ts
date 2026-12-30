import { ErrorBody, ErrorCode } from "#shared/error.ts";
import { type Operation, type OperationAnswer, type OperationInput, operationPath } from "#shared/operation.ts";
import { checkBuild } from "./build.ts";
import { setOffline } from "./connection.ts";

/** A non-2xx answer, with the code to act on and the server's text for the user as the message. */
export class ApiError extends Error {
	constructor(
		readonly code: ErrorCode,
		message: string,
	) {
		super(message);
		this.name = "ApiError";
	}

	/**
	 * The error of an answer with `status` and the JSON `body`. A code this build does not know, from a newer server, and
	 * a body that is not the API's, such as a proxy's, get the code nearest to the status.
	 */
	static fromAnswer(status: number, body: unknown): ApiError {
		const parsed = ErrorBody.safeParse(body);
		const known = ErrorCode.safeParse(parsed.data?.code);
		const byStatus = new Map<number, ErrorCode>([
			[401, "unauthorized"],
			[403, "forbidden"],
			[404, "not_found"],
			[502, "external_service"],
		]);
		const code = known.success ? known.data : (byStatus.get(status) ?? (status >= 500 ? "internal" : "invalid_request"));
		return new ApiError(code, parsed.data?.message ?? `HTTP ${status}`);
	}
}

/** The server gave no answer: no network, the host is unreachable, or a read that waited 10 seconds. */
export class NetworkError extends Error {
	constructor(cause: unknown) {
		super("No connection to the server.", { cause });
		this.name = "NetworkError";
	}
}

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
	// A crash page or a proxy answer is not JSON.
	if (!res.ok) throw ApiError.fromAnswer(res.status, await res.json().catch(() => undefined));
	return res.status === 204 ? undefined : await res.json();
}

/**
 * Call an operation of the API and return its answer, checked by its schema. The input holds the params, the query, and
 * the body the operation has; one with none of them takes no input. Rejects with an ApiError or a NetworkError.
 */
export function call<O extends Operation>(
	operation: O,
	...input: unknown extends OperationInput<O> ? [] : [OperationInput<O>]
): Promise<OperationAnswer<O>>;
// The type of the answer is tied to its schema by the signature above, which the body of a generic function cannot show.
export async function call(
	operation: Operation,
	input: { params?: Record<string, unknown>; query?: Record<string, unknown>; body?: unknown } = {},
): Promise<unknown> {
	const answer = await request(operation.method, operationPath(operation, input), input.body);
	return operation.answer?.parse(answer);
}

/** Send a multipart form to `path` with a POST and return the JSON answer unparsed: for a file, which no `Operation` takes. */
export function postForm(path: string, form: FormData): Promise<unknown> {
	return request("POST", path, form);
}
