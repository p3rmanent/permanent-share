import { Notice } from "@/components/shell";

export function WatchNotice({
	state,
	title,
	owner,
}: {
	state: "deleted" | "failed";
	title: string | null;
	owner: string;
}) {
	return state === "deleted" ? (
		<Notice title="This video was deleted">
			It is no longer available. If you still need it, ask the person who sent
			you the link.
		</Notice>
	) : (
		<Notice title="This video could not be prepared">
			Something went wrong while {title ? `“${title}”` : "it"} was being
			processed. {owner} can send you a new link.
		</Notice>
	);
}
