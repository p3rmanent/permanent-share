import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import library from "@/app/library/library.module.css";
import {
	address,
	readFilter,
	type Search,
	VideoList,
} from "@/app/library/video-list";
import { EditName } from "@/components/edit-name";
import { SiteHeader } from "@/components/site-header";
import { Avatar } from "@/components/ui/avatar";
import ui from "@/components/ui/ui.module.css";
import { currentUser } from "@/lib/auth";
import { pageUser } from "@/lib/page-user";
import { getPerson } from "@/lib/people";
import styles from "./person.module.css";

type Props = { params: Promise<{ id: string }>; searchParams: Search };

const viewer = cache(currentUser);
const load = cache(getPerson);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
	const { id } = await params;
	const user = await viewer();
	if (!user) return { title: "Sign in" };
	if (id === "me" || id === user.id) return { title: "My videos" };
	return { title: (await load(id))?.name };
}

export default async function PersonPage({ params, searchParams }: Props) {
	const { id } = await params;
	const filter = readFilter(await searchParams);
	const user =
		(await viewer()) ?? (await pageUser(address(`/people/${id}`, filter)));
	const mine = id === "me" || id === user.id;
	const person = mine ? user : await load(id);
	if (!person) notFound();
	return (
		<>
			<SiteHeader user={user} current={mine ? "mine" : undefined} />
			<main className={library.main}>
				<header className={styles.person}>
					<Avatar
						name={person.name}
						pictureUrl={person.pictureUrl}
						you={mine}
						large
					/>
					<div className={styles.about}>
						<h1>{person.name}</h1>
						<p className={ui.muted}>{person.email}</p>
					</div>
					{mine && <EditName name={person.name} />}
				</header>
				<VideoList
					path={`/people/${mine ? "me" : person.id}`}
					filter={filter}
					userId={user.id}
					owner={person}
				/>
			</main>
		</>
	);
}
