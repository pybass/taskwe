import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { SESSION_MS } from "../../core/features/auth/service.ts";
import { SESSION_COOKIE, serve } from "../http.ts";

/**
 * `maxAge` 0 clears the cookie. `Secure` comes from the server's site URL, since behind the proxy every request is
 * plain HTTP.
 */
function sessionCookie(secure: boolean, token: string, maxAge: number): string {
	return Bun.Cookie.from(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge, secure }).serialize();
}

/** The routes of the session and of the caller's own account: they set and clear the cookie. */
export function createAuthRoutes(gate: AccessGate, secureCookie: boolean) {
	return serve(ops.auth, {
		login: (_, { body: { username, password }, headers }) => {
			const { user, token } = gate.login(username, password);
			headers.set("Set-Cookie", sessionCookie(secureCookie, token, SESSION_MS / 1000));
			return user;
		},
		getSetupState: () => gate.getSetupState(),
		setup: (_, { body, headers }) => {
			const { user, token } = gate.setup(body);
			headers.set("Set-Cookie", sessionCookie(secureCookie, token, SESSION_MS / 1000));
			return user;
		},
		// A stale or missing cookie still ends cleared.
		logout: (token, { headers }) => {
			gate.logout(token);
			headers.set("Set-Cookie", sessionCookie(secureCookie, "", 0));
		},
		// Called on every load of the app, so the cookie is set again with a full Max-Age: the server moves the
		// session's expiry forward on use, and the cookie must not end before it.
		getCurrentUser: (token, { headers }) => {
			const user = gate.getCurrentUser(token);
			headers.set("Set-Cookie", sessionCookie(secureCookie, token, SESSION_MS / 1000));
			return user;
		},
		changePassword: (token, { body }) => gate.changePassword(token, body),
	});
}
