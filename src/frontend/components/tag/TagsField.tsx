import { CloseButton, Input, Popover } from "@mantine/core";
import type { GetInputPropsReturnType } from "@mantine/form";
import { useUncontrolled } from "@mantine/hooks";
import { TagChecklist } from "./TagChecklist.tsx";
import { TagMarks } from "./TagMarks.tsx";
import "./tags-field.css";

type Props = {
	/** The names to offer, in the order shown. */
	names: string[];
	/** The text while nothing is picked. */
	placeholder?: string;
	/** Adds a button that unticks every tag at once. */
	clearable?: boolean;
	/** Opens the picker as the field appears, for a field the user has just asked for. */
	defaultOpened?: boolean;
	/** The tags are those of a task, not of a filter: see `TagChecklist`. */
	onePerTask?: boolean;
} & GetInputPropsReturnType;

/**
 * A form field of tags: it shows the picked ones as `TagMarks` and opens `TagChecklist` in a popover. Controlled with
 * `value`, or spread `form.getInputProps(field)` from an uncontrolled form on it: the field then holds the names, and
 * the form hears every change.
 */
export function TagsField({
	names,
	placeholder = "No tags",
	clearable = false,
	defaultOpened = false,
	onePerTask = false,
	value,
	defaultValue,
	onChange,
}: Props) {
	const [tags, setTags] = useUncontrolled<string[]>({ value, defaultValue, finalValue: [], onChange });
	return (
		<Popover position="bottom-start" shadow="md" trapFocus defaultOpened={defaultOpened}>
			<Popover.Target>
				<Input
					component="button"
					type="button"
					pointer
					classNames={{ input: "tags-field" }}
					rightSection={clearable && tags.length > 0 ? <CloseButton size="sm" onClick={() => setTags([])} /> : undefined}
					rightSectionPointerEvents="all"
				>
					{tags.length === 0 ? <Input.Placeholder>{placeholder}</Input.Placeholder> : <TagMarks tags={tags} />}
				</Input>
			</Popover.Target>
			<Popover.Dropdown>
				<TagChecklist names={names} value={tags} onChange={setTags} onePerTask={onePerTask} />
			</Popover.Dropdown>
		</Popover>
	);
}
