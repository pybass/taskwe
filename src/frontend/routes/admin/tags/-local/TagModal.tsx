import { Button, ColorInput, Group, Modal, Select, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { NewTag, type Tag } from "#shared/models/tag.ts";
import { api } from "@/api/index.ts";
import { TagGroupMark } from "@/components/tag/TagMarks.tsx";
import { ErrorMessage } from "@/components/ui/ErrorMessage.tsx";
import { zodResolver } from "@/lib/form.ts";

// GitHub's default label colors, as the swatches of the color field.
const PALETTE = [
	"#d73a4a",
	"#0075ca",
	"#0e8a16",
	"#fbca04",
	"#7057ff",
	"#e4e669",
	"#008672",
	"#1d76db",
	"#b60205",
	"#d876e3",
	"#a2eeef",
	"#e99695",
	"#f9d0c4",
	"#5319e7",
	"#bfd4f2",
	"#cfd3d7",
];

type Props = {
	/** The tag to edit; none for a new one. */
	tag?: Tag;
	/** The group a new tag starts in, null for none. */
	groupName?: string | null;
	opened: boolean;
	onClose: () => void;
	pending: boolean;
	error: Error | null;
	onSubmit: (input: NewTag) => void;
};

/** The form's values as the API takes them: an empty color field is no color. */
function toNewTag(values: { name: string; groupName: string | null; color: string }): NewTag {
	return { ...values, color: values.color === "" ? null : values.color };
}

/** The fields of a tag, mounted only while the modal is open, so every opening starts fresh. */
function TagForm({ tag, groupName, pending, error, onSubmit }: Omit<Props, "opened" | "onClose">) {
	const groups = api.tag.useTagGroups();
	// A new tag starts in the group of the section it was added in, and without a color, since most tags need none.
	const form = useForm({
		mode: "uncontrolled",
		initialValues: {
			name: tag?.name ?? "",
			groupName: tag === undefined ? (groupName ?? null) : tag.groupName,
			color: tag?.color ?? "",
		},
		validate: (values) => zodResolver(NewTag)(toNewTag(values)),
		transformValues: toNewTag,
	});
	const colorProps = form.getInputProps("color");
	return (
		<form onSubmit={form.onSubmit(onSubmit)}>
			<Stack>
				<TextInput label="Name" autoComplete="off" data-autofocus {...form.getInputProps("name")} />
				<Select
					label="Group"
					description={`Gives the tag its icon and its place in the lists.${tag === undefined ? "" : " In another group the tag goes last."}`}
					placeholder="No group"
					data={groups.map((group) => group.name)}
					renderOption={({ option }) => <TagGroupMark name={option.value} />}
					clearable
					{...form.getInputProps("groupName")}
				/>
				{/* Lowercased as typed: the schema takes lowercase hex, which is what the picker and the swatches give.
				    `fixOnBlur` off, or a cleared field would get its last color back. */}
				<ColorInput
					label="Color"
					description="Only for a tag that must stand out, such as urgent. Leave empty for a plain grey tag."
					placeholder="No color"
					fixOnBlur={false}
					swatches={PALETTE}
					{...colorProps}
					onChange={(value: string) => colorProps.onChange(value.toLowerCase())}
				/>
				<ErrorMessage error={error} />
				<Group justify="flex-end">
					<Button type="submit" loading={pending}>
						{tag === undefined ? "Create tag" : "Save"}
					</Button>
				</Group>
			</Stack>
		</form>
	);
}

/** The modal to create or edit a tag. The button owns the write: it gets the values and does the toast and the close. */
export function TagModal({ opened, onClose, ...formProps }: Props) {
	return (
		<Modal opened={opened} onClose={onClose} title={formProps.tag === undefined ? "New tag" : "Edit tag"}>
			<TagForm {...formProps} />
		</Modal>
	);
}
