import { z } from "zod";
import type { NewUser, User } from "#shared/user.ts";
import type { Core } from "../../core.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";
import { UserRow } from "./models.ts";

/**
 * Owner of the `users` table, except `draft_cycle_position`, which only the draft service reads and writes. Every write
 * here records its event, by the actor given. Reads come from `users` and `hashes`, a copy of the table; see
 * `updateUsersCache`.
 */
export class UserService {
	/** Keyed by username. */
	private users = new Map<string, User>();
	// Kept out of `users`, which go into responses as they are: a hash must never travel with one.
	private hashes = new Map<string, string>();

	constructor(private readonly core: Core) {}

	/** Fill the maps from the table. Core calls it after migrations, and a write calls it again once its transaction commits. */
	updateUsersCache(): void {
		const rows = z
			.array(UserRow.extend({ passwordHash: z.string() }))
			.parse(
				this.core.db
					.query("SELECT username, is_admin AS isAdmin, created_at AS createdAt, password_hash AS passwordHash FROM users")
					.all(),
			);
		this.users = new Map(rows.map(({ passwordHash: _, ...user }) => [user.username, user]));
		this.hashes = new Map(rows.map((row) => [row.username, row.passwordHash]));
	}

	/** The user `username`; an unknown one is a NotFoundError. */
	getUser(username: string): User {
		const user = this.users.get(username);
		if (user === undefined) throw new NotFoundError(`No user "${username}"`);
		return user;
	}

	/** Whether a user `username` exists. */
	hasUser(username: string): boolean {
		return this.users.has(username);
	}

	/** Whether the database has no user yet, so the first admin is made at setup. */
	isEmpty(): boolean {
		return this.users.size === 0;
	}

	listUsers(): User[] {
		return [...this.users.values()].sort((a, b) => a.username.localeCompare(b.username));
	}

	/** Check a username and password; null when either is wrong, so a caller cannot tell which. */
	authenticate(username: string, password: string): User | null {
		const user = this.users.get(username);
		return user !== undefined && this.checkPassword(username, password) ? user : null;
	}

	/** Whether `password` is the user's password in force; false for an unknown user. */
	checkPassword(username: string, password: string): boolean {
		const hash = this.hashes.get(username);
		return hash !== undefined && Bun.password.verifySync(password, hash);
	}

	/**
	 * Create the user, by `actor`, who is the new user at setup. A taken username is an InvalidOperationError. The event
	 * records no password.
	 */
	createUser(actor: string, input: NewUser): User {
		// Checked before the insert, so the answer is an InvalidOperationError rather than the key's constraint error.
		if (this.users.has(input.username)) throw new InvalidOperationError(`The username "${input.username}" is taken`);
		const now = new Date().toISOString();
		const hash = Bun.password.hashSync(input.password);
		this.core.db.transaction(() => {
			this.core.db
				.query("INSERT INTO users (username, password_hash, is_admin, created_at) VALUES ($username, $hash, $isAdmin, $now)")
				.run({ username: input.username, hash, isAdmin: input.isAdmin ? 1 : 0, now });
			this.core.services.event.recordEvent({
				kind: "user.created",
				taskId: null,
				actor,
				data: { username: input.username, isAdmin: input.isAdmin },
				createdAt: now,
			});
		})();
		this.updateUsersCache();
		return this.getUser(input.username);
	}

	/** Set the admin flag of `username`, by `actor`. The flag the user has already writes nothing. */
	setAdmin(actor: string, username: string, isAdmin: boolean): User {
		const user = this.getUser(username);
		if (user.isAdmin === isAdmin) return user;
		this.core.db.transaction(() => {
			this.core.db
				.query("UPDATE users SET is_admin = $isAdmin WHERE username = $username")
				.run({ isAdmin: isAdmin ? 1 : 0, username });
			this.core.services.event.recordEvent({
				kind: "user.updated",
				taskId: null,
				actor,
				data: { username, isAdmin: { from: user.isAdmin, to: isAdmin } },
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateUsersCache();
		return this.getUser(username);
	}

	/**
	 * Set a new password, by `actor`. Ends the user's other sessions; `currentToken` stays. The event records the fact
	 * of the change, never the password or its hash.
	 */
	setPassword(actor: string, username: string, password: string, currentToken: string): void {
		this.getUser(username);
		const hash = Bun.password.hashSync(password);
		this.core.db.transaction(() => {
			this.core.db.query("UPDATE users SET password_hash = $hash WHERE username = $username").run({ hash, username });
			// When an admin sets another user's password, the admin's own token is not among that user's sessions,
			// so every session of that user ends.
			this.core.services.session.deleteOtherSessions(username, currentToken);
			this.core.services.event.recordEvent({
				kind: "user.passwordChanged",
				taskId: null,
				actor,
				data: { username },
				createdAt: new Date().toISOString(),
			});
		})();
		this.updateUsersCache();
	}
}
