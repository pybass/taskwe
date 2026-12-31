import { z } from "zod";
import type { PushDevice } from "#shared/models/push.ts";
import type { User } from "#shared/models/user.ts";
import type { Core } from "../../core.ts";
import { AppError } from "../../errors.ts";

export const SESSION_MS = 30 * 24 * 60 * 60 * 1000; // a session lasts this long from its last use; the cookie's Max-Age
const DAY_MS = 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

/** Only the hash is stored, so a copy of the database gives away no live token. */
function hashToken(token: string): string {
	return new Bun.CryptoHasher("sha256").update(token).digest("hex");
}

/** Owner of the `sessions` table. A token is the cookie value; the table holds its hash. A session is never exposed. */
export class AuthService {
	/**
	 * The times of the failed logins per username within the window, in memory: a restart forgets them. Keyed by
	 * username, not by address, since behind the proxy every request has one address. Only a known username costs a
	 * password hash, so the cap bounds the hashing an attacker can cause per user; it also locks a user out after 5
	 * wrong passwords. Swept on every login, so the map holds at most the usernames tried in the last window.
	 */
	private readonly loginFailures = new Map<string, number[]>();

	constructor(private readonly core: Core) {}

	/**
	 * Start a session. A wrong username or password is an `invalid_request`, and so is any login for a username with 5
	 * failures in the last 15 minutes. Expired sessions of every user are deleted on the way.
	 */
	login(username: string, password: string): { user: User; token: string } {
		const now = Date.now();
		this.sweepLoginFailures(now);
		const failures = this.loginFailures.get(username) ?? [];
		if (failures.length >= LOGIN_MAX_FAILURES) {
			throw new AppError("invalid_request", "Too many failed logins. Try again in 15 minutes.");
		}
		if (!this.core.services.user.checkPassword(username, password)) {
			this.loginFailures.set(username, [...failures, now]);
			// Not `unauthorized`, which tells a client that a session has ended.
			throw new AppError("invalid_request", "Wrong username or password.");
		}
		this.loginFailures.delete(username);
		return { user: this.core.services.user.getUser(username), token: this.createSession(username) };
	}

	/** Forget the failed logins older than the window, as of `now`. */
	private sweepLoginFailures(now: number): void {
		for (const [username, times] of this.loginFailures) {
			const recent = times.filter((time) => now - time < LOGIN_WINDOW_MS);
			if (recent.length === 0) this.loginFailures.delete(username);
			else this.loginFailures.set(username, recent);
		}
	}

	/** A new session of the user, with its token. Expired sessions of every user are deleted on the way. */
	createSession(username: string): string {
		const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
		const now = Date.now();
		this.core.db.transaction(() => {
			this.core.db.query("DELETE FROM sessions WHERE expires_at <= $now").run({ now: new Date(now).toISOString() });
			this.core.db
				.query("INSERT INTO sessions (token_hash, username, expires_at) VALUES ($hash, $username, $expires)")
				.run({ hash: hashToken(token), username, expires: new Date(now + SESSION_MS).toISOString() });
		})();
		return token;
	}

	/** The user behind a live token, or null. Moves the expiry forward from now, at most once a day. */
	getUserByToken(token: string): User | null {
		const hash = hashToken(token);
		const row = this.core.db
			.query("SELECT username, expires_at AS expiresAt FROM sessions WHERE token_hash = $hash")
			.get({ hash });
		if (row === null) return null;
		const session = z.object({ username: z.string(), expiresAt: z.iso.datetime() }).parse(row);
		const now = Date.now();
		const expiresAt = Date.parse(session.expiresAt);
		if (expiresAt <= now) return null;
		// The expiry is the last use plus SESSION_MS, so it also says how long ago the session was used.
		if (expiresAt - now < SESSION_MS - DAY_MS) {
			this.core.db
				.query("UPDATE sessions SET expires_at = $expires WHERE token_hash = $hash")
				.run({ expires: new Date(now + SESSION_MS).toISOString(), hash });
		}
		return this.core.services.user.getUser(session.username);
	}

	/** End the session behind the token; an unknown token is a no-op. */
	logout(token: string): void {
		this.core.db.query("DELETE FROM sessions WHERE token_hash = $hash").run({ hash: hashToken(token) });
	}

	/**
	 * Bind the browser's push subscription to the session behind the token, over any earlier one, and take it off any
	 * other session: an endpoint is one browser, and a login there leaves the old session row behind with it. The
	 * caller checked the token is live.
	 */
	setPushSubscription(token: string, device: PushDevice): void {
		this.core.db.transaction(() => {
			this.clearPushSubscription(device.endpoint);
			this.core.db
				.query("UPDATE sessions SET push_endpoint = $endpoint, push_p256dh = $p256dh, push_auth = $auth WHERE token_hash = $hash")
				.run({ endpoint: device.endpoint, ...device.keys, hash: hashToken(token) });
		})();
	}

	/** Take the push subscription off the session behind the token; a session without one is a no-op. */
	removePushSubscription(token: string): void {
		this.core.db
			.query("UPDATE sessions SET push_endpoint = NULL, push_p256dh = NULL, push_auth = NULL WHERE token_hash = $hash")
			.run({ hash: hashToken(token) });
	}

	/** The subscriptions of the user's live sessions, one per device that enabled push. An expired row waits for a login to be deleted, so it is skipped here. */
	listPushSubscriptions(username: string): PushDevice[] {
		return z
			.array(z.object({ endpoint: z.string(), p256dh: z.string(), auth: z.string() }))
			.parse(
				this.core.db
					.query(
						`SELECT push_endpoint AS endpoint, push_p256dh AS p256dh, push_auth AS auth FROM sessions
						WHERE username = $username AND push_endpoint IS NOT NULL AND expires_at > $now`,
					)
					.all({ username, now: new Date().toISOString() }),
			)
			.map(({ endpoint, p256dh, auth }) => ({ endpoint, keys: { p256dh, auth } }));
	}

	/** Forget the subscription behind `endpoint`: its push service said it is gone. The session stays. */
	clearPushSubscription(endpoint: string): void {
		this.core.db
			.query("UPDATE sessions SET push_endpoint = NULL, push_p256dh = NULL, push_auth = NULL WHERE push_endpoint = $endpoint")
			.run({ endpoint });
	}

	/** End every session of every user; call inside the caller's transaction. */
	deleteAllSessions(): void {
		this.core.db.run("DELETE FROM sessions");
	}

	/** End the user's sessions except the one behind `keepToken`; call inside the caller's transaction. */
	deleteOtherSessions(username: string, keepToken: string): void {
		this.core.db
			.query("DELETE FROM sessions WHERE username = $username AND token_hash <> $keep")
			.run({ username, keep: hashToken(keepToken) });
	}
}
