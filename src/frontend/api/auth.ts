// The session, and the account of the current user.
import { queryOptions, useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { Credentials, PasswordChange, Setup } from "#shared/models/auth.ts";
import type { User } from "#shared/models/user.ts";
import { ApiError, call } from "@/lib/httpClient.ts";
import { CURRENT_USER_KEY, endSession, queryClient } from "@/lib/queryClient.ts";

/** The logged-in user, or null. Never goes stale: login and logout write it directly, and AuthLayout refetches it once per open of the app. */
export function getCurrentUser() {
	return queryOptions({
		queryKey: CURRENT_USER_KEY,
		queryFn: async (): Promise<User | null> => {
			try {
				return await call(ops.auth.getCurrentUser);
			} catch (e) {
				if (e instanceof ApiError && e.code === "unauthorized") return null;
				throw e;
			}
		},
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: Number.POSITIVE_INFINITY,
	});
}

/**
 * Whether the database has no user yet, so the login page leads to `/setup`. Read fresh on each open of the login or
 * the setup page, never kept: a second browser may have made the admin meanwhile.
 */
export function getSetupState() {
	return queryOptions({
		queryKey: ["setup"],
		queryFn: () => call(ops.auth.getSetupState),
		gcTime: 0,
	});
}

/** Null after a logout or an ended session, until AuthLayout navigates to /login; it renders nothing then. */
export function useOptionalCurrentUser(): User | null {
	return useSuspenseQuery(getCurrentUser()).data;
}

/** For pages under the auth route. The guard in AuthLayout makes the throw unreachable. */
export function useCurrentUser(): User {
	const user = useOptionalCurrentUser();
	if (user === null) throw new Error("No current user");
	return user;
}

export function useLogin() {
	return useMutation({
		mutationFn: (credentials: Credentials) => call(ops.auth.login, { body: credentials }),
		onSuccess: (user) => {
			// Drop what a previous user left in the cache; nothing observes it on the login page. The login answer is the user.
			queryClient.removeQueries();
			queryClient.setQueryData(CURRENT_USER_KEY, user);
		},
	});
}

export function useLogout() {
	return useMutation({
		mutationFn: () => call(ops.auth.logout),
		// Set to null rather than removed: the auth layout still observes this query, and forgets the rest on the null.
		onSuccess: () => endSession(),
	});
}

/** Creates the first admin of an empty database and logs them in, as `useLogin` does. Refused once any user exists. */
export function useSetup() {
	return useMutation({
		mutationFn: (input: Setup) => call(ops.auth.setup, { body: input }),
		onSuccess: (user) => {
			queryClient.removeQueries();
			queryClient.setQueryData(CURRENT_USER_KEY, user);
		},
	});
}

/** Changes the current user's password; nothing cached changes, and this session stays. */
export function useChangePassword() {
	return useMutation({ mutationFn: (input: PasswordChange) => call(ops.auth.changePassword, { body: input }) });
}
