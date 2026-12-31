import Link from "next/link";
import { after } from "next/server";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Icon } from "@/components/ui/icon";
import { Input } from "@/components/ui/input";
import { RefreshWhile } from "@/components/ui/refresh-while";
import { ChipCount, chip } from "@/components/ui/tabs";
import { stopStuckTrims } from "@/lib/care";
import { type LibraryVideo, listFolders, listVideos } from "@/lib/library";
import { syncAsset } from "@/lib/videos";
import { FolderActions, NewFolder } from "./folders";
import { VideoRow } from "./video-row";
import { VideoTable } from "./video-table";

type Query = Record<string, string | string[] | undefined>;

export type Search = Promise<Query>;

type Filter = { query: string; folderId: string; page: number };

const one = (value: string | string[] | undefined) =>
	(Array.isArray(value) ? value[0] : value)?.trim().slice(0, 100) ?? "";

export const readFilter = (search: Query): Filter => ({
	query: one(search.q),
	folderId: one(search.folder),
	page: Math.min(1000, Math.max(1, Math.trunc(Number(search.page)) || 1)),
});

export function address(
	path: string,
	{ query, folderId, page = 1 }: Omit<Filter, "page"> & { page?: number },
) {
	const search = new URLSearchParams();
	if (folderId) search.set("folder", folderId);
	if (query) search.set("q", query);
	if (page > 1) search.set("page", String(page));
	const text = search.toString();
	return text ? `${path}?${text}` : path;
}

const openTrim = (video: LibraryVideo) =>
	video.trimStatus === "uploading" || video.trimStatus === "processing";

function checkOpen(videos: LibraryVideo[]) {
	const assets = videos.flatMap((video) => [
		...(video.state === "processing" && video.assetId ? [video.assetId] : []),
		...(video.trimStatus === "processing" && video.trimId
			? [video.trimId]
			: []),
	]);
	const trimming = videos.some((video) => video.trimStatus === "uploading");
	if (assets.length === 0 && !trimming) return;
	after(async () => {
		if (trimming) await stopStuckTrims();
		await Promise.allSettled(
			assets.slice(0, 10).map((asset) => syncAsset(asset)),
		);
	});
}

function Empty({
	path,
	query,
	folder,
	recorder,
}: {
	path: string;
	query: string;
	folder?: string;
	recorder?: string;
}) {
	if (query) {
		return (
			<EmptyState
				title={`Nothing found for “${query}”`}
				action={
					<Button variant="tertiary" asChild>
						<Link href={path}>Show all videos</Link>
					</Button>
				}
			>
				Search looks at titles and at what was said in the videos.
			</EmptyState>
		);
	}
	if (folder) {
		return (
			<EmptyState title="This folder is empty">
				Move a video here from its menu in the library.
			</EmptyState>
		);
	}
	if (recorder) {
		return (
			<EmptyState title="No videos yet">
				Videos that {recorder} records appear here.
			</EmptyState>
		);
	}
	return (
		<EmptyState
			title="No videos yet"
			action={
				<Button asChild>
					<Link href="/download">Get the Mac app</Link>
				</Button>
			}
		>
			Record with the Mac app. Your video appears here when you stop.
		</EmptyState>
	);
}

export async function VideoList({
	path,
	filter,
	userId,
	owner = null,
}: {
	path: string;
	filter: Filter;
	userId: string;
	owner?: { id: string; name: string } | null;
}) {
	const { query, folderId, page } = filter;
	const ownerId = owner?.id ?? null;
	const [folders, { videos, more }] = await Promise.all([
		listFolders(ownerId),
		listVideos({ query, folderId: folderId || null, ownerId, page }),
	]);
	const folder = folders.find(({ id }) => id === folderId);
	const shown = owner
		? folders.filter(({ id, videos: count }) => count > 0 || id === folderId)
		: folders;
	const searchLabel = folder
		? `Search in ${folder.name}`
		: owner
			? "Search these videos"
			: "Search videos";
	const working = videos.some(
		(video) => video.state === "processing" || openTrim(video),
	);
	const waiting = videos.some((video) => video.state === "waiting");
	checkOpen(videos);

	return (
		<>
			{!owner && <h1 className="sr-only">{folder?.name ?? "Library"}</h1>}
			<div className="flex w-full items-center gap-x-3 gap-y-2 max-sm:flex-wrap md:pr-9">
				<nav
					aria-label="Folders"
					className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto scrollbar-none py-1 pr-1 pl-4 max-sm:basis-full md:pl-9"
				>
					<Link
						href={address(path, { query, folderId: "" })}
						aria-current={folderId ? undefined : "page"}
						className={chip}
					>
						All
					</Link>
					{shown.map(({ id, name, videos: count }) => (
						<Link
							key={id}
							href={address(path, { query, folderId: id })}
							aria-current={id === folderId ? "page" : undefined}
							className={chip}
						>
							<span className="max-w-50 truncate">{name}</span>
							<ChipCount>{count}</ChipCount>
						</Link>
					))}
					{!owner && (
						<>
							{folder && <FolderActions folder={folder} />}
							<span
								className="h-5 w-px shrink-0 bg-border-subtle"
								aria-hidden="true"
							/>
							<NewFolder />
						</>
					)}
				</nav>
				<search className="w-55 shrink-0 max-md:pr-4 max-sm:w-full max-sm:pl-4">
					<form action={path} className="relative">
						{folder && <input type="hidden" name="folder" value={folder.id} />}
						<Icon
							name="search"
							className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted-foreground"
						/>
						<Input
							key={query}
							type="search"
							name="q"
							defaultValue={query}
							maxLength={100}
							size="lg"
							className="pl-8 pointer-coarse:pl-8"
							aria-label={searchLabel}
							placeholder={searchLabel}
						/>
					</form>
				</search>
			</div>
			{videos.length === 0 ? (
				<div className="mt-9 px-4 md:px-9">
					<Empty
						path={path}
						query={query}
						folder={folder?.name}
						recorder={ownerId === userId ? undefined : owner?.name}
					/>
				</div>
			) : (
				<VideoTable>
					{videos.map((video) => (
						<VideoRow
							key={video.id}
							video={video}
							folders={folders}
							userId={userId}
						/>
					))}
				</VideoTable>
			)}
			{(page > 1 || more) && (
				<nav aria-label="Pages" className="mt-8 flex justify-center gap-2">
					{page > 1 && (
						<Button variant="tertiary" size="lg" asChild>
							<Link href={address(path, { ...filter, page: page - 1 })}>
								Newer
							</Link>
						</Button>
					)}
					{more && (
						<Button variant="tertiary" size="lg" asChild>
							<Link href={address(path, { ...filter, page: page + 1 })}>
								Older
							</Link>
						</Button>
					)}
				</nav>
			)}
			{(working || waiting) && <RefreshWhile seconds={working ? 4 : 20} />}
		</>
	);
}
