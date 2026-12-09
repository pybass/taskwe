import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { BASE_VERSION, MIGRATIONS, SCHEMA_VERSION } from "./migrations.ts";
import SCHEMA from "./schema.sql" with { type: "text" };

/** Open the database at `path` (`:memory:` in tests), creating its directory. The schema is not touched; see `migrate`. */
export function openDatabase(path: string): Database {
	if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
	// strict: a named parameter binds without its `$` prefix, and a missing one throws instead of binding null.
	const db = new Database(path, { strict: true });
	// Off by default in SQLite and not stored in the file, so every connection sets it.
	db.run("PRAGMA foreign_keys = ON");
	return db;
}

/** The file's `PRAGMA user_version`: its schema version, see `SCHEMA_VERSION`; 0 for a new database. */
export function readSchemaVersion(db: Database): number {
	return z.object({ user_version: z.int() }).parse(db.query("PRAGMA user_version").get()).user_version;
}

/**
 * Bring the database to the latest schema: a new one, version 0, runs schema.sql whole; an older one runs the
 * migrations past its version, each committing together with its version bump. Refused: a database a newer build has
 * migrated, since this build does not know its schema, and a 0.1 one, `BASE_VERSION` or below, which needs the
 * conversion script.
 */
export function migrate(db: Database): void {
	const version = readSchemaVersion(db);
	if (version > SCHEMA_VERSION) {
		throw new Error(`The database has schema version ${version}; this build knows up to ${SCHEMA_VERSION}: update taskwe`);
	}
	if (version === 0) {
		db.transaction(() => {
			db.run(SCHEMA);
			db.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
		})();
		return;
	}
	if (version <= BASE_VERSION) {
		throw new Error(`The database has schema version ${version}, of taskwe 0.1: convert it to 0.2 first`);
	}
	for (const [offset, migration] of MIGRATIONS.slice(version - BASE_VERSION).entries()) {
		db.transaction(() => {
			migration(db);
			db.run(`PRAGMA user_version = ${version + offset + 1}`);
		})();
	}
}
