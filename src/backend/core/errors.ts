import type { ErrorCode } from "#shared/error.ts";

/**
 * Everything an operation of the app throws on purpose: a code for a client to act on, and a text for the user. Any
 * other error of an operation is a bug, so `internal` is not a code to throw. A start that is refused, as with the
 * database of a newer build, is a plain Error: no client is there yet.
 */
export class AppError extends Error {
	constructor(
		readonly code: Exclude<ErrorCode, "internal">,
		message: string,
		options?: ErrorOptions,
	) {
		super(message, options);
		this.name = "AppError"; // else it logs as "Error"
	}
}
