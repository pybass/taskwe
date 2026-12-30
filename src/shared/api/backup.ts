import { z } from "zod";
import { Backup, BackupRename, SchemaDifferences } from "#shared/models/backup.ts";
import { operations } from "#shared/operation.ts";

// Not `BackupFileName`: a name that is not one is a backup that does not exist, a `not_found`, not a wrong request.
const params = { name: z.string() };

/** The backups, for an admin. The upload and the download of a file are not here: they are not JSON. */
export const backupApi = operations({
	listBackups: { method: "GET", path: "/api/admin/backups", answer: z.array(Backup) },
	createBackup: { method: "POST", path: "/api/admin/backups", answer: Backup },
	renameBackup: { method: "PATCH", path: "/api/admin/backups/:name", params, body: BackupRename, answer: Backup },
	deleteBackup: { method: "DELETE", path: "/api/admin/backups/:name", params },
	// The answer is the backup made before the restore.
	restoreBackup: { method: "POST", path: "/api/admin/backups/:name/restore", params, answer: Backup },
	checkSchema: { method: "GET", path: "/api/admin/schema", answer: SchemaDifferences },
});
