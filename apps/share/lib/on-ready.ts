import "server-only";
import { startTranscript } from "@/lib/transcripts";
import type { Asset } from "@/lib/videos";

export async function onAssetReady(asset: Asset) {
	await startTranscript(asset.id).catch((error) =>
		console.error(`Transcript for ${asset.id} did not start: ${error}`),
	);
}
