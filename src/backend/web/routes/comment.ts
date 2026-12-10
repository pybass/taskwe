import { CommentPatch } from "#shared/comment.ts";
import type { Api } from "../../core/api.ts";
import { parseId, readJson, routes, withToken } from "../http.ts";

export function createCommentRoutes(api: Api) {
	return routes({
		"/api/tasks/:taskId/comments/:number": {
			PATCH: withToken(async (token, req) =>
				Response.json(
					api.updateComment(
						token,
						parseId(req.params.taskId),
						parseId(req.params.number, "comment number"),
						await readJson(req, CommentPatch),
					),
				),
			),
		},
	});
}
