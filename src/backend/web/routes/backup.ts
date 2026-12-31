import { z } from "zod";
import { ops } from "#shared/api/index.ts";
import { BackupName } from "#shared/models/backup.ts";
import type { AccessGate } from "../../core/accessGate.ts";
import { AppError } from "../../core/errors.ts";
import { handle, mergeRoutes, serve, sessionToken } from "../http.ts";

/** The routes of the backups, the upload and the download of a file included. */
export function createBackupRoutes(gate: AccessGate) {
	const operations = serve(ops.backup, {
		listBackups: (token) => gate.listBackups(token),
		createBackup: (token) => gate.createBackup(token),
		renameBackup: (token, { params, body }) => gate.renameBackup(token, params.name, body.name),
		deleteBackup: (token, { params }) => gate.deleteBackup(token, params.name),
		restoreBackup: (token, { params }) => gate.restoreBackup(token, params.name),
		checkSchema: (token) => gate.checkSchema(token),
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
				const backup = gate.uploadBackup(sessionToken(req), name.data, new Uint8Array(await file.arrayBuffer()));
				return Response.json(backup, { status: 201 });
			}),
		},
		"/api/admin/backups/:name": {
			// The file as a download under its own name, so the browser saves it as the list shows it.
			GET: handle((req) => {
				const { name } = z.object({ name: z.string() }).parse(req.params);
				const path = gate.getBackupPath(sessionToken(req), name);
				return new Response(Bun.file(path), { headers: { "content-disposition": `attachment; filename="${name}"` } });
			}),
		},
	});
}
