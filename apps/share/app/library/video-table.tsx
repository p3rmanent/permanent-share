import type { ReactNode } from "react";
import { HeadCell, Table } from "@/components/ui/table";

// The title has no width of its own, so it takes what the others leave.
export const widest = "max-xl:hidden";
export const wide = "max-lg:hidden";
export const medium = "max-sm:hidden";
export const edgeCell = "pl-4 md:pl-9";

export function VideoTable({ children }: { children: ReactNode }) {
	return (
		<Table className="mt-9">
			<thead>
				<tr>
					<HeadCell first className={edgeCell}>
						Video
					</HeadCell>
					<HeadCell className={`w-36 ${medium}`}>Status</HeadCell>
					<HeadCell className={`w-40 ${widest}`}>Folder</HeadCell>
					<HeadCell className={`w-40 ${wide}`}>Recorded by</HeadCell>
					<HeadCell end className={`w-20 ${medium}`}>
						Length
					</HeadCell>
					<HeadCell end className={`w-28 ${wide}`}>
						Date
					</HeadCell>
					<HeadCell className="w-32 md:w-36">
						<span className="sr-only">Actions</span>
					</HeadCell>
				</tr>
			</thead>
			<tbody>{children}</tbody>
		</Table>
	);
}
