import Image from "next/image";
import ui from "./ui.module.css";

export function Avatar({
	name,
	pictureUrl = null,
	you = false,
	large = false,
}: {
	name: string;
	pictureUrl?: string | null;
	you?: boolean;
	large?: boolean;
}) {
	return (
		<span
			className={ui.avatar}
			data-you={you ? "" : undefined}
			data-large={large ? "" : undefined}
			aria-hidden="true"
		>
			{name.trim().charAt(0).toUpperCase()}
			{pictureUrl && (
				<Image
					src={pictureUrl}
					alt=""
					fill
					unoptimized
					referrerPolicy="no-referrer"
				/>
			)}
		</span>
	);
}

export function Person({ name, you = false }: { name: string; you?: boolean }) {
	return (
		<span className={ui.person}>
			<Avatar name={name} you={you} />
			{you ? "You" : name}
		</span>
	);
}
