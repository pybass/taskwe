import type { BunRequest, Server } from "bun";
import { z } from "zod";
import { ERROR_STATUS, type ErrorBody, type ErrorCode } from "#shared/error.ts";
import type { Operation, OperationAnswer, OperationInput } from "#shared/operation.ts";
import pkg from "../../../package.json";
import { AppError } from "../core/errors.ts";
import { BUILD } from "./build.ts";

/**
 * Named after the app: a browser sends a cookie to every port of a host, so with one name two apps on localhost would
 * end each other's sessions.
 */
export const SESSION_COOKIE = `${pkg.name}_session`;

/** The answer to a failed request: the code and the message as `ErrorBody`, with the status of the code. */
function errorResponse(code: ErrorCode, message: string): Response {
	return Response.json({ code, message } satisfies ErrorBody, { status: ERROR_STATUS[code] });
}

/**
 * Turn what a handler throws into an error answer: an AppError keeps its code and message, anything else is a bug,
 * `internal`. A bug and a failure of another app are logged with the cause. Every answer names the build in `x-build`,
 * so an open page learns of a new one.
 */
export function handle(handler: (req: BunRequest) => Response | Promise<Response>): RouteHandler {
	const respond = async (req: BunRequest) => {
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

/** The session token of the request, or "" without the cookie: a missing and a dead one get the same `unauthorized`. */
export function sessionToken(req: BunRequest): string {
	return req.cookies.get(SESSION_COOKIE) ?? "";
}

/** A handler of one route, as `handle` makes it; `server` is there to change the limits of a request. */
type RouteHandler = (req: BunRequest, server: Server<undefined>) => Response | Promise<Response>;

/** The handlers of the API by path, then by method. */
export type RouteTable = Record<string, Partial<Record<Operation["method"], RouteHandler>>>;

/**
 * What runs an operation: it gets the session token, "" without one, and the checked params, query, and body, and
 * returns the answer. `headers` are those of the response, for a handler that sets a cookie.
 */
type OperationHandler<O extends Operation> = (
	token: string,
	input: OperationInput<O> & { headers: Headers },
) => OperationAnswer<O> | Promise<OperationAnswer<O>>;

/**
 * The routes of a group of operations, a handler for each. What a handler gets has passed the schemas of the operation; a
 * failure is an `invalid_request`. The answer is sent as JSON with a 200, and none as a 204.
 */
export function serve<const T extends Record<string, Operation>>(
	group: T,
	handlers: { [K in keyof T]: OperationHandler<T[K]> },
): RouteTable;
// The types of a handler and its operation are tied by name, which the signature above checks and a loop cannot.
export function serve(
	group: Record<string, Operation>,
	handlers: Record<string, (token: string, input: { headers: Headers }) => unknown>,
): RouteTable {
	return mergeRoutes(
		...Object.entries(group).map(([name, operation]) => ({
			[operation.path]: {
				[operation.method]: handle(async (req: BunRequest) => {
					const headers = new Headers();
					const input = { ...(await readInput(operation, req)), headers };
					const answer = await handlers[name]?.(sessionToken(req), input);
					return operation.answer === undefined
						? new Response(null, { status: 204, headers })
						: Response.json(answer, { headers });
				}),
			},
		})),
	);
}

/**
 * One table of all the routes given: a path in several tables keeps the methods of each, which a spread would lose. Throws
 * when two routes have the same method and path, so such a mistake stops the start of the server.
 */
export function mergeRoutes(...tables: RouteTable[]): RouteTable {
	const merged: RouteTable = {};
	for (const table of tables) {
		for (const [path, methods] of Object.entries(table)) {
			const twice = Object.keys(methods).find((method) => method in (merged[path] ?? {}));
			if (twice !== undefined) throw new Error(`Two routes for ${twice} ${path}`);
			merged[path] = { ...merged[path], ...methods };
		}
	}
	return merged;
}

/** The params, the query, and the body of a request, each checked by its schema in `operation`; a failure is an `invalid_request`. */
async function readInput(operation: Operation, req: BunRequest) {
	const { params = {}, query, body } = operation;
	const values: Record<string, string | undefined> = req.params;
	const search = new URL(req.url).searchParams;
	return {
		params: Object.fromEntries(
			Object.entries(params).map(([name, schema]) => {
				const result = schema.safeParse(values[name]);
				if (!result.success) throw new AppError("invalid_request", `The ${name} in the address is not valid.`);
				return [name, result.data];
			}),
		),
		query:
			query &&
			check(
				query,
				// A param given several times is an array, as `ListParam` takes it.
				Object.fromEntries(
					[...new Set(search.keys())].map((name) => {
						const all = search.getAll(name);
						return [name, all.length === 1 ? all[0] : all];
					}),
				),
			),
		body: body && check(body, await readJson(req)),
	};
}

/** `value` as `schema` gives it; a failure is an `invalid_request` that lists what is wrong. */
function check(schema: z.ZodType, value: unknown): unknown {
	const result = schema.safeParse(value);
	if (!result.success) throw new AppError("invalid_request", z.prettifyError(result.error));
	return result.data;
}

/** The JSON body of a request, unchecked. A wrong content type and unreadable JSON are an `invalid_request`. */
async function readJson(req: Request): Promise<unknown> {
	if (req.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
		throw new AppError("invalid_request", "Expected Content-Type: application/json.");
	}
	try {
		return await req.json();
	} catch (e) {
		throw new AppError("invalid_request", "The body is not valid JSON.", { cause: e });
	}
}
