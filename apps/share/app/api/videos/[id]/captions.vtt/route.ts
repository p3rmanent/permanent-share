import type { VideoContext } from "@/lib/app-video";
import { problem } from "@/lib/http";
import { publicTranscript } from "@/lib/public-transcript";
import { captionCues, toWebVtt } from "@/lib/transcripts-text";

export async function GET(_request: Request, context: VideoContext) {
	const transcript = (await publicTranscript(context))?.transcript;
	if (transcript?.status !== "ready") return problem(404, "not_found");
	return new Response(
		toWebVtt(captionCues(transcript.words ?? [], transcript.language)),
		{
			headers: {
				"Content-Type": "text/vtt; charset=utf-8",
				"Cache-Control": "no-store",
			},
		},
	);
}
