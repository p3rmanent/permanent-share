import { Skeleton } from "@/components/ui/skeleton";
import { Cell, Row } from "@/components/ui/table";
import { edgeCell, medium, VideoTable, wide, widest } from "./video-table";

const ROWS = ["a", "b", "c", "d", "e", "f", "g", "h"];

export default function Loading() {
	return (
		<main aria-busy="true">
			<p className="sr-only" aria-live="polite">
				Loading the library…
			</p>
			<div
				className="flex h-23.5 items-start gap-6 px-4 pt-8.5 md:px-9"
				aria-hidden="true"
			>
				<Skeleton className="h-5 w-12" />
				<Skeleton className="h-5 w-16" />
				<Skeleton className="h-5 w-14" />
			</div>
			<div
				className="flex gap-3 px-4 pt-1 pb-1 md:px-9 pointer-coarse:[&>div]:h-11"
				aria-hidden="true"
			>
				<Skeleton className="h-8 w-12 rounded-full" />
				<Skeleton className="h-8 w-28 rounded-full" />
			</div>
			<div aria-hidden="true">
				<VideoTable>
					{ROWS.map((row) => (
						<Row key={row}>
							<Cell className={edgeCell}>
								<Skeleton className="h-4 w-3/4" />
							</Cell>
							<Cell className={medium}>
								<Skeleton className="h-4 w-3/4" />
							</Cell>
							<Cell className={widest}>
								<Skeleton className="h-4 w-3/4" />
							</Cell>
							<Cell className={wide}>
								<Skeleton className="h-4 w-3/4" />
							</Cell>
							<Cell className={medium}>
								<Skeleton className="ml-auto h-4 w-3/4" />
							</Cell>
							<Cell className={wide}>
								<Skeleton className="ml-auto h-4 w-3/4" />
							</Cell>
							<Cell />
						</Row>
					))}
				</VideoTable>
			</div>
		</main>
	);
}
