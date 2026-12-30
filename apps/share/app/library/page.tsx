import Link from "next/link";
import { after } from "next/server";
import { SiteHeader } from "@/components/site-header";
import { RefreshWhile } from "@/components/ui/refresh-while";
import ui from "@/components/ui/ui.module.css";
import { stopStuckTrims } from "@/lib/care";
import { type LibraryVideo, listFolders, listVideos } from "@/lib/library";
import { pageUser } from "@/lib/page-user";
import { syncAsset } from "@/lib/videos";
import { FolderActions, NewFolder } from "./folders";
import styles from "./library.module.css";
import { VideoRow } from "./video-row";

export const metadata = { title: "Library" };

type Search = Promise<Record<string, string | string[] | undefined>>;

const one = (value: string | string[] | undefined) =>
	(Array.isArray(value) ? value[0] : value)?.trim().slice(0, 100) ?? "";

function address(query: string, folder: string, page = 1) {
	const search = new URLSearchParams();
	if (folder) search.set("folder", folder);
	if (query) search.set("q", query);
	if (page > 1) search.set("page", String(page));
	const text = search.toString();
	return text ? `/library?${text}` : "/library";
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

function Empty({ query, folder }: { query: string; folder?: string }) {
	if (query) {
		return (
			<div className={styles.empty}>
				<h2>Nothing found for “{query}”</h2>
				<p>Search looks at titles and at what was said in the videos.</p>
				<Link href="/library" className={ui.button}>
					Show all videos
				</Link>
			</div>
		);
	}
	if (folder) {
		return (
			<div className={styles.empty}>
				<h2>This folder is empty</h2>
				<p>Move a video here from its menu in the library.</p>
			</div>
		);
	}
	return (
		<div className={styles.empty}>
			<h2>No videos yet</h2>
			<p>Record with the Mac app. Your video appears here when you stop.</p>
			<Link href="/download" className={ui.primary}>
				Get the Mac app
			</Link>
		</div>
	);
}

export default async function Library({
	searchParams,
}: {
	searchParams: Search;
}) {
	const search = await searchParams;
	const query = one(search.q);
	const folderId = one(search.folder);
	const page = Math.min(
		1000,
		Math.max(1, Math.trunc(Number(search.page)) || 1),
	);
	const user = await pageUser(address(query, folderId, page));
	const [folders, { videos, more }] = await Promise.all([
		listFolders(),
		listVideos({ query, folderId: folderId || null, page }),
	]);
	const folder = folders.find(({ id }) => id === folderId);
	const working = videos.some(
		(video) => video.state === "processing" || openTrim(video),
	);
	const waiting = videos.some((video) => video.state === "waiting");
	checkOpen(videos);

	return (
		<>
			<SiteHeader current="library" />
			<main className={styles.main}>
				<h1 className={ui.hidden}>{folder?.name ?? "Library"}</h1>
				<div className={styles.bar}>
					<nav aria-label="Folders" className={styles.folders}>
						<Link
							href={address(query, "")}
							aria-current={folderId ? undefined : "page"}
							className={ui.chip}
						>
							All
						</Link>
						{folders.map(({ id, name, videos: count }) => (
							<Link
								key={id}
								href={address(query, id)}
								aria-current={id === folderId ? "page" : undefined}
								className={ui.chip}
							>
								{name} {id !== folderId && <span>{count}</span>}
							</Link>
						))}
						<span className={styles.divider} aria-hidden="true" />
						<NewFolder />
						{folder && <FolderActions folder={folder} />}
					</nav>
					<search className={styles.search}>
						<form action="/library">
							{folder && (
								<input type="hidden" name="folder" value={folder.id} />
							)}
							<input
								key={query}
								type="search"
								name="q"
								defaultValue={query}
								maxLength={100}
								className={ui.input}
								aria-label={
									folder ? `Search in ${folder.name}` : "Search videos"
								}
								placeholder={
									folder ? `Search in ${folder.name}` : "Search videos"
								}
							/>
						</form>
					</search>
				</div>
				{videos.length === 0 ? (
					<Empty query={query} folder={folder?.name} />
				) : (
					<table className={styles.table}>
						<thead>
							<tr>
								<th>Video</th>
								<th className={styles.statusCell}>Status</th>
								<th className={styles.wide}>Folder</th>
								<th className={styles.wide}>Recorded by</th>
								<th className={styles.number}>Length</th>
								<th className={`${styles.number} ${styles.wide}`}>Date</th>
								<th className={styles.last}>
									<span className={ui.hidden}>Actions</span>
								</th>
							</tr>
						</thead>
						<tbody>
							{videos.map((video) => (
								<VideoRow
									key={video.id}
									video={video}
									folders={folders}
									userId={user.id}
								/>
							))}
						</tbody>
					</table>
				)}
				{(page > 1 || more) && (
					<nav aria-label="Pages" className={styles.pages}>
						{page > 1 && (
							<Link
								href={address(query, folderId, page - 1)}
								className={ui.button}
							>
								Newer
							</Link>
						)}
						{more && (
							<Link
								href={address(query, folderId, page + 1)}
								className={ui.button}
							>
								Older
							</Link>
						)}
					</nav>
				)}
				{(working || waiting) && <RefreshWhile seconds={working ? 4 : 20} />}
			</main>
		</>
	);
}
