import ui from "./ui.module.css";

export function Person({ name, you = false }: { name: string; you?: boolean }) {
	return (
		<span className={ui.person}>
			<span
				className={ui.avatar}
				data-you={you ? "" : undefined}
				aria-hidden="true"
			>
				{name.trim().charAt(0).toUpperCase()}
			</span>
			{you ? "You" : name}
		</span>
	);
}
