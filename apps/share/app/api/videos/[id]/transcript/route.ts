import type { VideoContext } from "@/lib/app-video";
import { problem } from "@/lib/http";
import { publicTranscript } from "@/lib/public-transcript";
import { transcriptLines } from "@/lib/transcripts-text";

const STATUS = {
	queued: "working",
	processing: "working",
	ready: "ready",
	empty: "empty",
	failed: "failed",
} as const;

export async function GET(_request: Request, context: VideoContext) {
	const found = await publicTranscript(context);
	if (!found) return problem(404, "not_found");
	const { transcript } = found;
	return Response.json(
		{
			status: transcript ? STATUS[transcript.status] : "none",
			language: transcript?.language ?? null,
			lines:
				transcript?.status === "ready"
					? transcriptLines(transcript.words ?? [], transcript.language)
					: [],
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
}
