import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { AppError } from "../../core/errors.ts";
import { SESSION_MS } from "../../core/features/session/service.ts";
import { SESSION_COOKIE, serve } from "../http.ts";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

/**
 * `maxAge` 0 clears the cookie. `Secure` comes from the server's site URL, since behind the proxy every request is
 * plain HTTP.
 */
function sessionCookie(secure: boolean, token: string, maxAge: number): string {
	return Bun.Cookie.from(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge, secure }).serialize();
}

/**
 * The times of the failed logins per username within the window, in memory: a restart forgets them. Keyed by
 * username, not by address, since behind the proxy every request has one address. Only a known username costs a
 * password hash, so the cap bounds the hashing an attacker can cause per user; it also locks a user out after 5
 * wrong passwords. Swept on every login, so the map holds at most the usernames tried in the last window.
 */
const loginFailures = new Map<string, number[]>();

function sweepLoginFailures(now: number): void {
	for (const [username, times] of loginFailures) {
		const recent = times.filter((time) => now - time < LOGIN_WINDOW_MS);
		if (recent.length === 0) loginFailures.delete(username);
		else loginFailures.set(username, recent);
	}
}

/** The routes of the session and of the caller's own account: they set and clear the cookie, and limit the failed logins. */
export function createAuthRoutes(api: Api, secureCookie: boolean) {
	return serve(ops.auth, {
		login: (_, { body: { username, password }, headers }) => {
			const now = Date.now();
			sweepLoginFailures(now);
			const failures = loginFailures.get(username) ?? [];
			if (failures.length >= LOGIN_MAX_FAILURES) {
				throw new AppError("invalid_request", "Too many failed logins. Try again in 15 minutes.");
			}
			const result = api.login(username, password);
			if (result === null) {
				loginFailures.set(username, [...failures, now]);
				// Not `unauthorized`, which tells a client that a session has ended.
				throw new AppError("invalid_request", "Wrong username or password.");
			}
			loginFailures.delete(username);
			headers.set("Set-Cookie", sessionCookie(secureCookie, result.token, SESSION_MS / 1000));
			return result.user;
		},
		getSetupState: () => api.getSetupState(),
		setup: (_, { body, headers }) => {
			const { user, token } = api.setup(body);
			headers.set("Set-Cookie", sessionCookie(secureCookie, token, SESSION_MS / 1000));
			return user;
		},
		// A stale or missing cookie still ends cleared.
		logout: (token, { headers }) => {
			api.logout(token);
			headers.set("Set-Cookie", sessionCookie(secureCookie, "", 0));
		},
		// Called on every load of the app, so the cookie is set again with a full Max-Age: the server moves the
		// session's expiry forward on use, and the cookie must not end before it.
		getCurrentUser: (token, { headers }) => {
			const user = api.getCurrentUser(token);
			headers.set("Set-Cookie", sessionCookie(secureCookie, token, SESSION_MS / 1000));
			return user;
		},
		changePassword: (token, { body }) => api.changePassword(token, body),
	});
}
