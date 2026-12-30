import ui from "./ui.module.css";

export type StatusKind = "ready" | "working" | "waiting" | "failed";

export function Status({ kind, label }: { kind: StatusKind; label: string }) {
	return (
		<span className={ui.status}>
			<span className={ui.pill} data-kind={kind} aria-hidden="true" />
			{label}
		</span>
	);
}
