import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Watch } from "@/components/watch";
import { isVideoId } from "@/lib/ids";
import { publicVideo } from "@/lib/public-video";
import { getVideo } from "@/lib/videos";

type Props = { params: Promise<{ videoId: string }> };

const load = cache(async (id: string) => (isVideoId(id) ? getVideo(id) : null));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const video = await load((await params).videoId);
	if (!video || video.state === "deleted") return {};
	const poster = video.asset?.posterUrl;
	return {
		title: video.title,
		openGraph: { title: video.title, images: poster ? [poster] : [] },
	};
}

export default async function WatchPage({ params }: Props) {
	const video = await load((await params).videoId);
	if (!video) notFound();
	return <Watch id={video.id} initial={publicVideo(video)} />;
}
