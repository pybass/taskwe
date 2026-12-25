// Run the server for development. `bun --watch` restarts it when a file it imports changes, and turns on Bun's
// development mode, where the browser gets a frontend change by itself.
import { watch } from "node:fs";

/** Bring routeTree.gen.ts up to date with the routes. Under Node the CLI prints a warning about the import cycle in @tanstack/router-core; under Bun it does not. */
function generateRouteTree(): void {
	Bun.spawnSync(["bunx", "--bun", "tsr", "generate"], { stdout: "inherit", stderr: "inherit" });
}

generateRouteTree();
Bun.spawn(["bun", "--watch", "--no-clear-screen", "src/backend/main.ts"], { stdout: "inherit", stderr: "inherit" });
let timer: ReturnType<typeof setTimeout> | undefined;
// Not `tsr watch`: it loads routes.ts once, so it misses every later change of the route list.
watch("src/frontend/routes", { recursive: true }, () => {
	clearTimeout(timer);
	// One run per burst of saves.
	timer = setTimeout(generateRouteTree, 100);
});
