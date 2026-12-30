import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { z } from "zod";
import { MIGRATIONS, SCHEMA_VERSION } from "./migrations.ts";
import SCHEMA from "./schema.sql" with { type: "text" };

/** Open the database at `path` (`:memory:` for one that lives only in the process), creating its directory. The schema is not touched; see `migrate`. */
export function openDatabase(path: string): Database {
	if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
	// strict: a named parameter binds without its `$` prefix, and a missing one throws instead of binding null.
	const db = new Database(path, { strict: true });
	// Off by default in SQLite and not stored in the file, so every connection sets it.
	db.run("PRAGMA foreign_keys = ON");
	// On by default in Apple's SQLite, which Bun uses on macOS: with foreign keys off, renaming a table would then leave
	// the references to it as they are, so a migration could pass on a Mac and fail on a Linux server.
	db.run("PRAGMA legacy_alter_table = OFF");
	return db;
}

/** The file's `PRAGMA user_version`: its schema version, see `SCHEMA_VERSION`; 0 for a new database. */
export function readSchemaVersion(db: Database): number {
	return z.object({ user_version: z.int() }).parse(db.query("PRAGMA user_version").get()).user_version;
}

/**
 * Bring the database to the latest schema: a new one, version 0, runs schema.sql whole; an older one runs the
 * migrations past its version, each committing together with its version bump. Refused: a database a newer build has
 * migrated, since this build does not know its schema. The migrations run with foreign keys off. A reference to a
 * missing row, found after a migration, throws and rolls it back, also when the row was missing before. Call it outside a
 * transaction: inside one the foreign keys stay on.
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
	// Off, since dropping a table to rebuild it would delete every row that references it with a cascade. SQLite ignores
	// this pragma inside a transaction.
	db.run("PRAGMA foreign_keys = OFF");
	try {
		for (const [offset, migration] of MIGRATIONS.slice(version).entries()) {
			const target = version + offset + 1;
			db.transaction(() => {
				migration(db);
				const broken = z
					.array(z.object({ table: z.string(), parent: z.string() }))
					.parse(db.query("PRAGMA foreign_key_check").all());
				if (broken.length > 0) {
					const pairs = new Set(broken.map(({ table, parent }) => `${table} -> ${parent}`));
					throw new Error(`Broken references after the migration to schema version ${target}: ${[...pairs].join(", ")}`);
				}
				db.run(`PRAGMA user_version = ${target}`);
			})();
		}
	} finally {
		db.run("PRAGMA foreign_keys = ON");
	}
}
