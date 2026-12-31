import { ops } from "#shared/api/index.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { serve } from "../http.ts";

/** The route of the text search. */
export function createSearchRoutes(gate: AccessGate) {
	return serve(ops.search, { searchTasks: (token, { query }) => gate.searchTasks(token, query) });
}
