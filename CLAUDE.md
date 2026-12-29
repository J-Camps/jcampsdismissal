# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

JCamp Dismissal is a real-time app for running camp afternoon pickup: Next.js 16 (App Router) + React 19 + Tailwind 4 on the front, Convex as the database and backend, hosted on Vercel. `JCamp_Dismissal_Guide.docx` is the guide for non-technical camp staff. It names specific constants, files and commands, so tell the user if a change makes it out of date.

## Commands

```bash
npm run dev          # Next.js dev server on http://localhost:3000
npx convex dev       # Pushes convex/ to the dev deployment, regenerates convex/_generated (needs Convex login)
npm run build        # Production build
npx tsc --noEmit     # Typecheck
```

- There are no tests. `npm run lint` is broken: `next lint` was removed in Next.js 16 and ESLint isn't installed. Use the typecheck and build to verify changes.
- `npm run build` and `npm run dev` rewrite the tracked files `tsconfig.json` and `next-env.d.ts`, and builds and typechecks rewrite `tsconfig.tsbuildinfo`. Leave these out of unrelated commits.
- `NEXT_PUBLIC_CONVEX_URL` must be set in `.env.local` (gitignored). The build passes without it, but the app fails in the browser.

Replace the whole camper list for a new session (this overwrites live data on whichever deployment it targets):

```bash
npx convex import --replace --table campers sampleData.jsonl
```

Each JSONL line has `name`, `bunk`, `code` and `status: "Waiting"`. The file is tracked in git, so don't commit it with real campers' details.

## Deployment

Pushing to `main` makes Vercel redeploy the frontend. Nothing in `package.json` or `vercel.json` deploys Convex, so changes under `convex/` need a separate `npx convex deploy`. Otherwise the new UI can call functions that don't exist in production yet.

## Architecture

There is a single page and a single table. `app/page.tsx` holds the entire UI, with the header tabs switching between role views through local state rather than routes. `convex/campers.ts` holds every query and mutation, and `convex/schema.ts` defines the one `campers` table. Roles never talk to each other directly: each view subscribes with `useQuery`, and a mutation from one role shows up live on the others' screens.

A camper moves through this state machine, and each step stamps its own timestamp field:

| Transition | Mutation | Role |
|---|---|---|
| Waiting → Called (`tCalled`, `callSource`) | `callByIds` | Carline / Walk-Up |
| Called → Assigned (`tAssigned`, `runner`) | `assign` | Dispatcher |
| Assigned → Picked Up (`tPickedUp`) | `pickUp` | Runner |
| Picked Up → Dismissed (`tDismissed`) | `dismiss` | Runner |
| Called/Assigned → Waiting | `cancelCall` | Dispatcher |
| any → Waiting | `resetDay` | Admin |

- Only the call mutations check the current status. The others patch unconditionally, and the UI enforces order by choosing which buttons to show.
- `cancelCall` and `resetDay` clear fields by listing them, so a new per-day field must be added to `resetDay` (and `cancelCall` if it is set before pickup).
- Status values are duplicated in `convex/schema.ts` (`STATUS`) and in `app/page.tsx` (`STATUSES`, `STATUS_STYLE`, and the `counts` initializer in `Admin`). Keep them in sync.
- `code` is a 3-digit string shared by siblings, so it identifies a family, not a camper. Lookup fires only at exactly 3 digits.
- Runners are plain strings from the `RUNNERS` constant in `app/page.tsx`, stored on the camper and matched by exact name. Renaming one mid-day orphans the campers assigned to it.
- The access code (`ACCESS_CODE` in `app/page.tsx`) is only a client-side gate. It ships in the bundle, and the Convex functions are public with no auth check.

### Rendering is client-only on purpose

Convex crashed during SSR because Node exposes a broken `localStorage` global. Three pieces work around this: `app/Providers.tsx` loads the Convex provider with `ssr: false`, `App` in `app/page.tsx` renders nothing until mounted, and `instrumentation.ts` patches `localStorage` on the server. Keep components that use Convex hooks inside `AppInner`.
