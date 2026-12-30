import "server-only";
import type { Asset } from "@/lib/videos";

export async function onAssetReady(asset: Asset) {
	console.log(`Asset ${asset.id} is ready`);
}
