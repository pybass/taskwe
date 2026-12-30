import * as cache from "./cache.ts";
import * as mutations from "./mutations.ts";
import * as queries from "./queries.ts";

/** The one import for pages, layouts, and the router: `api.queries.*` in loaders, `api.cache.*` and `api.mutations.*` in components. */
export const api = { queries, mutations, cache };

export { canReload, holdReload } from "./build.ts";
export { useOffline } from "./connection.ts";
export { ApiError, NetworkError } from "./httpClient.ts";
export { MARK_TASK_READ, UPDATE_TASK } from "./mutations.ts";
export { cacheRestored, forgetSession, forgetTask, invalidateTaskQueries, load, queryClient } from "./queryClient.ts";
