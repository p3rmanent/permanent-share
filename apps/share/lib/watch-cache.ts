import "server-only";
import { revalidatePath } from "next/cache";

export function refreshWatchPage(videoId: string) {
	try {
		revalidatePath(`/${videoId}`);
	} catch (error) {
		console.error(`Refreshing the page of ${videoId} failed: ${error}`);
	}
}
