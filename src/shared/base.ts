// Reference file: the primitives every model is built from, and the conventions that hold for every field.

import { z } from "zod";

// - Columns are snake_case in SQLite and camelCase in the API; the schemas name the API side.
// - Format and length rules are checked by the application with these schemas, not by the database. A row read from
//   SQLite is parsed with the same schemas, so a value that leaves core has passed them.
// - A limit counts characters of the trimmed text where a field says it is trimmed.

// Keys: a task and an event are an id; a user is its username, a tag its name, and a comment its task and its
// `number`. Guessable keys are fine: access is decided by membership, never by secrecy.

/**
 * An id: the INTEGER PRIMARY KEY of a task or an event, unique over the whole table and never reused after a delete.
 * The field `id` exists only on an object that is a row of its table, in full or picked: `Task`, `TaskEvent`. Every
 * other field, parameter, or variable holding an id is named after its entity: `taskId`, `eventId`, never a bare
 * `id`. So an object that is not a row, such as a change in an event, says which table its id names.
 */
export const Id = z.int();

/** A number within its parent, from 1: a comment's within its task. Unique only together with the parent's id. */
export const ItemNumber = z.int().min(1);

/** ISO 8601 in UTC, set by the server. */
export const Timestamp = z.iso.datetime();

/** A calendar day, "YYYY-MM-DD", with no time zone: the same day for every viewer. Chosen by the user, never computed by the server. */
export const Day = z.iso.date();

/**
 * A user's key and name, fit for a URL. Trimmed; 1–32 characters of lowercase letters and digits, with single hyphens
 * between them, as in `alice-smith`. Never `none`, which the task list's assignee filter uses for "unassigned". A
 * field that names a user is named by the role the user holds, `author`, `assignee`, `actor`, else `username`.
 */
export const Username = z
	.string()
	.trim()
	.min(1)
	.max(32)
	.regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
	.refine((username) => username !== "none", "`none` is reserved");
