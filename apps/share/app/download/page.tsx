import type { Metadata } from "next";
import { Shell } from "@/components/shell";
import { Button } from "@/components/ui/button";
import { brand } from "@/lib/brand";
import { latestRelease } from "@/lib/latest-release";
import { pageUser } from "@/lib/page-user";
import {
	BlockedPicture,
	DragPicture,
	OpenAnywayPicture,
	SettingsPicture,
} from "./pictures";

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
	await pageUser("/download");
	const version = (await latestRelease())?.version;
	return (
		<Shell>
			<main className="mx-auto w-full max-w-220 px-4 pt-2 font-medium text-muted-foreground md:px-9 md:pt-4">
				<header className="mb-12 flex flex-col items-start gap-1.5">
					<h1 className="text-2xl text-foreground">{brand.name} for Mac</h1>
					<p className="max-w-[44ch]">
						Record your screen and get a link to share. The first install takes
						four steps.
					</p>
					{version ? (
						<>
							<Button asChild size="lg" className="mt-2.5 mb-1">
								<a href="/download/mac">Download for Mac</a>
							</Button>
							<p>
								Version {version}. For Macs with Apple silicon (M1 or later).
							</p>
						</>
					) : (
						<p className="mt-2.5 text-foreground">
							The download is not available right now.
						</p>
					)}
				</header>
				<ol>
					{steps.map(({ title, text, picture }, index) => (
						<li
							key={title}
							className="grid gap-5 border-t py-8 md:grid-cols-[5fr_7fr] md:gap-12"
						>
							<div className="flex min-w-0 flex-col gap-1">
								<h2 className="text-foreground">
									<span className="text-muted-foreground">{index + 1}. </span>
									{title}
								</h2>
								<p className="max-w-[40ch]">{text}</p>
							</div>
							<div
								className="grid min-w-0 place-items-center rounded-md bg-card px-3 py-5 md:min-h-66 md:p-6"
								aria-hidden="true"
							>
								{picture}
							</div>
						</li>
					))}
				</ol>
				<section className="border-t pt-10 pb-6">
					<h2 className="text-foreground">What the app asks for</h2>
					<p className="mt-1 mb-6">
						It asks when you first open it. You can change each one later in
						Privacy & Security.
					</p>
					<dl>
						{permissions.map(([name, why]) => (
							<div
								key={name}
								className="grid gap-x-12 gap-y-0.5 py-3 md:grid-cols-[5fr_7fr]"
							>
								<dt className="text-foreground">{name}</dt>
								<dd>{why}</dd>
							</div>
						))}
					</dl>
				</section>
			</main>
		</Shell>
	);
}
