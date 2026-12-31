import type { ReactNode } from "react";
import { LogoMark } from "@/components/logo";
import { brand } from "@/lib/brand";
import { cn } from "@/lib/cn";

const surface =
	"w-full select-none overflow-hidden bg-[#f4f4f4] font-[system-ui,sans-serif] text-[13px]/[1.35] font-normal tracking-normal text-[#1d1d1f] shadow-popover";

const press = "bg-[#0062d6] text-white";

const push =
	"whitespace-nowrap rounded-[7px] bg-[#dedede] px-3 py-[5px] font-medium";

const item = "flex flex-col items-center gap-2 text-center text-[#1d1d1f]";

const AppIcon = ({ size }: { size: number }) => (
	<span
		className="grid shrink-0 place-items-center rounded-[23%] bg-[#141414] text-white"
		style={{ width: size, height: size }}
	>
		<LogoMark size={size * 0.62} />
	</span>
);

const Window = ({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) => (
	<div className={cn(surface, "max-w-115 rounded-[12px]")}>
		<div className="flex items-center gap-[7px] border-b border-[#dcdcdc] px-3 py-2.5 font-semibold">
			<i className="size-2.5 rounded-full bg-[#c9c9c9]" />
			<i className="size-2.5 rounded-full bg-[#c9c9c9]" />
			<i className="size-2.5 rounded-full bg-[#c9c9c9]" />
			<span className="ml-2">{title}</span>
		</div>
		{children}
	</div>
);

const Dialog = ({
	title,
	text,
	buttons,
	pressed,
}: {
	title: string;
	text: ReactNode;
	buttons: string[];
	pressed: string;
}) => (
	<div
		className={cn(
			surface,
			"flex max-w-67 flex-col items-center gap-2 rounded-2xl px-4 pt-4.5 pb-4 text-center",
		)}
	>
		<AppIcon size={48} />
		<strong className="mt-1">{title}</strong>
		<span>{text}</span>
		<div className="mt-1.5 flex w-full flex-col gap-1.5">
			{buttons.map((label) => (
				<b key={label} className={cn(push, label === pressed && press)}>
					{label}
				</b>
			))}
		</div>
	</div>
);

export const DragPicture = () => (
	<Window title={brand.name}>
		<div className="flex items-center justify-center gap-[clamp(12px,5vw,32px)] px-3 pt-8 pb-7 text-[#6b6b6b]">
			<div className={item}>
				<AppIcon size={72} />
				<span>{brand.name}</span>
			</div>
			<svg
				viewBox="0 0 64 16"
				width="64"
				height="16"
				className="min-w-7 shrink"
				aria-hidden="true"
			>
				<path
					d="M0 8h60M53 1l7 7-7 7"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
				/>
			</svg>
			<div className={item}>
				<svg viewBox="0 0 72 72" width="72" height="72" aria-hidden="true">
					<path
						d="M5 18a5 5 0 0 1 5-5h16l6 6h30a5 5 0 0 1 5 5v31a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"
						fill="#6fb7ea"
					/>
					<path
						d="M5 27h62v28a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5z"
						fill="#8accf6"
					/>
					<path
						d="m28 51 8-15 8 15M25 46h22"
						fill="none"
						stroke="#3f8dc6"
						strokeWidth="2.5"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</svg>
				<span>Applications</span>
			</div>
		</div>
	</Window>
);

export const BlockedPicture = () => (
	<Dialog
		title={`“${brand.name}” Not Opened`}
		text={`Apple could not verify “${brand.name}” is free of malware.`}
		buttons={["Done", "Move to Trash"]}
		pressed="Done"
	/>
);

export const SettingsPicture = () => (
	<Window title={"Privacy & Security"}>
		<div className="grid sm:grid-cols-[148px_1fr]">
			<ul className="border-r border-[#dcdcdc] bg-[#e9e9e9] px-2 pt-2.5 pb-6 max-sm:hidden [&>li]:rounded-sm [&>li]:px-2 [&>li]:py-[5px]">
				<li>General</li>
				<li>Appearance</li>
				<li className={press}>Privacy & Security</li>
				<li>Touch ID & Password</li>
			</ul>
			<div className="flex min-w-0 flex-col gap-2 p-3.5">
				<strong>Security</strong>
				<div className="flex flex-col items-end gap-2.5 rounded-md bg-white p-3">
					<span className="self-stretch">
						“{brand.name}” was blocked to protect your Mac.
					</span>
					<b className={cn(push, press)}>Open Anyway</b>
				</div>
			</div>
		</div>
	</Window>
);

export const OpenAnywayPicture = () => (
	<Dialog
		title={`Open “${brand.name}”?`}
		text="Apple could not check it for malware."
		buttons={["Open Anyway", "Move to Trash", "Done"]}
		pressed="Open Anyway"
	/>
);
