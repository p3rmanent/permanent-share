import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import {
	address,
	readFilter,
	type Search,
	VideoList,
} from "@/app/library/video-list";
import { SiteHeader } from "@/components/site-header";
import { Avatar } from "@/components/ui/avatar";
import { currentUser } from "@/lib/auth";
import { pageUser } from "@/lib/page-user";
import { getPerson } from "@/lib/people";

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
			<main className="pb-50">
				<header className="mb-6 flex min-h-8 items-center gap-1.5 px-4 font-medium md:px-9">
					<Avatar
						name={person.name}
						pictureUrl={person.pictureUrl}
						you={mine}
					/>
					<div className="flex min-w-0 flex-wrap gap-x-1.5 wrap-anywhere">
						<h1>{person.name}</h1>
						<p className="text-muted-foreground">{person.email}</p>
					</div>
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
