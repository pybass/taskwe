import { z } from "zod";
import { Draft, type DraftFields } from "#shared/models/draft.ts";
import type { Core } from "../../core.ts";
import { jsonText } from "../../db/json.ts";
import { AppError } from "../../errors.ts";

const DRAFT_COLUMNS = "number, author, data, created_at AS createdAt, updated_at AS updatedAt";

/** A row of `DRAFT_COLUMNS`: the fields are JSON text in `data`. */
const DraftRow = Draft.pick({ number: true, author: true, createdAt: true, updatedAt: true })
	.extend({ data: jsonText.pipe(z.record(z.string(), z.unknown())) })
	.transform(({ data, ...row }) => ({ ...data, ...row }))
	.pipe(Draft);

/** The times of a draft as a form read them: `createdAt` says which draft it opened, `updatedAt` which version of it. */
type OpenedDraft = Pick<Draft, "createdAt" | "updatedAt">;

/** A `not_found` when `draft` is not the one a form opened, created at `createdAt`, but a later one with its number. */
function assertSameDraft(draft: Draft, createdAt: string): void {
	if (draft.createdAt !== createdAt) {
		throw new AppError("not_found", `The draft you opened is gone. Draft ${draft.number} is another draft now.`);
	}
}

/** An `invalid_request` when `draft` was written after a form read it, at `updatedAt`. */
function assertUnchanged(draft: Draft, updatedAt: string): void {
	if (draft.updatedAt !== updatedAt) {
		throw new AppError("invalid_request", "The draft has changed since you opened it. Open it again to see it as it is now.");
	}
}

/**
 * Owner of the `drafts` table: the drafts of new tasks, by their author or the agent of the chat. Writes no event. Writes
 * `users.draft_cycle_position` of the user service too: it numbers the drafts of the user and says nothing about the user.
 */
export class DraftService {
	constructor(private readonly core: Core) {}

	/** The drafts of `author`, last written first. */
	listDrafts(author: string): Draft[] {
		return this.core.db
			.query(`SELECT ${DRAFT_COLUMNS} FROM drafts WHERE author = $author ORDER BY updated_at DESC, number DESC`)
			.all({ author })
			.map((row) => DraftRow.parse(row));
	}

	/** The draft `draftNumber` of `author`, or null when there is none. */
	private findDraft(author: string, draftNumber: number): Draft | null {
		const row = this.core.db
			.query(`SELECT ${DRAFT_COLUMNS} FROM drafts WHERE author = $author AND number = $draftNumber`)
			.get({ author, draftNumber });
		return row === null ? null : DraftRow.parse(row);
	}

	/** The draft `draftNumber` of `author`; a missing one is a `not_found`. */
	getDraft(author: string, draftNumber: number): Draft {
		const draft = this.findDraft(author, draftNumber);
		if (draft === null) throw new AppError("not_found", `No draft ${draftNumber}`);
		return draft;
	}

	/** A new draft of `author` under the next number, checked as a new task, `TaskService.checkNewTask`. */
	createDraft(author: string, fields: DraftFields): Draft {
		this.core.services.task.checkNewTask(author, fields);
		return this.core.db.transaction(() => {
			const draftNumber = this.takeNumber(author);
			this.core.db
				.query(
					"INSERT INTO drafts (author, number, data, created_at, updated_at) VALUES ($author, $draftNumber, $data, $now, $now)",
				)
				.run({ author, draftNumber, data: JSON.stringify(fields), now: new Date().toISOString() });
			return this.getDraft(author, draftNumber);
		})();
	}

	/**
	 * The number of the next draft of `author`, as `DraftNumber` says, in the transaction of its insert. Moves the
	 * author's place in the circle, unless the number is from 100 up.
	 */
	private takeNumber(author: string): number {
		const { position } = z
			.object({ position: z.int() })
			.parse(this.core.db.query("SELECT draft_cycle_position AS position FROM users WHERE username = $author").get({ author }));
		const used = new Set(
			z
				.array(z.object({ number: z.int() }))
				.parse(this.core.db.query("SELECT number FROM drafts WHERE author = $author").all({ author }))
				.map((row) => row.number),
		);
		for (let step = 0; step < 99; step++) {
			const draftNumber = ((position + step) % 99) + 1;
			if (used.has(draftNumber)) continue;
			this.core.db
				.query("UPDATE users SET draft_cycle_position = $draftNumber WHERE username = $author")
				.run({ draftNumber, author });
			return draftNumber;
		}
		let draftNumber = 100;
		while (used.has(draftNumber)) draftNumber++;
		return draftNumber;
	}

	/**
	 * Replace every field of the draft `draftNumber` of `author`, checked as a new task; a missing one is a
	 * `not_found`. With `opened`, the draft as a form read it, a draft written since is refused, and another draft
	 * under the number is a `not_found`.
	 */
	updateDraft(author: string, draftNumber: number, fields: DraftFields, opened?: OpenedDraft): Draft {
		const draft = this.getDraft(author, draftNumber);
		if (opened !== undefined) {
			assertSameDraft(draft, opened.createdAt);
			assertUnchanged(draft, opened.updatedAt);
		}
		this.core.services.task.checkNewTask(author, fields);
		this.core.db
			.query("UPDATE drafts SET data = $data, updated_at = $now WHERE author = $author AND number = $draftNumber")
			.run({ data: JSON.stringify(fields), now: new Date().toISOString(), author, draftNumber });
		return this.getDraft(author, draftNumber);
	}

	/**
	 * Rename the tag `from` to `to` in every draft of every user, for `TagService.updateTag`, in its transaction. A draft
	 * that has the name `to` too, left from a deleted tag, keeps it once. The drafts' `updatedAt` stays.
	 */
	renameTag(from: string, to: string): void {
		this.core.db
			.query(
				`UPDATE drafts SET data = json_set(data, '$.tags', json((
					SELECT json_group_array(DISTINCT iif(value = $from, $to, value))
					FROM json_each(drafts.data, '$.tags')
				)))
				WHERE $from IN (SELECT value FROM json_each(drafts.data, '$.tags'))`,
			)
			.run({ from, to });
	}

	/**
	 * Delete the draft `draftNumber` of `author`; a missing one is a `not_found`. With `createdAt`, that of the draft a
	 * form opened, so is another draft under the number.
	 */
	deleteDraft(author: string, draftNumber: number, createdAt?: string): void {
		const draft = this.getDraft(author, draftNumber);
		if (createdAt !== undefined) assertSameDraft(draft, createdAt);
		this.core.db.query("DELETE FROM drafts WHERE author = $author AND number = $draftNumber").run({ author, draftNumber });
	}

	/**
	 * Delete the draft `draftNumber` of `author` for the task made from it, in the transaction of that write: a draft
	 * written after the form read it, as `opened`, is refused, which undoes the task. One that is gone passes, and another
	 * draft under its number stays.
	 */
	consumeDraft(author: string, draftNumber: number, opened: OpenedDraft): void {
		const draft = this.findDraft(author, draftNumber);
		if (draft === null || draft.createdAt !== opened.createdAt) return;
		assertUnchanged(draft, opened.updatedAt);
		this.deleteDraft(author, draftNumber);
	}
}
