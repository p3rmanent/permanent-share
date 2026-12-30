"use client";

import { useEffect, useState } from "react";
import { Player } from "@/components/player";
import type { PublicVideo } from "@/lib/public-video";

export function Watch({ id, initial }: { id: string; initial: PublicVideo }) {
	const [video, setVideo] = useState(initial);
	const waiting = video.state === "waiting" || video.state === "processing";

	useEffect(() => {
		if (!waiting) return;
		const timer = setInterval(async () => {
			const response = await fetch(`/api/videos/${id}/state`).catch(() => null);
			if (response?.ok) setVideo(await response.json());
		}, 2000);
		return () => clearInterval(timer);
	}, [id, waiting]);

	return (
		<main>
			<h1>{video.title}</h1>
			{video.state === "ready" ? (
				<Player {...video} captions={[]} />
			) : (
				<p>
					{waiting
						? "This video is almost ready."
						: "This video is not available."}
				</p>
			)}
		</main>
	);
}
