# Permanent Share

This repo is public. Commit only technical documentation: how to run, build, deploy and use the code, and how its parts talk to each other. Keep out plans, briefs, reports, meeting or status notes, costs, and names of people, customers or internal products. The same goes for comments, test data, commit messages and release notes.

## Interface

Every button, input, menu, pop-up, table and tab comes from `components/ui`. Style with Tailwind classes and the tokens in `app/globals.css`; add a missing variant to the shared component instead of styling one page. Controls that sit side by side have the same height: give them the same `size`, from `components/ui/height.ts`. `components/cap-player` keeps its own controls.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
