import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import type { Tag } from "#shared/tag.ts";
import { api } from "@/api/index.ts";
import { TagModal } from "./TagModal.tsx";

/** The "New tag" button: opens the tag modal and creates the tag; `tags` is the tag list, for the modal's suggestions. */
export function NewTagButton({ tags }: { tags: Tag[] }) {
	const createMutation = api.mutations.useCreateTag();
	const [opened, setOpened] = useState(false);
	const close = () => {
		setOpened(false);
		createMutation.reset();
	};
	return (
		<>
			<Button onClick={() => setOpened(true)}>New tag</Button>
			<TagModal
				tags={tags}
				opened={opened}
				onClose={close}
				pending={createMutation.isPending}
				error={createMutation.error}
				onSubmit={(input) =>
					createMutation.mutate(input, {
						onSuccess: (tag) => {
							notifications.show({ message: `Tag "${tag.name}" created`, color: "green" });
							close();
						},
					})
				}
			/>
		</>
	);
}
