import { Button, ColorInput, Group, Modal, NumberInput, Stack, TextInput } from "@mantine/core";
import { useForm } from "@mantine/form";
import { NewTag, type Tag } from "#shared/tag.ts";
import { ErrorMessage } from "@/components/ErrorMessage.tsx";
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
	/** The tag list, for the color and position suggestions. */
	tags: Tag[];
	/** The tag to edit; none for a new one. */
	tag?: Tag;
	opened: boolean;
	onClose: () => void;
	pending: boolean;
	error: Error | null;
	onSubmit: (input: NewTag) => void;
};

/** The fields of a tag, mounted only while the modal is open, so every opening starts fresh. */
function TagForm({ tags, tag, pending, error, onSubmit }: Omit<Props, "opened" | "onClose">) {
	// A new tag starts on the first palette color the list does not use yet, so the tags differ at a glance, and after
	// the last position of the list.
	const suggestedColor = PALETTE.find((color) => !tags.some((other) => other.color === color)) ?? PALETTE[0];
	const suggestedPosition = Math.max(0, ...tags.map((other) => other.position)) + 1;
	const form = useForm({
		mode: "uncontrolled",
		initialValues: {
			name: tag?.name ?? "",
			color: tag?.color ?? suggestedColor,
			position: tag?.position ?? suggestedPosition,
		},
		validate: zodResolver(NewTag),
	});
	const colorProps = form.getInputProps("color");
	return (
		<form onSubmit={form.onSubmit(onSubmit)}>
			<Stack>
				<TextInput label="Name" autoComplete="off" data-autofocus {...form.getInputProps("name")} />
				{/* Lowercased as typed: the schema takes lowercase hex, which is what the picker and the swatches give. */}
				<ColorInput
					label="Color"
					format="hex"
					swatches={[...PALETTE]}
					{...colorProps}
					onChange={(value: string) => colorProps.onChange(value.toLowerCase())}
				/>
				<NumberInput
					label="Position"
					description="Smaller comes first; ties sort by name."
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
