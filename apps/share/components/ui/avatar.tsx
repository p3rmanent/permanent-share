import Image from "next/image";
import { cn } from "@/lib/cn";

export function Avatar({
	name,
	pictureUrl = null,
	you = false,
	className,
}: {
	name: string;
	pictureUrl?: string | null;
	you?: boolean;
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"relative inline-flex size-5 shrink-0 items-center justify-center overflow-clip rounded-full bg-linear-to-b from-[#e5e5e5] to-[#b2b2b2] text-xs font-semibold text-white",
				you && "from-[#666666] to-[#333333]",
				className,
			)}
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
		<span className="flex min-w-0 items-center gap-1.5 font-medium text-foreground">
			<Avatar name={name} you={you} />
			<span className="truncate">{you ? "You" : name}</span>
		</span>
	);
}
