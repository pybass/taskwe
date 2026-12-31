import type { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { type Config, Core } from "../src/backend/core/core.ts";
import { openDatabase } from "../src/backend/core/db/db.ts";
import { MIGRATIONS, SCHEMA_VERSION } from "../src/backend/core/db/migrations.ts";
import SCHEMA from "../src/backend/core/db/schema.sql" with { type: "text" };
import { readStructure } from "../src/backend/core/db/structure.ts";

const IN_MEMORY: Config = { dataPath: null, siteUrl: "https://localhost", aiwe: null, voxo: null };

/** What `build` makes in an empty database, `readStructure` in structure.ts. */
function structure(build: (db: Database) => void): Record<string, unknown> {
	// As the app opens it: strict named parameters, so a migration that binds them behaves the same here.
	const db = openDatabase(":memory:");
	build(db);
	const result = readStructure(db);
	db.close();
	return result;
}

test("the full schema and the migrations give the same structure", () => {
	const fromSchema = structure((db) => db.run(SCHEMA));
	const fromMigrations = structure((db) => {
		for (const migration of MIGRATIONS) migration(db);
	});
	expect(fromSchema).toEqual(fromMigrations);
});

test("a new database gets the latest schema with foreign keys on", () => {
	const core = new Core(IN_MEMORY);
	expect(core.db.query("PRAGMA user_version").get()).toEqual({ user_version: SCHEMA_VERSION });
	expect(core.db.query("PRAGMA foreign_keys").get()).toEqual({ foreign_keys: 1 });
	const tables = core.db.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
	// A search index is an FTS5 table with four shadow tables of its own.
	expect(tables.values().flat()).toEqual([
		"chat_messages",
		"comment_search",
		"comment_search_config",
		"comment_search_data",
		"comment_search_docsize",
		"comment_search_idx",
		"drafts",
		"events",
		"notifications",
		"push_keys",
		"sessions",
		"tag_groups",
		"tags",
		"task_checklist_items",
		"task_comments",
		"task_members",
		"task_repeat_dones",
		"task_search",
		"task_search_config",
		"task_search_data",
		"task_search_docsize",
		"task_search_idx",
		"task_tags",
		"tasks",
		"users",
	]);
	core.close();
});

test("a new database has no user, so the first admin is made at setup", () => {
	const core = new Core(IN_MEMORY);
	expect(core.db.query("SELECT count(*) AS users FROM users").get()).toEqual({ users: 0 });
	core.close();
});
