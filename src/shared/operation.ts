// How an operation of the API is described: once, for the server that serves it and for every client that calls it.
// Nothing here depends on the browser, so a native app uses the same descriptions.

import { z } from "zod";

/**
 * One operation. Each `:name` of `path` has its schema in `params`. A part left out does not exist: no `answer` means
 * the server answers 204 with no body.
 */
export type Operation = {
	method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
	path: string;
	/** The values arrive in the path as strings, so a schema of a number coerces, as `IntParam`. */
	params?: Readonly<Record<string, z.ZodType>>;
	/** The search params; the values arrive as strings, so a schema of a number coerces. */
	query?: z.ZodObject;
	/** The search params that are lists, sent as `color=red&color=blue`. The server reads only the last value of any other. */
	lists?: readonly string[];
	/** Sent as JSON. */
	body?: z.ZodType;
	/** Sent as JSON. */
	answer?: z.ZodType;
};

/** An integer in a path, such as an id. */
export const IntParam = z.coerce.number().int();

/** The names of the params in a path: `"userId"` for `/api/users/:userId/name`. */
type ParamName<Path extends string> = Path extends `${string}:${infer Name}/${infer Rest}`
	? Name | ParamName<Rest>
	: Path extends `${string}:${infer Name}`
		? Name
		: never;

/** What an operation must have beside `Operation`: a schema for each param its path names, and none when it names none. */
type PathParams<O> = O extends { path: infer Path extends string }
	? [ParamName<Path>] extends [never]
		? { params?: undefined }
		: { params: Readonly<Record<ParamName<Path>, z.ZodType>> }
	: never;

/** A group of operations by name. Gives them back as they are: it keeps their exact types and checks their params. */
export function operations<const T extends Record<string, Operation>>(group: T & { [K in keyof T]: PathParams<T[K]> }): T {
	return group;
}

/** What an operation takes, as its schemas give it: `params`, `query`, and `body`, each only when it has one. */
export type OperationInput<O extends Operation> = (O extends { params: infer P extends Record<string, z.ZodType> }
	? { params: { [K in keyof P]: z.output<P[K]> } }
	: unknown) &
	(O extends { query: infer Q extends z.ZodType } ? { query: z.output<Q> } : unknown) &
	(O extends { body: infer B extends z.ZodType } ? { body: z.output<B> } : unknown);

/** What an operation answers; void without a body. */
// biome-ignore lint/suspicious/noConfusingVoidType: it is a return type, of a handler and of a call, and a handler that answers nothing returns void.
export type OperationAnswer<O extends Operation> = O extends { answer: infer A extends z.ZodType } ? z.output<A> : void;

/**
 * The path of a call with its params and its query filled in and encoded. An undefined search param is left out, and so is
 * one the operation does not name, such as a param that only the page of the caller has.
 */
export function operationPath(
	operation: Operation,
	{ params = {}, query = {} }: { params?: Record<string, unknown>; query?: Record<string, unknown> },
): string {
	const search = Object.keys(operation.query?.shape ?? {})
		.flatMap((name) => [query[name]].flat().map((value) => ({ name, value })))
		.filter(({ value }) => value !== undefined)
		// Not URLSearchParams: React Native has only a part of it.
		.map(({ name, value }) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`)
		.join("&");
	const path = operation.path.replace(/:(\w+)/g, (_, name) => encodeURIComponent(String(params[name])));
	return search === "" ? path : `${path}?${search}`;
}
