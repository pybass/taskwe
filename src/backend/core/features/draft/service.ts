import { z } from "zod";
import { Draft, DraftFields } from "#shared/draft.ts";
import type { Core } from "../../core.ts";
import { jsonText } from "../../db/json.ts";
import { InvalidOperationError, NotFoundError } from "../../errors.ts";

const DRAFT_COLUMNS = "id, author, data, created_at AS createdAt, updated_at AS updatedAt";

/** A row of `DRAFT_COLUMNS`: the fields are JSON text in `data`. */
const DraftRow = z
	.object({ id: z.int(), author: z.string(), data: jsonText.pipe(DraftFields), createdAt: z.string(), updatedAt: z.string() })
	.transform(({ data, ...row }) => Draft.parse({ ...data, ...row }));

/** An InvalidOperationError when `draft` was written after a form read it, at `readAt`. */
function assertUnchanged(draft: Draft, readAt: string): void {
	if (draft.updatedAt !== readAt) {
		throw new InvalidOperationError("The draft has changed since you opened it. Open it again to see it as it is now.");
	}
}

/** Owner of the `drafts` table: the drafts of new tasks, by their author or the agent of the chat. Writes no event. */
export class DraftService {
	constructor(private readonly core: Core) {}

	/** The drafts of `author`, last written first. */
	listDrafts(author: string): Draft[] {
		return this.core.db
			.query(`SELECT ${DRAFT_COLUMNS} FROM drafts WHERE author = $author ORDER BY updated_at DESC, id DESC`)
			.all({ author })
			.map((row) => DraftRow.parse(row));
	}

	/** The draft `draftId` of `author`, or null when it is missing or another user's. */
	private findDraft(author: string, draftId: number): Draft | null {
		const row = this.core.db
			.query(`SELECT ${DRAFT_COLUMNS} FROM drafts WHERE id = $draftId AND author = $author`)
			.get({ draftId, author });
		return row === null ? null : DraftRow.parse(row);
	}

	/** The draft `draftId` of `author`; another user's draft is a NotFoundError too, so an id tells nothing. */
	getDraft(author: string, draftId: number): Draft {
		const draft = this.findDraft(author, draftId);
		if (draft === null) throw new NotFoundError(`No draft ${draftId}`);
		return draft;
	}

	/** A new draft of `author`, checked as a new task, `TaskService.checkNewTask`. */
	createDraft(author: string, fields: DraftFields): Draft {
		this.core.services.task.checkNewTask(author, fields);
		const now = new Date().toISOString();
		const { lastInsertRowid } = this.core.db
			.query("INSERT INTO drafts (author, data, created_at, updated_at) VALUES ($author, $data, $now, $now)")
			.run({ author, data: JSON.stringify(fields), now });
		return this.getDraft(author, Number(lastInsertRowid));
	}

	/**
	 * Replace every field of the draft `draftId` of `author`, checked as a new task; another's is a NotFoundError. With
	 * `readAt`, the `updatedAt` a form read, a draft written since is refused.
	 */
	updateDraft(author: string, draftId: number, fields: DraftFields, readAt?: string): Draft {
		const draft = this.getDraft(author, draftId);
		if (readAt !== undefined) assertUnchanged(draft, readAt);
		this.core.services.task.checkNewTask(author, fields);
		this.core.db
			.query("UPDATE drafts SET data = $data, updated_at = $now WHERE id = $draftId")
			.run({ data: JSON.stringify(fields), now: new Date().toISOString(), draftId });
		return this.getDraft(author, draftId);
	}

	/** Delete the draft `draftId` of `author`; another's or a missing one is a NotFoundError. */
	deleteDraft(author: string, draftId: number): void {
		this.getDraft(author, draftId);
		this.core.db.query("DELETE FROM drafts WHERE id = $draftId").run({ draftId });
	}

	/**
	 * Delete the draft `draftId` of `author` for the task made from it, in the transaction of that write: a draft
	 * written after `readAt`, the `updatedAt` the form read, is refused, which undoes the task. One that is gone passes.
	 */
	consumeDraft(author: string, draftId: number, readAt: string): void {
		const draft = this.findDraft(author, draftId);
		if (draft === null) return;
		assertUnchanged(draft, readAt);
		this.deleteDraft(author, draftId);
	}
}
