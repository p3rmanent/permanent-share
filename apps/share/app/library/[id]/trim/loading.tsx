import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
	return (
		<main className="max-w-238 px-4 md:px-9" aria-busy="true">
			<p className="sr-only" aria-live="polite">
				Loading the video…
			</p>
			<div className="flex h-23.5 items-start gap-6 pt-8.5" aria-hidden="true">
				<Skeleton className="h-5 w-12" />
				<Skeleton className="h-5 w-16" />
				<Skeleton className="h-5 w-14" />
			</div>
			<Skeleton className="mb-4 h-5 w-60" />
			<Skeleton className="mb-5 aspect-video max-h-[50vh] w-full rounded-lg" />
			<Skeleton className="h-11 w-full rounded-sm" />
		</main>
	);
}
