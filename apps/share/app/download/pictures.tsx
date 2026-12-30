import type { ReactNode } from "react";
import { LogoMark } from "@/components/logo";
import { brand } from "@/lib/brand";
import styles from "./pictures.module.css";

const AppIcon = ({ size }: { size: number }) => (
	<span className={styles.app} style={{ width: size, height: size }}>
		<LogoMark size={size * 0.62} />
	</span>
);

const Dialog = ({
	title,
	text,
	buttons,
	press,
}: {
	title: string;
	text: ReactNode;
	buttons: string[];
	press: string;
}) => (
	<div className={styles.dialog}>
		<AppIcon size={48} />
		<strong>{title}</strong>
		<span>{text}</span>
		<div className={styles.buttons}>
			{buttons.map((label) => (
				<b key={label} className={label === press ? styles.press : undefined}>
					{label}
				</b>
			))}
		</div>
	</div>
);

export const DragPicture = () => (
	<div className={styles.window}>
		<div className={styles.bar}>
			<i />
			<i />
			<i />
			<span>{brand.name}</span>
		</div>
		<div className={styles.drag}>
			<div>
				<AppIcon size={72} />
				<span>{brand.name}</span>
			</div>
			<svg viewBox="0 0 64 16" width="64" height="16" aria-hidden="true">
				<path
					d="M0 8h60M53 1l7 7-7 7"
					fill="none"
					stroke="currentColor"
					strokeWidth="1.5"
				/>
			</svg>
			<div>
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
	</div>
);

export const BlockedPicture = () => (
	<Dialog
		title={`“${brand.name}” Not Opened`}
		text={`Apple could not verify “${brand.name}” is free of malware.`}
		buttons={["Done", "Move to Trash"]}
		press="Done"
	/>
);

export const SettingsPicture = () => (
	<div className={styles.window}>
		<div className={styles.bar}>
			<i />
			<i />
			<i />
			<span>Privacy & Security</span>
		</div>
		<div className={styles.settings}>
			<ul>
				<li>General</li>
				<li>Appearance</li>
				<li className={styles.chosen}>Privacy & Security</li>
				<li>Touch ID & Password</li>
			</ul>
			<div className={styles.pane}>
				<strong>Security</strong>
				<div className={styles.row}>
					<span>“{brand.name}” was blocked to protect your Mac.</span>
					<b className={styles.press}>Open Anyway</b>
				</div>
			</div>
		</div>
	</div>
);

export const OpenAnywayPicture = () => (
	<Dialog
		title={`Open “${brand.name}”?`}
		text="Apple could not check it for malware."
		buttons={["Open Anyway", "Move to Trash", "Done"]}
		press="Open Anyway"
	/>
);
