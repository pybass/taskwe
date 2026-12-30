import { SearchPage, SearchQuery } from "#shared/models/search.ts";
import { operations } from "#shared/operation.ts";

/** The text search over the tasks the caller reads. */
export const searchApi = operations({
	searchTasks: { method: "GET", path: "/api/search", query: SearchQuery, lists: ["tag"], answer: SearchPage },
});
