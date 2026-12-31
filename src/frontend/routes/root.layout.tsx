import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext } from "@tanstack/react-router";
import { NotFoundPage } from "@/components/ui/NotFoundPage.tsx";
import type { load } from "@/lib/queryClient.ts";

/** `load` is a loader's read of a query: the cache first, see `load` in lib/queryClient.ts. */
export const Route = createRootRouteWithContext<{ queryClient: QueryClient; load: typeof load }>()({
	notFoundComponent: NotFoundPage,
});
