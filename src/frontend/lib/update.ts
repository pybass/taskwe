import type { ParsedLocation, RegisteredRouter } from "@tanstack/react-router";
import { canReload } from "./build.ts";
import { queryClient } from "./queryClient.ts";

/** Whether the next move is the user's own; read and cleared when a move starts. */
let byUser = false;

/** Say that the `navigate` call after this one is the user's move, not the app's. A link and a step back need no call. */
export function markUserMove(): void {
	byUser = true;
}

/**
 * Once a new build is on the device, reload the page the user's next move to another path opens, so the new build takes
 * over. The moves the app makes itself, such as the one after a save, never reload: a reload would drop the toast and
 * the cleanup that follow them. A write on its way puts the reload off to a later move, since a reload would cancel it.
 * So does a move for which `skip` is true: the app names there the pages that a reload would break.
 */
export function reloadOnMove(router: RegisteredRouter, skip: (to: ParsedLocation) => boolean): void {
	// Every click sets it anew, so a move the leave guard stopped does not count for a later one.
	document.addEventListener(
		"click",
		(event) => {
			byUser = event.target instanceof Element && event.target.closest("a[href]") !== null;
		},
		{ capture: true },
	);
	router.history.subscribe(({ action }) => {
		if (action.type !== "PUSH" && action.type !== "REPLACE") byUser = true;
	});

	let reloads = false;
	router.subscribe("onBeforeNavigate", ({ pathChanged, toLocation }) => {
		reloads = byUser && pathChanged && !skip(toLocation) && canReload() && queryClient.isMutating() === 0;
		byUser = false;
	});
	// Once the new page is shown: until then the old one's leave guard is still there and would ask a second time.
	router.subscribe("onRendered", () => {
		if (!reloads) return;
		reloads = false;
		// The new page may have sent a background write already; it sends it again after the reload.
		const writes = queryClient.isMutating({ predicate: ({ meta }) => meta?.background !== true });
		if (canReload() && writes === 0) location.reload();
	});
}
