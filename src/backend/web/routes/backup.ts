import { z } from "zod";
import { ops } from "#shared/api/index.ts";
import { BackupName } from "#shared/models/backup.ts";
import type { Api } from "../../core/api.ts";
import { AppError } from "../../core/errors.ts";
import { handle, mergeRoutes, serve, sessionToken } from "../http.ts";

/** The routes of the backups, the upload and the download of a file included. */
export function createBackupRoutes(api: Api) {
	const operations = serve(ops.backup, {
		listBackups: (token) => api.listBackups(token),
		createBackup: (token) => api.createBackup(token),
		renameBackup: (token, { params, body }) => api.renameBackup(token, params.name, body.name),
		deleteBackup: (token, { params }) => api.deleteBackup(token, params.name),
		restoreBackup: (token, { params }) => api.restoreBackup(token, params.name),
		checkSchema: (token) => api.checkSchema(token),
	});
	return mergeRoutes(operations, {
		"/api/admin/backups/upload": {
			// A multipart body with the file in the field `file` and its `BackupName` in the field `name`.
			POST: handle(async (req) => {
				const form = await req.formData().catch((e: unknown) => {
					throw new AppError("invalid_request", "Expected a multipart form body.", { cause: e });
				});
				const file = form.get("file");
				if (!(file instanceof Blob)) throw new AppError("invalid_request", "Expected a file in the field `file`.");
				const name = BackupName.safeParse(form.get("name"));
				if (!name.success) throw new AppError("invalid_request", "Expected a backup name in the field `name`.");
				const backup = api.uploadBackup(sessionToken(req), name.data, new Uint8Array(await file.arrayBuffer()));
				return Response.json(backup, { status: 201 });
			}),
		},
		"/api/admin/backups/:name": {
			// The file as a download under its own name, so the browser saves it as the list shows it.
			GET: handle((req) => {
				const { name } = z.object({ name: z.string() }).parse(req.params);
				const path = api.getBackupPath(sessionToken(req), name);
				return new Response(Bun.file(path), { headers: { "content-disposition": `attachment; filename="${name}"` } });
			}),
		},
	});
}
