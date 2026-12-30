import { useSuspenseQuery } from "@tanstack/react-query";
import type { Tag, TagGroup } from "#shared/models/tag.ts";
import type { User } from "#shared/models/user.ts";
import { currentUser, listTagGroups, listTags, listUsers } from "./queries.ts";

// Only what the auth route's loader put in the cache, so any page under it reads these without a request.
// A page reads its own route's data with useSuspenseQuery(api.queries.x()), the call its loader prefetched.

/** Null after a logout or an ended session, until AuthLayout navigates to /login; it renders nothing then. */
export function useOptionalCurrentUser(): User | null {
	return useSuspenseQuery(currentUser()).data;
}

/** For pages under the auth route. The guard in AuthLayout makes the throw unreachable. */
export function useCurrentUser(): User {
	const user = useOptionalCurrentUser();
	if (user === null) throw new Error("No current user");
	return user;
}

export function useUsers(): User[] {
	return useSuspenseQuery(listUsers()).data;
}

/** The tag list, in the order every list of tags and the badges on a task follow. */
export function useTags(): Tag[] {
	return useSuspenseQuery(listTags()).data;
}

/** The groups of tags, in their order. */
export function useTagGroups(): TagGroup[] {
	return useSuspenseQuery(listTagGroups()).data;
}
