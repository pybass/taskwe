import { Anchor, type AnchorProps } from "@mantine/core";
import { createLink } from "@tanstack/react-router";
import type { Ref } from "react";

type MantineAnchorProps = Omit<AnchorProps, "href"> & { ref?: Ref<HTMLAnchorElement> };

const MantineAnchor = (props: MantineAnchorProps) => <Anchor underline="never" c="inherit" {...props} />;

/** A router `Link` with Mantine `Anchor` props; `to` and `params` are typed against the route tree. */
export const CustomLink = createLink(MantineAnchor);
