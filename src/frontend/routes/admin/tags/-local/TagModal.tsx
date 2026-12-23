import { Button, ColorInput, Group, Modal, NumberInput, Select, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { NewTag, type Tag } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
import { TagGroupMark } from "@/components/TagMarks.tsx";
import { zodResolver } from "@/utils/form.ts";

// GitHub's default label colors, as the swatches of the color field.
const PALETTE: readonly [string, ...string[]] = [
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
	/** The tag list, for the position suggestion. */
	tags: Tag[];
	/** The tag to edit; none for a new one. */
	tag?: Tag;
	opened: boolean;
	onClose: () => void;
	pending: boolean;
	error: Error | null;
	onSubmit: (input: NewTag) => void;
};

/** The form's values as the API takes them: an empty color field is no color. */
function toNewTag(values: { name: string; groupName: string | null; color: string; position: number }): NewTag {
	return { ...values, color: values.color === "" ? null : values.color };
}

/** The fields of a tag, mounted only while the modal is open, so every opening starts fresh. */
function TagForm({ tags, tag, pending, error, onSubmit }: Omit<Props, "opened" | "onClose">) {
	const groups = api.cache.useTagGroups();
	// A new tag starts without a group, for the admin to pick, without a color, since most tags need none, and after the
	// last position of the list.
	const form = useForm({
		mode: "uncontrolled",
		initialValues: {
			name: tag?.name ?? "",
			groupName: tag?.groupName ?? null,
			color: tag?.color ?? "",
			position: tag?.position ?? Math.max(0, ...tags.map((other) => other.position)) + 1,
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
					description="Gives the tag its icon and its place in the lists."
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
					format="hex"
					swatches={[...PALETTE]}
					{...colorProps}
					onChange={(value: string) => colorProps.onChange(value.toLowerCase())}
				/>
				<NumberInput
					label="Position"
					description="Within the group: smaller comes first; ties sort by name."
					allowDecimal={false}
					{...form.getInputProps("position")}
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
