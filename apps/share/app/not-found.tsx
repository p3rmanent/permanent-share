import type { Metadata } from "next";
import { Notice, Shell } from "@/components/shell";

export const metadata: Metadata = { title: "Nothing here" };

export default function NotFound() {
	return (
		<Shell>
			<Notice title="There is nothing at this address">
				Check that you have the whole link. If it still does not work, ask the
				person who sent it.
			</Notice>
		</Shell>
	);
}
