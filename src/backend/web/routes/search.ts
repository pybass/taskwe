import { ops } from "#shared/api/index.ts";
import type { Api } from "../../core/api.ts";
import { serve } from "../http.ts";

/** The route of the text search. */
export function createSearchRoutes(api: Api) {
	return serve(ops.search, { searchTasks: (token, { query }) => api.searchTasks(token, query) });
}
