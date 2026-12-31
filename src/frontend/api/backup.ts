// The backup files and the check of the database schema; admin only.
import { queryOptions, useMutation } from "@tanstack/react-query";
import { ops } from "#shared/api/index.ts";
import { Backup, type BackupRename, type BackupUpload } from "#shared/models/backup.ts";
import { call, postForm } from "@/lib/httpClient.ts";
import { endSession, queryClient } from "@/lib/queryClient.ts";

/** The backup files, newest last event first; admin only. */
export function listBackups() {
	return queryOptions({
		queryKey: ["admin", "backups"],
		queryFn: () => call(ops.backup.listBackups),
	});
}

/** How the live database differs from the build's schema, empty when it matches; admin only. */
export function checkSchema() {
	return queryOptions({
		queryKey: ["admin", "schema"],
		queryFn: () => call(ops.backup.checkSchema),
	});
}

/** Makes a backup file of the whole database; admin only. */
export function useCreateBackup() {
	return useMutation({
		mutationFn: () => call(ops.backup.createBackup),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Renames the backup `name`; admin only. */
export function useRenameBackup(name: string) {
	return useMutation({
		mutationFn: (input: BackupRename) => call(ops.backup.renameBackup, { params: { name }, body: input }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Adds an uploaded file to the list under `name`; admin only. The file must be a taskwe database and the name free. */
export function useUploadBackup() {
	return useMutation({
		mutationFn: async (input: BackupUpload & { file: File }): Promise<Backup> => {
			const body = new FormData();
			body.append("file", input.file);
			body.append("name", input.name);
			return Backup.parse(await postForm("/api/admin/backups/upload", body));
		},
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/** Removes the backup `name`; admin only. */
export function useDeleteBackup() {
	return useMutation({
		mutationFn: (name: string) => call(ops.backup.deleteBackup, { params: { name } }),
		onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "backups"] }),
	});
}

/**
 * Replaces the database with the backup `name` of the list; admin only. The answer is the backup made before. Every
 * session ends with it, so the user is set to null as after a logout, and AuthLayout forgets the rest and leaves for
 * the login page.
 */
export function useRestoreBackup() {
	return useMutation({
		mutationFn: (name: string) => call(ops.backup.restoreBackup, { params: { name } }),
		onSuccess: () => endSession(),
	});
}
