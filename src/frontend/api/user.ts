// The users of the app.
import { queryOptions, useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { NewUser, PasswordSet, User } from "#shared/models/user.ts";
import { call } from "@/lib/httpClient.ts";
import { queryClient } from "@/lib/queryClient.ts";

export function listUsers() {
	return queryOptions({
		queryKey: ["users"],
		queryFn: () => call(ops.user.listUsers),
	});
}

/** The users, which the auth layout loads, so any page under it reads them without a request. */
export function useUsers(): User[] {
	return useSuspenseQuery(listUsers()).data;
}

/** Sets another user's admin flag; admin only. */
export function useSetAdmin(username: string) {
	return useMutation({
		mutationFn: (isAdmin: boolean) => call(ops.user.setAdmin, { params: { username }, body: { isAdmin } }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
	});
}

/** Sets any user's password; admin only. That user is logged out everywhere. */
export function useSetPassword(username: string) {
	return useMutation({ mutationFn: (input: PasswordSet) => call(ops.user.setPassword, { params: { username }, body: input }) });
}

export function useCreateUser() {
	return useMutation({
		mutationFn: (input: NewUser) => call(ops.user.createUser, { body: input }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
	});
}
