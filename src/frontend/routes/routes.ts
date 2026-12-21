import { index, layout, rootRoute, route } from "@tanstack/virtual-file-routes";

// The route tree. `tsr generate` turns it and the files it names into ../routeTree.gen.ts; a file it does not name
// is not a route, so -shared/ and -local/ folders can sit next to the pages.
export const routes = rootRoute("root.layout.tsx", [
	route("/login", "login.page.tsx"),
	route("/setup", "setup.page.tsx"),
	layout("auth", "auth/layout.tsx", [
		layout("home", "home/layout.tsx", [
			index("home/tasks/index.page.tsx"),
			route("/notifications", "home/notifications/index.page.tsx"),
			route("/drafts", "home/drafts/index.page.tsx"),
			route("/activity", "home/activity/index.page.tsx"),
			route("/chat", "home/chat/index.page.tsx"),
			route("/t/$taskId", "t/_taskId_/index.page.tsx"),
		]),
		route("/t/new", "t/new/index.page.tsx"),
		route("/search", "search/index.page.tsx"),
		route("/password", "password.page.tsx"),
		layout("admin", "admin/layout.tsx", [
			route("/admin/tags", "admin/tags/index.page.tsx"),
			route("/admin/users", "admin/users/index.page.tsx"),
			route("/admin/backups", "admin/backups/index.page.tsx"),
			route("/admin/events", "admin/events/index.page.tsx"),
		]),
	]),
]);
