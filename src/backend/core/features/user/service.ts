import { z } from "zod";
import { type NewUser, User } from "#shared/models/user.ts";
import type { Core } from "../../core.ts";
import { AppError } from "../../errors.ts";

// The password hash is left out: a user goes into responses as it is, and a hash must never travel with one.
const COLUMNS = "username, is_admin AS isAdmin, created_at AS createdAt";

// Parses a row of `COLUMNS`; SQLite stores the admin flag as 0 or 1.
const UserRow = User.extend({ isAdmin: z.literal([0, 1]).transform((flag) => flag === 1) });

/**
 * Owner of the `users` table. Every write here records its event, by the actor given. The draft service writes the column
 * `draft_cycle_position` too, and alone reads it: it numbers the drafts of the user and says nothing about the user.
 */
export class UserService {
	constructor(private readonly core: Core) {}

	/** The user `username`; an unknown one is a `not_found`. */
	getUser(username: string): User {
		const row = this.core.db.query(`SELECT ${COLUMNS} FROM users WHERE username = $username`).get({ username });
		if (row === null) throw new AppError("not_found", `No user "${username}"`);
		return UserRow.parse(row);
	}

	/** Whether a user `username` exists. */
	hasUser(username: string): boolean {
		return this.core.db.query("SELECT 1 FROM users WHERE username = $username").get({ username }) !== null;
	}

	/** Whether the database has no user yet, so the first admin is made at setup. */
	isEmpty(): boolean {
		return this.core.db.query("SELECT 1 FROM users LIMIT 1").get() === null;
	}

	/** Every user, by username. */
	listUsers(): User[] {
		return z
			.array(UserRow)
			.parse(this.core.db.query(`SELECT ${COLUMNS} FROM users`).all())
			.sort((a, b) => a.username.localeCompare(b.username));
	}

	/** Whether `password` is the user's password in force; false for an unknown user. */
	checkPassword(username: string, password: string): boolean {
		const row = this.core.db.query("SELECT password_hash AS hash FROM users WHERE username = $username").get({ username });
		return row !== null && Bun.password.verifySync(password, z.object({ hash: z.string() }).parse(row).hash);
	}

	/**
	 * Create the user, by `actor`, who is the new user at setup. A taken username is an `invalid_request`. The event
	 * records no password.
	 */
	createUser(actor: string, input: NewUser): User {
		// Checked before the insert, so the answer is an `invalid_request` rather than the key's constraint error.
		if (this.hasUser(input.username)) throw new AppError("invalid_request", `The username "${input.username}" is taken`);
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
			this.core.services.auth.deleteOtherSessions(username, currentToken);
			this.core.services.event.recordEvent({
				kind: "user.passwordChanged",
				taskId: null,
				actor,
				data: { username },
				createdAt: new Date().toISOString(),
			});
		})();
	}
}
