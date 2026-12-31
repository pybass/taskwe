import { ActionIcon, Button } from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconTrash } from "@tabler/icons-react";

type Props = {
	title: string;
	message: string;
	onConfirm: () => void;
	/** With a label the button is small red text after the icon instead of the icon alone. */
	label?: string;
};

/** A trash icon that asks in a confirm modal before calling `onConfirm`. */
export function DeleteButton({ title, message, onConfirm, label }: Props) {
	const confirm = () =>
		modals.openConfirmModal({
			title,
			children: message,
			labels: { confirm: "Delete", cancel: "Cancel" },
			confirmProps: { color: "red" },
			onConfirm,
		});
	if (label !== undefined) {
		return (
			<Button variant="subtle" color="red" size="xs" leftSection={<IconTrash size={14} />} onClick={confirm}>
				{label}
			</Button>
		);
	}
	return (
		<ActionIcon variant="subtle" color="red" onClick={confirm}>
			<IconTrash size={18} />
		</ActionIcon>
	);
}
