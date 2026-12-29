import { ScrollArea, Text, TextInput } from "@mantine/core";
import { Fragment, useState } from "react";
import { api } from "@/api/index.ts";
import { GroupIcon, TagMark } from "./TagMarks.tsx";
import "./tag-checklist.css";

type Props = {
	/** The names to offer, in the order shown within a group, each as a `TagMark` with no icon. */
	names: string[];
	value: string[];
	onChange: (names: string[]) => void;
	/**
	 * The tags are those of a task, not of a filter: picking a tag unticks the other tags of its group when the group has
	 * `onePerTask`, as the write would take them off.
	 */
	onePerTask?: boolean;
};

/**
 * Tags picked from a long list, for a popover: a search box over the tags by group, a row per group with its icon and
 * its name, then its tags as chips, filled while picked. The tags with no group and the names the tag list lacks share
 * the last row. The search hides the tags that do not match and the rows left empty, and rings the first match: Enter
 * ticks or unticks it and clears the search, so a tag is picked by typing alone. The box carries `data-autofocus`, so
 * a popover that traps the focus puts it there. The list sets its own width, so the popover takes none.
 */
export function TagChecklist({ names, value, onChange, onePerTask = false }: Props) {
	const [query, setQuery] = useState("");
	const tags = api.cache.useTags();
	const groups = api.cache.useTagGroups();
	const text = query.trim().toLowerCase();
	const found = names.filter((name) => name.toLowerCase().includes(text));
	const groupOf = (name: string) => groups.find((group) => group.name === tags.find((tag) => tag.name === name)?.groupName);
	// A name with no tag, or with a group the list of groups lacks, goes to the last row, so no name is left out.
	const rows = [...groups, undefined]
		.map((group) => ({ group, names: found.filter((name) => groupOf(name) === group) }))
		.filter((row) => row.names.length > 0);
	const first = rows[0]?.names[0];
	const toggle = (name: string) => {
		if (value.includes(name)) return onChange(value.filter((entry) => entry !== name));
		const group = groupOf(name);
		const replaces = onePerTask && group?.onePerTask === true;
		onChange([...value.filter((entry) => !(replaces && groupOf(entry) === group)), name]);
	};
	return (
		<div className="tag-checklist">
			<TextInput
				placeholder="Find a tag"
				autoComplete="off"
				data-autofocus
				mb="sm"
				value={query}
				onChange={(event) => setQuery(event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
					event.preventDefault();
					if (first === undefined) return;
					toggle(first);
					setQuery("");
				}}
			/>
			<ScrollArea.Autosize mah={360} type="auto" offsetScrollbars="present">
				<div className="tag-checklist-rows">
					{rows.map((row) => (
						// A group's name is never empty, so the empty key is the last row's alone.
						<Fragment key={row.group?.name ?? ""}>
							<span className="tag-checklist-label">
								<GroupIcon group={row.group} stroke={1.5} />
								{row.group?.name ?? (groups.length > 0 ? "Other" : "Tags")}
							</span>
							<div className="tag-checklist-chips">
								{row.names.map((name) => (
									<button
										key={name}
										type="button"
										className="tag-checklist-chip"
										data-name={name}
										data-selected={value.includes(name) ? "" : undefined}
										data-first={text !== "" && name === first ? "" : undefined}
										onClick={() => toggle(name)}
									>
										<TagMark name={name} icon={false} />
									</button>
								))}
							</div>
						</Fragment>
					))}
				</div>
				{rows.length === 0 && (
					<Text size="sm" c="dimmed">
						No such tag
					</Text>
				)}
			</ScrollArea.Autosize>
		</div>
	);
}
