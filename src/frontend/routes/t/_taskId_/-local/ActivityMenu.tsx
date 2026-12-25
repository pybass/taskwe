import { ActionIcon, Menu } from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { IconArrowsSort, IconDots, IconHistory } from "@tabler/icons-react";
import { z } from "zod";

export const Order = z.enum(["oldest", "newest"]);
export type Order = z.infer<typeof Order>;

/** The activity's order, a reading habit kept in the browser. A stored value that is not one of the enum falls back. */
export function useActivityOrder() {
	return useLocalStorage<Order>({
		key: "activity-order",
		defaultValue: "newest",
		getInitialValueInEffect: false,
		serialize: (value) => value,
		deserialize: (value) => Order.catch("newest").parse(value),
	});
}

type Props = {
	/** How many events of the activity are changes, not comments. */
	changes: number;
	order: Order;
	onOrder: (value: Order) => void;
	showChanges: boolean;
	onShowChanges: (value: boolean) => void;
};

/**
 * A dots menu that sorts and filters the task's activity, at the end of the line that says what the activity shows.
 * The filter item says how many changes the default view hides.
 */
export function ActivityMenu({ changes, order, onOrder, showChanges, onShowChanges }: Props) {
	return (
		<Menu position="bottom-end">
			<Menu.Target>
				<ActionIcon variant="subtle" color="gray" size="input-sm">
					<IconDots size={16} />
				</ActionIcon>
			</Menu.Target>
			<Menu.Dropdown>
				<Menu.Item leftSection={<IconArrowsSort size={14} />} onClick={() => onOrder(order === "newest" ? "oldest" : "newest")}>
					{order === "newest" ? "Oldest first" : "Newest first"}
				</Menu.Item>
				<Menu.Item leftSection={<IconHistory size={14} />} onClick={() => onShowChanges(!showChanges)}>
					{showChanges ? "Hide changes" : `Show ${changes} ${changes === 1 ? "change" : "changes"}`}
				</Menu.Item>
			</Menu.Dropdown>
		</Menu>
	);
}
