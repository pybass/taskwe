// Reference file: the primitives the models are built from, and the conventions that hold for every field.

import { z } from "zod";

// - Columns are snake_case in SQLite and camelCase in the API; the schemas name the API side.
// - Format and length rules hold for a new value a user sends: the schemas of the bodies and the queries check them, not
//   the database. A field that holds a value written earlier names its rule in `stored`, which checks only the type.
// - A limit counts characters of the trimmed text where a field says it is trimmed.

/**
 * A value written earlier under `rule`, the rule of a new one: only its type is checked, a text or a whole number. So a
 * limit can change, and an old record still opens, also in an older client. For the fields of a stored record, and for
 * what a user sends to name an existing record, such as a username in a path: core looks it up.
 */
export function stored(rule: z.ZodString): z.ZodString;
export function stored(rule: z.ZodInt): z.ZodInt;
export function stored(rule: z.ZodString | z.ZodInt): z.ZodString | z.ZodInt {
	return rule instanceof z.ZodString ? z.string() : z.int();
}

/**
 * An id: the INTEGER PRIMARY KEY of a table, unique over the whole table and never reused after a delete. The field `id`
 * exists only on an object that is a row of its table, in full or picked. Every other field, parameter, or variable
 * holding an id is named after its entity, as `userId` or `eventId`, never a bare `id`. So an object that is not a row,
 * such as a change in an event, says which table its id names.
 */
export const Id = z.int();

/** ISO 8601 in UTC, set by the server. */
export const Timestamp = z.iso.datetime();

/** A calendar day, "YYYY-MM-DD", with no time zone: the same day for every viewer. */
export const Day = z.iso.date();

/** An integer in a URL, such as an id in a path, where every value arrives as a string. */
export const IntParam = z.coerce.number().int();

/**
 * A list in the search params of a URL, each value checked by `item`: sent as `color=red&color=blue`, and empty when the
 * param is absent. One value arrives as a string and several as an array, so a plain `z.array` would refuse a single one.
 */
export function ListParam<T extends z.ZodType>(item: T) {
	return z.preprocess((value) => (value === undefined || Array.isArray(value) ? value : [value]), z.array(item).default([]));
}
