import type { BunRequest, Serve } from "bun";
import { z } from "zod";
import type { ErrorBody, ErrorCode } from "#shared/error.ts";
import { AppError } from "../core/errors.ts";
import { BUILD } from "./build.ts";

export const SESSION_COOKIE = "session";

/** The HTTP status each error code is answered with; `ErrorCode` tells the clients the same. */
const ERROR_STATUS: Record<ErrorCode, number> = {
	unauthorized: 401,
	forbidden: 403,
	not_found: 404,
	invalid_request: 400,
	external_service: 502,
	internal: 500,
};

type Handler<Path extends string> = (req: BunRequest<Path>) => Response | Promise<Response>;

/** Identity with a purpose: it types each handler's `req.params` from its path key, the way `Bun.serve` does. */
export function routes<R extends string>(table: Serve.Routes<undefined, R>): Serve.Routes<undefined, R> {
	return table;
}

/** The answer to a failed request: the code and the message as `ErrorBody`, with the status of the code. */
function errorResponse(code: ErrorCode, message: string): Response {
	return Response.json({ code, message } satisfies ErrorBody, { status: ERROR_STATUS[code] });
}

/**
 * Turn what a handler throws into an error answer: an AppError keeps its code and message, anything else is a bug,
 * `internal`. A bug and a failure of another app are logged with the cause. Every answer names the build in `x-build`,
 * so an open page learns of a new one.
 */
export function handle<Path extends string>(handler: Handler<Path>): Handler<Path> {
	const respond = async (req: BunRequest<Path>) => {
		try {
			return await handler(req);
		} catch (e) {
			if (e instanceof AppError && e.code !== "external_service") return errorResponse(e.code, e.message);
			// Logged here, not in Bun's `error` hook: that hook gets only the error, and the request is what makes the log useful.
			console.error(`${req.method} ${new URL(req.url).pathname} failed`, e);
			return e instanceof AppError ? errorResponse(e.code, e.message) : errorResponse("internal", "Something went wrong.");
		}
	};
	return async (req) => {
		const response = await respond(req);
		if (BUILD !== undefined) response.headers.set("x-build", BUILD);
		return response;
	};
}

/** Like `handle`, for a route that needs a session: the handler gets the cookie's token, or "" when there is no cookie. */
export function withToken<Path extends string>(
	handler: (token: string, req: BunRequest<Path>) => Response | Promise<Response>,
): Handler<Path> {
	// A missing cookie and a dead token are the same `unauthorized` from Api, so the message has one source.
	return handle<Path>((req) => handler(req.cookies.get(SESSION_COOKIE) ?? "", req));
}

/** A route parameter as an integer; anything else is an `invalid_request` that names it, `id` unless told otherwise. */
export function parseId(param: string, name = "id"): number {
	const result = z.coerce.number().int().safeParse(param);
	if (!result.success) throw new AppError("invalid_request", `The ${name} is not a number.`);
	return result.data;
}

/** A route parameter checked by `schema`, such as a username or a tag name; a failure is an `invalid_request` that names it. */
export function parseParam<T>(param: string, schema: z.ZodType<T>, name: string): T {
	const result = schema.safeParse(param);
	if (!result.success) throw new AppError("invalid_request", `The ${name} is not valid.`);
	return result.data;
}

/** Parse the search params with `schema`, a repeated param as a list when `lists` names it; a failure is an `invalid_request`. */
export function readQuery<T>(req: Request, schema: z.ZodType<T>, lists: string[] = []): T {
	const params = new URL(req.url).searchParams;
	const result = schema.safeParse({
		...Object.fromEntries(params),
		...Object.fromEntries(lists.map((name) => [name, params.getAll(name)])),
	});
	if (!result.success) throw new AppError("invalid_request", z.prettifyError(result.error));
	return result.data;
}

/** Parse a JSON body with `schema`. A wrong content type, unreadable JSON, and a schema failure are an `invalid_request`. */
export async function readJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
	if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
		throw new AppError("invalid_request", "Expected Content-Type: application/json.");
	}
	let body: unknown;
	try {
		body = await req.json();
	} catch (e) {
		throw new AppError("invalid_request", "The body is not valid JSON.", { cause: e });
	}
	const result = schema.safeParse(body);
	if (!result.success) throw new AppError("invalid_request", z.prettifyError(result.error));
	return result.data;
}
