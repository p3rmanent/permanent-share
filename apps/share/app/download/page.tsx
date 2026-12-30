import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { brand } from "@/lib/brand";
import { latestDownload } from "@/lib/latest-release";
import styles from "./download.module.css";
import {
	BlockedPicture,
	DragPicture,
	OpenAnywayPicture,
	SettingsPicture,
} from "./pictures";

export const revalidate = 300;

export const metadata: Metadata = {
	title: "Get the Mac app",
	description: `How to install ${brand.name} on your Mac`,
};

const steps = [
	{
		title: "Move it to Applications",
		text: `Open the file you downloaded and drag ${brand.name} onto the Applications folder.`,
		picture: <DragPicture />,
	},
	{
		title: "Open it once, then press Done",
		text: "macOS stops the first launch, because we do not pay Apple to check the app. Do not move it to the Trash.",
		picture: <BlockedPicture />,
	},
	{
		title: "Allow it in System Settings",
		text: "Open System Settings, then Privacy & Security. Scroll down to Security and press Open Anyway. The button goes away after about an hour. If it is gone, open the app again.",
		picture: <SettingsPicture />,
	},
	{
		title: "Press Open Anyway again",
		text: "Confirm with your password or Touch ID. You only do this for the first install.",
		picture: <OpenAnywayPicture />,
	},
];

const permissions = [
	["Screen Recording", "Needed. macOS may ask you to reopen the app after."],
	["Accessibility", "Needed on most Macs, to see your pointer and clicks."],
	["Microphone", "Only if you want your voice in the video."],
	["Camera", "Only if you want your face in the video."],
];

export default async function DownloadPage() {
	const { href, version } = await latestDownload();
	return (
		<Shell>
			<main className={styles.page}>
				<header className={styles.intro}>
					<h1>{brand.name} for Mac</h1>
					<p>
						Record your screen and get a link to share. The first install takes
						four steps.
					</p>
					<a href={href} className={styles.download}>
						Download for Mac
					</a>
					<p className={styles.small}>
						{version ? `Version ${version}. ` : ""}For Macs with Apple silicon
						(M1 or later).
					</p>
				</header>
				<ol className={styles.steps}>
					{steps.map(({ title, text, picture }) => (
						<li key={title}>
							<div className={styles.words}>
								<h2>{title}</h2>
								<p>{text}</p>
							</div>
							<div className={styles.picture} aria-hidden="true">
								{picture}
							</div>
						</li>
					))}
				</ol>
				<section className={styles.permissions}>
					<h2>What the app asks for</h2>
					<p>
						It asks when you first open it. You can change each one later in
						Privacy & Security.
					</p>
					<dl>
						{permissions.map(([name, why]) => (
							<div key={name}>
								<dt>{name}</dt>
								<dd>{why}</dd>
							</div>
						))}
					</dl>
				</section>
			</main>
		</Shell>
	);
}
