import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import ui from "@/components/ui/ui.module.css";
import { isVideoId } from "@/lib/ids";
import { pageUser } from "@/lib/page-user";
import { latestTrim } from "@/lib/trim";
import { trimMessage } from "@/lib/trim-rules";
import { completeAddresses, getVideo } from "@/lib/videos";
import styles from "./trim.module.css";
import { Trimmer } from "./trimmer";

export const metadata = { title: "Trim" };

export default async function TrimPage({
	params,
}: {
	params: Promise<{ id: string }>;
}) {
	const { id } = await params;
	if (!isVideoId(id)) notFound();
	const user = await pageUser(`/library/${id}/trim`);
	let video = await getVideo(id);
	if (video?.asset && video.state === "ready" && !video.asset.mp4Url) {
		await completeAddresses(video.asset.id).catch(() => {});
		video = await getVideo(id);
	}
	if (!video || video.state === "deleted") notFound();
	const asset = video.state === "ready" ? video.asset : null;
	const trim = await latestTrim(id);
	return (
		<>
			<SiteHeader user={user} current="library" />
			<main className={styles.main}>
				<h1>Trim “{video.title}”</h1>
				{asset?.mp4Url && asset.durationSeconds ? (
					<Trimmer
						key={asset.id}
						id={video.id}
						url={video.url}
						source={asset.mp4Url}
						duration={asset.durationSeconds}
						initial={
							trim && {
								status: trim.status,
								progress: trim.progress,
								error:
									trim.status === "failed" ? trimMessage(trim.error) : null,
							}
						}
					/>
				) : (
					<>
						<p className={ui.muted}>{trimMessage("not_ready")}</p>
						<Link href="/library" className={ui.button}>
							Back to the library
						</Link>
					</>
				)}
			</main>
		</>
	);
}
