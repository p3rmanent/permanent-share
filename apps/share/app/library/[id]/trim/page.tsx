import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { isVideoId } from "@/lib/ids";
import { pageUser } from "@/lib/page-user";
import { latestTrim } from "@/lib/trim";
import { trimMessage } from "@/lib/trim-rules";
import { completeAddresses, getVideo } from "@/lib/videos";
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
			<main className="max-w-238 px-4 pb-20 md:px-9">
				<h1 className="mb-4 wrap-anywhere">Trim “{video.title}”</h1>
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
						<p className="mb-4 text-muted-foreground">
							{trimMessage("not_ready")}
						</p>
						<Button variant="tertiary" size="lg" asChild>
							<Link href="/library">Back to the library</Link>
						</Button>
					</>
				)}
			</main>
		</>
	);
}
