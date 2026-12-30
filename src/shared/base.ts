// Reference file: the primitives the models are built from, and the conventions that hold for every field.

import { z } from "zod";

// - Columns are snake_case in SQLite and camelCase in the API; the schemas name the API side.
// - Format and length rules are checked by the application with these schemas, not by the database. A row read from
//   SQLite is parsed with the same schemas, so a value that leaves core has passed them.
// - A limit counts characters of the trimmed text where a field says it is trimmed.

/**
 * An id: the INTEGER PRIMARY KEY of a table, unique over the whole table and never reused after a delete. The field `id`
 * exists only on an object that is a row of its table, in full or picked. Every other field, parameter, or variable
 * holding an id is named after its entity, as `userId` or `eventId`, never a bare `id`. So an object that is not a row,
 * such as a change in an event, says which table its id names.
 */
export const Id = z.int();

/** ISO 8601 in UTC, set by the server. */
export const Timestamp = z.iso.datetime();

/** A calendar day, "YYYY-MM-DD", with no time zone: the same day for every viewer. Chosen by the user, never computed by the server. */
export const Day = z.iso.date();
