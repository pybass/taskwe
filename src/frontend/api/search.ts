import { queryOptions } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import type { SearchQuery } from "#shared/models/search.ts";
import { call } from "@/lib/httpClient.ts";

/** One page of search results; under the tasks key, so every task write invalidates it. */
export function searchTasks(query: SearchQuery) {
	return queryOptions({
		queryKey: ["tasks", "search", query],
		queryFn: () => call(ops.search.searchTasks, { query }),
	});
}
