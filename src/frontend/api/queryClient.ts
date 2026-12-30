import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { persistQueryClient, removeOldestQuery } from "@tanstack/query-persist-client-core";
import {
	type DefaultError,
	MutationCache,
	QueryCache,
	QueryClient,
	type QueryExecuteOptions,
	type QueryKey,
} from "@tanstack/react-query";
import { ApiError } from "./httpClient.ts";

const WEEK = 7 * 24 * 60 * 60 * 1000;

// An `unauthorized` from any request means the session ended: the user goes to null, and AuthLayout forgets the rest and leaves for
// the login page, so no page keeps showing a cached copy the server no longer gives this browser.
const endSessionOnUnauthorized = (error: Error) => {
	if (error instanceof ApiError && error.code === "unauthorized") queryClient.setQueryData(["currentUser"], null);
};

// No retries: a 4xx is final, and the API is on the same host, so a failed request is not a passing network glitch.
// `networkMode: "always"`: without a network a request fails at once with a NetworkError instead of waiting for the
// browser to report one, so a page with nothing cached shows the error and a write does not hang on its button.
// `gcTime`: an unobserved query lives a week, so what one open of the app loaded is still in the persisted copy at
// the next.
export const queryClient = new QueryClient({
	queryCache: new QueryCache({ onError: endSessionOnUnauthorized }),
	mutationCache: new MutationCache({ onError: endSessionOnUnauthorized }),
	defaultOptions: { queries: { retry: false, networkMode: "always", gcTime: WEEK }, mutations: { networkMode: "always" } },
});

/**
 * Keeps a copy of the cache in localStorage, so the app opens with what it showed last, with no network too.
 * Resolves once the last copy is back in the cache; the app renders after it, so the loaders find it. It never rejects:
 * a copy that cannot be read is deleted and logged, and the app starts without it. The copy is
 * dropped after a week, and on a new build: restored data skips the schemas, so a copy from another build could carry
 * shapes the code no longer reads. The build is known by the hashed URL of the page's one script, not by
 * `import.meta.url`, which never changes in development. Past localStorage's quota, the oldest queries are left out of
 * the copy until it fits.
 * A query whose last refetch failed is still copied with the data it has, as after a start without a network. The exception
 * is a record the server no longer gives the user, `forbidden` or `not_found`.
 */
export const cacheRestored = persistQueryClient({
	queryClient,
	persister: createAsyncStoragePersister({ storage: localStorage, key: "taskwe-cache", retry: removeOldestQuery }),
	maxAge: WEEK,
	buster: document.scripts[0]?.src,
	dehydrateOptions: {
		shouldDehydrateQuery: ({ state: { data, error } }) =>
			data !== undefined && !(error instanceof ApiError && (error.code === "forbidden" || error.code === "not_found")),
	},
})[1].catch((error: unknown) => console.error("The saved copy of the query cache cannot be read", error));

/**
 * A route loader's read: the cached data when there is any, however old, else a fetch. The page's own
 * `useSuspenseQuery` of the same options refetches it on mount, so a page opens at once with what its last visit
 * showed and refreshes behind, and opens on the cache alone without a network.
 */
export function load<TQueryFnData, TError = DefaultError, TData = TQueryFnData, TQueryKey extends QueryKey = QueryKey>(
	options: QueryExecuteOptions<TQueryFnData, TError, TData, TQueryFnData, TQueryKey>,
): Promise<TData> {
	return queryClient.query({ ...options, staleTime: "static" });
}

/**
 * After a task write, the user's own or one a push tells of: everything keyed by task goes stale, the lists and the
 * counts included, and the notifications, whose entries show the task as it is now.
 */
export function invalidateTaskQueries(): Promise<unknown> {
	return Promise.all([
		queryClient.invalidateQueries({ queryKey: ["tasks"] }),
		queryClient.invalidateQueries({ queryKey: ["notifications"] }),
	]);
}

/** Forgets every record but the current user, and so the persisted copy: nothing of a session stays on the device after it. */
export function forgetSession(): void {
	queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "currentUser" });
}

/** Forgets every record of the task `taskId`, so a task the user no longer reads leaves no copy on the device. */
export function forgetTask(taskId: number): void {
	queryClient.removeQueries({ queryKey: ["tasks", taskId] });
}
