import type { Database } from "bun:sqlite";
import { copyFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { migrate, openDatabase, readSchemaVersion } from "./db/db.ts";
import { SCHEMA_VERSION } from "./db/migrations.ts";
import { AppError } from "./errors.ts";
import { AuthService } from "./features/auth/service.ts";
import { BackupService } from "./features/backup/service.ts";
import { ChatService } from "./features/chat/service.ts";
import { CommentService } from "./features/comment/service.ts";
import { DictationService } from "./features/dictation/service.ts";
import { DraftService } from "./features/draft/service.ts";
import { EventService } from "./features/event/service.ts";
import { IconService } from "./features/icon/service.ts";
import { NotificationService } from "./features/notification/service.ts";
import { PushService } from "./features/push/service.ts";
import { SearchService } from "./features/search/service.ts";
import { TagService } from "./features/tag/service.ts";
import { TaskService } from "./features/task/service.ts";
import { UserService } from "./features/user/service.ts";

/** Where another app is and the token it takes from this one. */
export type ExternalApp = { readonly url: string; readonly token: string };

/** The settings of the app, which main.ts reads from the environment. A service reads them from `core.config`. */
export type Config = {
	/** The folder of `taskwe.db` and `backups/`, created when missing; null for a database that lives only in the process. */
	readonly dataPath: string | null;
	/** Where the app is served, `https://tasks.example.com`: the contact a push service gets with every push. */
	readonly siteUrl: string;
	/** Where aiwe runs the agents of the chat; null when the admin has not connected it, and every message fails. */
	readonly aiwe: ExternalApp | null;
	/** Where voxo turns speech into text; null when the admin has not connected it, and the chat has no microphone. */
	readonly voxo: ExternalApp | null;
};

/** Every feature service in one namespace, listed by hand: a service is added here and nowhere else. */
type Services = {
	readonly user: UserService;
	readonly auth: AuthService;
	readonly tag: TagService;
	readonly icon: IconService;
	readonly task: TaskService;
	readonly comment: CommentService;
	readonly event: EventService;
	readonly search: SearchService;
	readonly notification: NotificationService;
	readonly push: PushService;
	readonly backup: BackupService;
	readonly chat: ChatService;
	readonly draft: DraftService;
	readonly dictation: DictationService;
};

/** A container, not a layer: it owns the storage and the feature services over it. Clients call `core.services.<feature>`. */
export class Core {
	/** Read at call time, never kept: `replaceDatabase` swaps it. */
	db: Database;
	readonly services: Services;

	constructor(readonly config: Config) {
		this.db = openDatabase(config.dataPath === null ? ":memory:" : join(config.dataPath, "taskwe.db"));
		// Services store core and use it lazily; none may touch the database or core.services in its constructor.
		this.services = {
			user: new UserService(this),
			auth: new AuthService(this),
			tag: new TagService(this),
			icon: new IconService(),
			task: new TaskService(this),
			comment: new CommentService(this),
			event: new EventService(this),
			search: new SearchService(this),
			notification: new NotificationService(this),
			push: new PushService(this),
			backup: new BackupService(this),
			chat: new ChatService(this),
			draft: new DraftService(this),
			dictation: new DictationService(this),
		};
		this.migrateDatabase();
	}

	/**
	 * Apply the pending migrations, after a backup of the file when it has a schema `migrate` takes; a new, a refused,
	 * or an in-memory database gets none.
	 */
	private migrateDatabase(): void {
		const version = readSchemaVersion(this.db);
		if (this.config.dataPath !== null && version > 0 && version < SCHEMA_VERSION) {
			this.services.backup.createBackup(`before-v${version + 1}`);
		}
		migrate(this.db);
	}

	/**
	 * Replace `taskwe.db` with a copy of the file at `source` and reopen it: the copy is made first, so a failed copy
	 * leaves the connection and the file as they were; then the connection is closed, the copy is renamed over the live
	 * file in one step, and the migrations run as at start. The caller checks the file first, and then ends what belongs
	 * to the old database, such as the sessions. `invalid_request` for an in-memory database.
	 */
	replaceDatabase(source: string): void {
		if (this.config.dataPath === null) throw new AppError("invalid_request", "An in-memory database cannot be replaced");
		const dbPath = join(this.config.dataPath, "taskwe.db");
		copyFileSync(source, `${dbPath}.new`);
		this.db.close();
		renameSync(`${dbPath}.new`, dbPath);
		this.db = openDatabase(dbPath);
		this.migrateDatabase();
	}

	close(): void {
		this.db.close();
	}
}
