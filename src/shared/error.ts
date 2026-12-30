// Reference file: the error answer of the API, the same for every client: its body, and the codes a client acts on.

import { z } from "zod";

/**
 * What went wrong, for a client to act on; the message says the rest. Each code has one HTTP status. A new code is added
 * only when a client must act differently on the error, and with a status that is right for a client that does not know
 * the code: an old app logs the user out on a 401 and shows the not-found page on a 404.
 *
 * - `unauthorized`, 401: no live session, so the user logs in again. A wrong password at login is not one.
 * - `forbidden`, 403: the user may not do this.
 * - `not_found`, 404: the key, id, name, number, or path names nothing.
 * - `invalid_request`, 400: the input is wrong, or the operation would break a rule of the app.
 * - `external_service`, 502: another app, such as voxo, failed or was not reached. The server logs the cause. A refusal
 *   of that app is an `invalid_request`.
 * - `internal`, 500: a bug. The server logs it, and the message says nothing about it.
 */
export const ErrorCode = z.enum(["unauthorized", "forbidden", "not_found", "invalid_request", "external_service", "internal"]);
export type ErrorCode = z.infer<typeof ErrorCode>;

/**
 * The JSON body of every error answer. `message` is English text for the user. `code` is an `ErrorCode`, but a string
 * here: an installed app may be older than the server, and goes by the status for a code it does not know.
 */
export const ErrorBody = z.object({ code: z.string(), message: z.string() });
export type ErrorBody = z.infer<typeof ErrorBody>;
