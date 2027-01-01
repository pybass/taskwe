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

declare module "@tanstack/react-query" {
	interface Register {
		/** `background`: a page sends the write on its own as it opens, and again after a reload, so a reload need not wait for it. */
		mutationMeta: { background?: boolean };
	}
}

/** The key of the query of the current user, whose data is null when there is no session. */
export const CURRENT_USER_KEY = ["currentUser"];

/**
 * Sets the current user to null, once the session has ended: AuthLayout then forgets the rest and leaves for the login
 * page, so no page keeps showing a cached copy the server no longer gives this browser.
 */
export function endSession(): void {
	queryClient.setQueryData(CURRENT_USER_KEY, null);
}

// An `unauthorized` from any request means the session ended.
const endSessionOnUnauthorized = (error: Error) => {
	if (error instanceof ApiError && error.code === "unauthorized") endSession();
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

/** Writes the copy of the cache, at most once a second: what changed in the last second may not be in it yet. */
const persister = createAsyncStoragePersister({ storage: localStorage, key: "query-cache", retry: removeOldestQuery });

/**
 * Keeps a copy of the cache in localStorage, so the app opens with what it showed last, with no network too.
 * Resolves once the last copy is back in the cache; the app renders after it, so the loaders find it. It never rejects:
 * a copy that cannot be read is deleted and logged, and the app starts without it. The copy is
 * dropped after a week, and on a new build: restored data skips the schemas, so a copy from another build could carry
 * shapes the code no longer reads. The build is known by the hashed URL of the page's one script, not by
 * `import.meta.url`, which never changes in development. Past localStorage's quota, the oldest queries are left out of
 * the copy until it fits.
 * A query whose last refetch failed is still copied with the data it has, as after a start without a network. Two
 * exceptions: a record the server no longer gives the user, `forbidden` or `not_found`, and the null of no current user,
 * since a page loaded right after a login would find it and ask for the login again.
 */
export const cacheRestored = persistQueryClient({
	queryClient,
	persister,
	maxAge: WEEK,
	buster: document.scripts[0]?.src,
	dehydrateOptions: {
		shouldDehydrateQuery: ({ queryKey, state: { data, error } }) =>
			data !== undefined &&
			!(data === null && queryKey[0] === CURRENT_USER_KEY[0]) &&
			!(error instanceof ApiError && (error.code === "forbidden" || error.code === "not_found")),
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
 * Forgets every record but the current user, and deletes the copy in localStorage: nothing of a session stays on the
 * device after it. The copy goes at once, with any write of it still waiting, since the user may close the page right after
 * a logout.
 */
export function forgetSession(): void {
	queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== CURRENT_USER_KEY[0] });
	persister.removeClient();
}
