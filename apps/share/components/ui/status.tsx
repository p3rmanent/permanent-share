import { cn } from "@/lib/cn";

export type StatusKind = "ready" | "working" | "waiting" | "failed";

const LINES: Record<StatusKind, string> = {
	ready: "border-success bg-success",
	working: "border-warning/30 bg-stripes",
	waiting: "border-track",
	failed: "border-destructive bg-destructive",
};

export function Status({ kind, label }: { kind: StatusKind; label: string }) {
	return (
		<span className="inline-flex items-center gap-2 whitespace-nowrap font-medium text-foreground">
			<span
				aria-hidden="true"
				className={cn(
					"h-[7px] w-[26px] shrink-0 rounded-full border",
					LINES[kind],
				)}
			/>
			{label}
		</span>
	);
}
