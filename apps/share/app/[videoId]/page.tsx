import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { preconnect, preload } from "react-dom";
import { Shell } from "@/components/shell";
import { Watch } from "@/components/watch";
import { brand } from "@/lib/brand";
import { isVideoId } from "@/lib/ids";
import { publicVideo } from "@/lib/public-video";
import { getVideo } from "@/lib/videos";

type Props = { params: Promise<{ videoId: string }> };

export const revalidate = 60;

export const generateStaticParams = () => [];

const load = cache(async (id: string) => (isVideoId(id) ? getVideo(id) : null));

const dates = new Intl.DateTimeFormat("en-GB", {
	day: "numeric",
	month: "long",
	year: "numeric",
	timeZone: "Europe/Berlin",
});

function talkLink() {
	const href = process.env.TALK_TO_US_URL;
	if (!href || !/^(https:|mailto:)/.test(href)) return null;
	return { href, label: process.env.TALK_TO_US_LABEL || "Talk to us" };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const video = await load((await params).videoId);
	if (!video) return {};
	if (video.state === "deleted") return { title: "Deleted video" };
	const { title, asset } = video;
	const description = `A video from ${video.ownerName} at ${brand.company}`;
	const poster = video.state === "ready" ? asset?.posterUrl : null;
	return {
		title: { absolute: `${title} · ${brand.company}` },
		description,
		openGraph: {
			type: "website",
			siteName: brand.company,
			title,
			description,
			url: video.url,
			images: poster ? [{ url: poster, alt: title }] : [],
		},
		twitter: {
			card: poster ? "summary_large_image" : "summary",
			title,
			description,
			images: poster ? [poster] : [],
		},
	};
}

export default async function WatchPage({ params }: Props) {
	const video = await load((await params).videoId);
	if (!video) notFound();
	const view = publicVideo(video);
	if (view.posterUrl) {
		preload(view.posterUrl, {
			as: "image",
			crossOrigin: "anonymous",
			fetchPriority: "high",
		});
	}
	if (view.hlsUrl) {
		preload(view.hlsUrl, { as: "fetch", crossOrigin: "anonymous" });
	}
	if (view.state !== "deleted") {
		preconnect("https://v.cap.so", { crossOrigin: "anonymous" });
	}
	return (
		<Shell>
			<Watch
				id={video.id}
				url={video.url}
				initial={view}
				owner={video.ownerName}
				date={{
					iso: video.createdAt.toISOString(),
					text: dates.format(video.createdAt),
				}}
				talk={talkLink()}
			/>
		</Shell>
	);
}
