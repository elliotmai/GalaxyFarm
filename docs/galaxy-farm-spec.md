# Galaxy Farm — Product & Architecture Specification

**Version 1.4 · August 2026 · Status: Approved for build — decision log in §12**

---

## 1. Overview

Galaxy Farm is a local-first progressive web app for managing a family beef-cattle operation and homestead near Fort Worth, TX, designed to grow into a show-calf boarding and training business. It manages registered cattle (Maine-Anjou, Chianina, Shorthorn), laying flocks, a garden, farm equipment, pets, and — later — client calves and horses.

The app serves three surfaces from one codebase: a full admin experience on desktop and mobile, touch-first kiosk screens mounted in the barn, and a scaffolded customer portal for the future boarding business.

**Non-negotiable qualities**, in priority order:

1. **Local-first / offline-capable.** Barn connectivity is spotty. Every read and write happens against an on-device store instantly; a sync engine reconciles with the server when signal returns.
2. **Clean architecture with obsessive modularization.** Each farm domain is an isolated module with pure domain logic, so new domains (horses, quail, a second property) bolt on without touching existing ones.
3. **Portability.** Cloud-hosted frontend forever; cloud-hosted Postgres now, migrating to self-hosted Postgres at the farm later, with zero application code changes.

## 2. Guiding principles

- **The domain layer knows nothing about the web, the database, or the cloud.** Entities and use cases are pure TypeScript, testable without any infrastructure.
- **Speak only standard Postgres to the database.** No provider-proprietary APIs (no Supabase client SDK, no vendor auth). This is what makes the future move to a self-hosted box a `pg_dump | pg_restore`, not a rewrite.
- **One Animal model, many species.** Cattle, chickens (as flocks), pets, client calves, and future horses share a kernel (identity, location, photos, instructions, health) and extend it per species. The boarding business reuses the same entities with an `owner` attached — no parallel system.
- **Derive, don't duplicate.** Calving due dates derive from breeding records; feed run-out dates derive from feeding plans; rule deadlines (bull ring by 8 months) derive from birth dates; the housesitter guide derives from live data. Manual entry is for facts, not for consequences of facts.
- **Everything spatial is one component.** The property map (pens/pastures) and the garden layout designer are the same SVG editor with different palettes.
- **Nothing is a dead end.** Every record a user can create, they can also find, edit, and remove — with validated input on the way in and a confirmation on the way out. This is a hard requirement, not a per-screen decision; the full contract is §4.5.

## 3. Stack

Your Next.js/React inclination is the right call — it's the strongest option for a PWA with three distinct surfaces, deploys first-class on Netlify, and has the deepest library ecozystem for the odd requirements here (SVG editors, e-signatures, PDF generation).

| Concern | Choice | Why |
|---|---|---|
| Framework | **Next.js 15+ (App Router) + TypeScript** | Route groups map perfectly to `/admin`, `/account`, `/kiosk` surfaces; Netlify has a first-party Next runtime |
| Monorepo | **pnpm workspaces + Turborepo** | Enforces module boundaries at the package level |
| Database | **PostgreSQL** (managed now → self-hosted later) | The portability requirement decides this outright |
| ORM / migrations | **Drizzle** | SQL-first, zero runtime magic, generates plain migration SQL that any Postgres accepts — ideal for the self-host move |
| Local store | **Dexie (IndexedDB)** + custom sync engine | Full control, no vendor coupling; see §5 |
| Validation | **Zod** | One schema per entity shared by client forms, sync payloads, and API handlers |
| Auth | **Auth.js v5** with credentials + Postgres adapter | Users live in *your* database, so auth migrates with it |
| Service worker / PWA | **Serwist** | Maintained Workbox successor for Next.js; app shell + asset caching |
| Photos & documents | **Cloudflare R2** via presigned URLs | 10 GB free, zero egress fees, S3-compatible (swappable to a home NAS/MinIO later) |
| Email | **Resend** | Free tier (~3,000/mo) covers alerts for years |
| UI | **Tailwind + shadcn/ui** + custom design system package | Professional look fast, fully ownable components |
| Charts | **Recharts** | Egg trends, feed spend, herd growth |
| PDF (housesitter guide, liability snapshots) | **@react-pdf/renderer** + print stylesheets | |
| Testing | **Vitest** (domain/use cases) + **Playwright** (smoke e2e) | |

Alternatives considered: SvelteKit (great, but smaller ecozystem for e-sign/PDF/PWA tooling); Supabase client SDK (fast start but couples auth/storage to a vendor, fighting the self-host goal); off-the-shelf sync services like PowerSync or ElectricSQL (excellent, revisit if the custom engine ever feels limiting — the repository pattern makes them drop-in replaceable).

## 4. System architecture

### 4.1 Monorepo layout

```
galaxy-farm/
├── apps/
│   └── web/                      # Next.js — presentation + composition root ONLY
│       └── app/
│           ├── (public)/         # landing, /book, /login
│           ├── (admin)/admin/    # full management UI
│           ├── (account)/account/# customer portal (scaffold)
│           ├── (sitter)/sitter/  # housesitter limited view
│           └── (kiosk)/kiosk/    # barn touch screens
├── packages/
│   ├── core/                     # shared kernel: base Animal, Zone, Task,
│   │                             #   value objects, domain events, Result type
│   ├── modules/
│   │   ├── cattle/               # each module contains ONLY:
│   │   ├── feed/                 #   domain/       entities, services, ports
│   │   ├── poultry/              #   application/  use cases, queries, DTOs
│   │   ├── garden/
│   │   ├── equipment/
│   │   ├── business/             # scaffold (schema + rules, thin UI)
│   │   ├── pets/
│   │   ├── horses/               # placeholder (roadmap active)
│   │   └── housesitting/
│   ├── infrastructure/
│   │   ├── db/                   # Drizzle schema, migrations, Postgres repos
│   │   ├── local/                # Dexie schema, IndexedDB repos
│   │   ├── sync/                 # outbox, cursors, conflict resolution
│   │   ├── storage/              # R2 adapter
│   │   ├── email/                # Resend adapter
│   │   └── quickbooks/           # port defined now, adapter later
│   ├── ui/                       # design system, SpatialEditor, charts, kiosk kit
│   └── config/                   # shared tsconfig/eslint/tailwind presets
```

**Dependency rules (lint-enforced):**
- `modules/*/domain` imports only `core`. Nothing else. Ever.
- `modules/*/application` imports its own domain + `core`.
- Modules never import each other; they communicate through IDs and domain events (e.g., `CalvingRecorded` → feed module offers a creep plan; business module listens to `AnimalAgeThresholdReached`).
- `infrastructure/*` implements repository ports defined in domain layers.
- `apps/web` is the only place everything meets (dependency injection at the route level).

The payoff: when the database moves home, only `infrastructure/db`'s connection string changes. If the API later moves home too, the application packages lift into a standalone Node service unchanged, with the Netlify frontend reaching it over Tailscale or a reverse proxy.

### 4.2 Offline-first sync engine (`infrastructure/sync`)

- **Reads:** UI always reads from IndexedDB via live queries — instant, works with zero bars in the barn.
- **Writes:** every mutation is a command written atomically to the local store *and* an **outbox** (ULID id, entity, field patch, timestamp, deviceId).
- **Push:** when online, the outbox drains to `/api/sync/push`; the server applies patches with **field-level last-write-wins** and records every superseded value in an audit log (so a rare conflict is recoverable, not silent). Ties on an identical timestamp break on the higher deviceId — arbitrary, but deterministic, which is what matters when every device has to reach the same answer without talking to the others. The audit is a **field-level change log rather than a conflict-only log**: see decision 23.
- **Pull:** per-entity `updatedAt` cursors via `/api/sync/pull`; deletions ship as tombstones.
- **Photos/documents:** compressed client-side, queued, uploaded to R2 via presigned URLs when online; records store the key immediately and render a placeholder until synced.
- **Conflict reality check:** two writers (you two) plus kiosks, mostly appending records — real conflicts will be vanishingly rare. LWW-per-field + audit log is the right amount of machinery.

A nice side effect: because reads never wait on the network, a scale-to-zero database with cold starts (see §12) is invisible to daily use.

### 4.3 Auth, roles, permissions

Roles from day one, cheap to add now and painful later:

| Role | Access |
|---|---|
| `owner` | Everything, user management, settings |
| `member` | Everything operational (the two of you are both owners; this exists for future family/employees) |
| `customer` | `/account` only — their animals, milestones, forms, invoices |
| `housesitter` | `/sitter` only — care guide, today's chores (check-off), emergency info; time-boxed access window |
| `breeder` | `/breeder` only (including `/breeder/office`, the office tablet), from a link made on the breeding group screen (no account; token stored hashed, revocable): log heats, mark cows in the current breeding group bred, tick the group's feeding. Amended 2026-12-11 (design requirements, build step 1b): the same page is the Simple view, so the link also counts a feed on the shelf (a `correction` entry), enters a semen-tank nitrogen reading, and reads and ticks today's house list, the last only while a trip on the books says somebody is away. It reads no other record and holds none on the phone |
| `kiosk` | Device-scoped token; read + whitelisted quick actions (log eggs, complete chores, move animals between pens). PIN unlock for anything else |

Permission checks live in the application layer (use cases declare required capability), not in UI conditionals.

**Accounts are invited, never issued with a password.** Farm roles have no public sign-up (customers are the exception, at `/signup`, decision 60): an owner adds somebody by name, email, and role from `/admin/settings`, and the account is created with *no* password and a single-use invitation link (256-bit token, stored only as a SHA-256 hash, good once, lapsing after a week). They set their own password at `/invite/[token]`. A password chosen on somebody's behalf is a password two people know, it travels over whatever channel is to hand, and it is almost never changed afterwards. The same action re-issues a link, which makes it the password-reset path as well — and re-issuing invalidates whatever came before it. Until acceptance the account exists, holds its role, appears in the list, and cannot sign in: "invited and never accepted" and "switched off" are different states with different answers, and one `active` flag would say the same thing about both. A `housesitter` cannot be saved without both ends of an access window, because access that never lapses is the one thing the role exists to prevent.

**Connected apps.** Another of the household's apps — the kitchen's Fridge Board first — may read this farm server-to-server: the property's location, today's chores, and the housesitter guide's contacts and notes, and tick a chore done or undone. It is not a role and holds no session; it is a bearer token, minted by an owner under `/admin/settings` → Connected apps (`integrations.manage`), shown once, stored only as a SHA-256 hash in `api_tokens` (outside sync, with `kiosk_pins`), scoped to one property, and revocable — a revoked token is refused from its next request. Two endpoints, versioned in the path:

- `GET /api/board/v1` → `{ property: { name, lat, lon, timezone }, date, chores: [{ id, title, detail, slot, done, eggs }], sitter: { contacts: [{ name, role, phone }], notes: [{ safety, text }], intro, doNotHandle: [string], care: [{ title, items: [{ name, detail, safety, safetyLabel }] }] } }`. `date` is today in the property's timezone. `chores` is exactly the kiosk's Today's Chores board — the same `choreDaySheet` and feeding derivation, run in the farm's day rather than the server's — with `slot` one of `owed | morning | midday | evening | night`. `eggs` marks the egg round (an egg-collection chore by its title, the rule every screen here uses); a board client that ticks it should ask for the egg count: with the egg endpoints below in a popup of its own (Hive's fridge board does this), or by opening Egg Quick-Entry at `/kiosk/eggs?from=hive` in Hive's frame, which posts `{ type: "hive:close", v: 1 }` to its parent once the count is logged. Signed out, that page goes to `/login?as=person` (Sign in with Hive) rather than to pairing. `sitter` is Housesitter Mode, as plain text and gated on the guide's `includes` exactly as the kiosk is: "Who to ring" as `contacts`; the do-not-handle callout as `doNotHandle`; the guide's intro; and `care`, the "The animals" tab's sections in its order — pens (`safety` and `safetyLabel` are the pen's effective level), pets (the pet's own level), rations, the standing routine — followed by each hand-written section, empty sections omitted, every `detail` one line with its facts joined by " · ". `notes` is the first cut's flat list (safety first, then intro and sections), kept unchanged for existing callers.
- `POST /api/board/v1/chores/{id}` with `{ done }` → `{ ok: true, done }`. The kiosk's own write (`tickChore` through `applyPushAndMark`), so it lands in the sync audit as device `app:<token id>`, with `completedBy` the token's id, and bumps the change stamp. Only a chore on today's sheet resolves; anything else is `404 { error: "not_found" }`.
- `GET /api/board/v1/eggs` → `{ date, flocks: [{ id, name, today }], today, max }`: Egg Quick-Entry's screen before anything is counted, in the farm's day. `flocks` are the active ones by name, each with what it has given today; `today` is every egg logged today; `max` is the kiosk's per-collection limit.
- `POST /api/board/v1/eggs` with `{ count, flockId? }` → `{ ok: true, date, flocks, today, max }`. Egg Quick-Entry's own write (one row, count only) through `applyPushAndMark`, attributed to the token as a tick is. With no `flockId` and one active flock, it is logged against that flock; a `flockId` that is not one of the farm's active flocks, or a count over `max`, is `409 { error: "refused", detail }`; anything but a whole `count` of 1 or more is `400`.
- **Breeding groups, for Hive's chatbot** (`lib/board-groups.ts`). Only a Hive pass that names a person whose role here is owner or member gets in (the role rides on the caller); a minted token, the household screen, a housesitter or a customer is `403 { error: "forbidden" }`. Every write takes `dryRun: true`, answering with exactly what it would do and writing nothing, so the chat can show the person first; a write that creates records takes `key` and `at` (ms), and its ids are worked out from them, so the same write sent twice adds nothing the second time. Writes land through `writeRecords` as device `hive:<user id>`; a refusal is `409 { error: "refused", detail }`.
  - `GET /api/board/v1/groups` → `{ today, groups: [{ id, name, startsOn, phase, day, current, headCount, ours: [cow], owners: [{ dropOffId, ownerId, owner, service, serviceKey, ownerPullsCidrs?, droppedOffOn, pickUpOn?, pickedUpOn?, breedingOn?, site?, cows: [cow], notes? }], notes? }], customers: [{ id, name, phone? }] }`, cow `{ id, tag, status, tagColor? }`, days `YYYY-MM-DD` in the farm's timezone. Open groups only, soonest first.
  - `POST /api/board/v1/groups` with `{ name, startsOn, notes? }` starts a group; a second open group of the same name is refused.
  - `POST /api/board/v1/groups/{id}/owners` with `{ ownerId? | ownerName, phone?, droppedOffOn?, pickUpOn?, tags?, head?, tagColor?, service?, ownerPullsCidrs?, breedingOn?, site?, notes? }`: the group screen's Add owner, except the cows are `expected` (not fed or counted until marked arrived there). The owner is the customer with that id (or anybody with that id who already has an open entry in this group, so a card whose customer tag came off can still be changed), else the one customer with that phone or name, else a new customer contact. A blank string is nothing sent. A tag this owner has brought before is the same cow again (a departed one goes back to expected); other tags are new cows; `head` beyond the tags get stand-in names ("Butch cow 3"). An owner already in the group has the cows added to their open drop-off. `on_site` (breeding at their farm) needs `breedingOn` and `site` (kept from their entry when they are on_site already), and carries no pick-up: its day is `breedingOn`, so a `droppedOffOn` or `pickUpOn` sent with it is not used. Either of `breedingOn` and `site` sent with another service is refused. A new booking for an owner marked "Don't take their cattle" is refused (409).
  - `POST /api/board/v1/groups/{id}/cows` with `{ tags }` puts the farm's own cows in by tag (answering `added`, `already`, `unknown`, and `elsewhere` for cows also in another open group).
  - `POST /api/board/v1/breeding` with `{ kind: "heat" | "bred", tags, when?, standing?, note? }` logs heats or breedings for cows in the group being worked now through the breeder's own functions (needs `breeding.log`). A cow already bred or carrying is skipped, as is a heat already logged within the hour.

**Eggs to the kitchen.** The farm also writes the other way, to KitchenHub, so eggs collected here turn up in the kitchen's stock without being typed twice. Whenever an egg log or disposition is written — by any writer, since it hangs off `applyPushAndMark`, and only after that write has committed — the server sends each changed record **as it now is** to KitchenHub's `POST /api/farm/eggs`: `{ timeZone, records: [{ id, type: log | disposition, version, date, quantity, kind?, deleted }] }`, where `version` is the record's `updatedAt` and `date` is its day in the property's timezone. KitchenHub keeps a ledger of what each record last contributed (a collection adds its total, eggs `given` or `sold` come off, `kept` and tombstoned records count for nothing) and moves its one Eggs item by the difference, so a send that repeats, arrives late or out of order never counts an egg twice. **The records are the outbox**: one is waiting while its `updatedAt` is newer than the version KitchenHub last acknowledged (`kitchen_egg_sends`, outside sync with `api_tokens`), so a failed send loses nothing — it is retried by the next egg write, or by any push while the last send stands failed (`kitchen_egg_links.last_error`). Records created before the link's `started_at` are never sent, so switching it on does not pour the egg history into the fridge. The credential is a KitchenHub Connected apps token, which names one household; `KITCHENHUB_URL`, `KITCHENHUB_TOKEN` and `KITCHENHUB_PROPERTY_ID` (all three, server-only) pair it with one farm property, and that pairing is the whole mapping — no email matching, no guessing. `apps/web/lib/kitchen-eggs.ts` is what is sent, `kitchen-egg-store.ts` the reading, sending and bookkeeping.

**From Hive, as a person.** Hive (the household's home-screen app, in the Fridge-Board repo) may instead send `Authorization: Hive <pass>`: a JWT signed with Ed25519 by Hive's server, made for this app (`aud: "galaxyfarm"`), good for two minutes, carrying an email Hive has confirmed. It is checked with Hive's public key (`apps/web/lib/hive-pass.ts`; not secret) and resolves to the live user with that email: an owner or member, or a housesitter inside their access window, who can sign in. The caller then acts on that user's property as that user — writes land as device `hive:<user id>` with `completedBy` the user's id — and no token is stored anywhere. Customers, kiosk accounts and unknown emails are refused like a bad token.

**From Hive, as the household.** Hive can also be signed in as a household rather than a person: a *household screen*, such as the fridge tablet. Its pass is a *household pass* — the same signature, audience and two minutes, but `kind: "household"`, no email (`email` null, `email_verified` false, and read that way whatever it carries), the Hive household's id, and `members`: that household's people's confirmed emails, owners first. The board API takes it as the farm of the first of those people who is an **owner** here and could sign in, acting as that owner exactly as their own pass would, labeled "Hive household screen"; members, housesitters, customers and unknown emails never make a farm the household's, and with no such owner it is refused like a bad token (`householdCaller` in `apps/web/lib/board-store.ts`). It never signs anyone in to the app: on the tablet, GalaxyFarm's own screens are a paired kiosk (§4.4).

**Signing in with Hive.** The same pass signs a person in to the app itself, so whoever is signed in to Hive is signed in here without typing anything. `/login` asks for one: inside Hive's frame from Hive's window (`postMessage`, which Hive answers only to this site's address), and otherwise, once per visit and never in the installed app, by a top-level step through Hive's `/api/hive/hop`, which comes straight back with the pass in the URL fragment, or with none when Hive is signed out. The `hive-pass` Credentials provider admits exactly the people the board does — an owner or member, or a housesitter inside their access window, who could sign in with their password — and issues the same session the password provider would, carrying the same fields; customers and kiosk accounts still sign in with their password (`apps/web/lib/hive-sign-in.ts`). Nobody signed in to Hive, or no account here: nothing happens, and the form is the way in as before.

Anything without a live token or a good pass is `401 { error: "unauthorized" }`. No CORS: the caller is a server, never a browser.

### 4.4 Kiosk mode

Barn screens pair via a one-time code and hold a long-lived device token. Kiosk home offers preset boards: **Pen Board** (property map + who's where + care instructions), **Calendar**, **Today's Chores**, **Egg Quick-Entry** (count only: big −1 / +1 / +6 / +12 buttons per coop, logged once as one total — no color or size; ticking off an egg-collection chore — “Collect eggs”, “Collect chicken eggs” — anywhere a chore is ticked opens it and hands back there once logged: the kiosk boards, the home screen and `/admin/chores` (today only), and, through the board API's `eggs` flag, the fridge board and Hive's chore widget), **Program Day Sheet** (today's show-program schedule as a calf × activity grid — tap to check off rinses, exercise, and training slots as they happen), **Housesitter Mode**, and **ZNT Office** (the breeding group, the whiteboard and the tank, for the tablet in the ZNT office; a kiosk may log heats and breedings and write on the whiteboard, the same narrow writes as the breeder's link). Large touch targets, high contrast, auto-refresh on sync, screen-wake hints. Any screen can be locked to a single board from settings.

### 4.5 Data operations contract (non-negotiable)

Every entity in this specification is subject to the following contract. It is not a per-screen design decision and not a "nice to have for v2" — a feature is not complete until it satisfies all four clauses, and CI enforces them (§11.1).

**1. Full CRUD, everywhere it applies.** Every entity a user can create, they can also list/read, update, and delete. No write-only screens, no records that can only be fixed by editing the database directly. Concretely, each entity ships all of: a **list** view with search/filter appropriate to its volume, a **detail** read view, a **create** form, an **edit** form, and a **delete** action.

*The applicability exceptions are enumerated, closed, and small.* Anything not on this list gets full CRUD:

- **Derived read models** — projected `CalendarEvent`s, per-animal and herd P&L, feed run-out dates, a zone's effective safety level, resolved care instructions, dressing percentage, ADG. These have no CRUD of their own because they are recomputed from their sources; you edit the source record and the derivation follows. This is the "derive, don't duplicate" principle (§2) — a derived value that could be edited directly would be a second source of truth.
- **Immutable legal and audit records** — signed liability-form PDF snapshots (§5.7), sync audit-log entries (§4.2), and the outbox history. These are create-and-read only. Corrections happen by superseding entry (a new signed version, a compensating record), never by mutation, and never by deletion.
- **System-owned rows** — schema migration history, device pairing tokens and connected-app API tokens (revocable, not editable).

Everything else — every log, every record, every plan, every template, every join like `ZoneAssignment` — is fully CRUD-able by a user with the capability for it. Where an entity maintains a running total from an append-only log (flock headcount via its adjustment log, feed on-hand via purchases and consumption), the *log entries* carry the CRUD and the total re-derives; the total itself is never directly editable.

**2. Validated input at every boundary.** One Zod schema per entity is the single definition of what valid data is, and it is shared by the client form, the sync payload, and the API handler — the same schema, imported, not three copies that drift. Validation runs at every boundary crossing, including the sync push handler: data arriving from a local store is not trusted just because it came from our own client. Domain invariants that Zod cannot express (a calving date cannot precede its breeding date; a `ZoneAssignment.to` cannot precede its `from`; straw count cannot go negative) live in the domain layer as pure functions and are enforced in the use case, not in the form. Errors surface per-field on the control that caused them, never as a single opaque "invalid input."

**3. Confirmation before every destructive action.** No delete, anywhere, on any surface, happens on a single unconfirmed tap. The confirmation must state **what** is being deleted by name, and **what else it affects** — "Delete pen *North Trap*? 4 animals are currently assigned to it." A generic "Are you sure?" does not satisfy this clause. Three tiers:

| Tier | Applies to | Interaction |
|---|---|---|
| Standard | Ordinary records — a log entry, a task, a photo | Confirmation dialog naming the record; undo toast afterward |
| Elevated | Records with dependents, or anything on a kiosk | Dialog naming the record *and* listing dependents; on kiosk, PIN unlock |
| Typed | Whole-aggregate deletes — an animal with history, a zone, a contact, a property | User types the record's name to enable the confirm button |

Bulk deletes state the exact count and are always at least Elevated. The same rule governs other irreversible actions that are not technically deletes: terminating a boarding agreement, voiding an invoice, revoking a kiosk device, clearing a sync queue.

**4. Soft delete, restore, and purge.** Deletes write a tombstone (§4.2) rather than removing the row: `deletedAt`, `deletedBy`, and reason where the UI collects one. Deleted records leave the normal lists and the sync read path but remain restorable from a **Trash** view for a configurable retention window (default 30 days). Permanent purge is a separate, `owner`-only, Typed-tier action. This is what makes the confirmation dialogs honest — the answer to "what if I confirm by mistake" is always "restore it from Trash," and it is what lets deletions replicate safely to kiosks and other devices instead of resurrecting on the next pull.

**Referential integrity is a declared decision, never an accident.** Every relationship declares its delete behavior — `restrict` (block the delete and say what is in the way), `cascade` (delete dependents, listed in the confirmation), or `detach` (null the reference and keep the dependent). A relationship with no declared behavior is a build-time error, not a runtime surprise.

**Offline behavior.** Deletes are ordinary mutations: confirmed locally, written to the local store and the outbox together, drained when signal returns. The confirmation dialog never waits on the network, and a delete performed in the barn with zero bars behaves exactly like one performed at the kitchen table.

## 5. Domain model

Field lists below are the significant ones, not exhaustive schemas. All entities carry `id (ULID)`, `propertyId`, `createdAt`, `updatedAt`, soft-delete tombstones, and audit metadata. Everything hangs off `propertyId` so multiple locations later is a query filter, not a migration.

### 5.1 Shared kernel (`core`)

**Property** — name, address, timezone, growingZone (auto-suggested from ZIP against the USDA dataset, editable — dynamic per property as requested), map imagery (§8: Google satellite online, cached NAIP snapshot offline).

**BrandingConfig** — the farm name and the business name are **global variables, never strings in code**: stored in settings (env-var fallbacks) and injected into every page title, navigation header, email template, PDF (housesitter guide, liability form), kiosk board, and the customer portal. Both names are undecided today — set them in one place whenever you land on them and the entire app updates. One deliberate exception: signed liability-form PDF snapshots retain the business name as it read at signing, because those are immutable legal records.

**Zone** — the universal "place": `type: pen | pasture | coop | barn | stall | garden_area | working_facility | off_site | area` (`working_facility` added v1.3 — the tub and chute hold cattle under handling but nothing lives there, so they must not render on the Pen Board as though something did; `area` added v1.5 for the same reason in reverse — North and South *hold* pens rather than being one), name, **parentZoneId** (added v1.5 — the area or barn this sits in), `indoor/outdoor`, capacity, polygon geometry for the map, **baseline safetyLevel** (hazards of the place itself — electric fence, footing, equipment; see *Safety levels* below), **waterSourceIds** referencing **WaterSource** records (added v1.3 — see below; feeds the freeze alerts in §6), **customInstructions** (rich text — group-level care instructions live here), active flag. Nine zones seeded — **Pasture, Hay Field, West Pen, Pen 1, 2nd Pen, Pen A, Pen B, Tub/Chute, and Randy's pasture** (the neighbor's, used on and off); see `docs/property-layout.md`. Fully editable as the layout changes. **Zones group into one another through `parentZoneId`** (added v1.5): stalls are in barns, and pens and pastures are in areas — the same sentence twice, so one field rather than a parent for barns and a separate group name for areas. The group is a Zone, not a string on each pen, because a string gets retyped until "North", "north" and "Norht" are three groups nobody meant; and because a barn is then picked **by name** — a stall is in the Red Barn, not in "a barn". `canContain` fixes the legal pairings (no area inside an area, no stall loose in a field) and `possibleGroupsFor` additionally refuses to put a zone inside its own descendant. **A zone with no parent is its own group**, which is the ordinary state, not a gap. `indoor` decides which of an animal's two slots a zone fills (§5.1 *Zone assignment*): one inside and one outside at once, because a horse has a stall and a pasture both. Note three open modeling questions recorded there: tanks are shared between zones, one tank is seasonal, and the tub needs a zone type that is not `pen`.

**WaterSource (added v1.3)** — a trough, tank, or natural water as its own record: name, `type: auto_refill | static_tank | pond | creek`, `hasHeater`, `cover: none | off | on` (added v1.4), `active`, notes. Zones reference sources many-to-many, because **tanks are shared**: on this property four tanks serve eight zones, one of them serving three. Modeling water as a boolean on Zone would fire the §6 ice-breaking chore once per *zone* — eight chores for four tanks, sending someone to the same trough three times, and a chore list that does that stops being trusted. One chore per tank; the heater is a property of the tank rather than of every zone drinking from it; `active` is false while a seasonal tank is stowed, so it raises nothing. **Covers, not heaters, are the mitigation in use here** — no tank on the place is heated and none is wanted — so the cover carries three states rather than a boolean: "there is none" and "it is off" lead to different work, and only the second is something to go and do. A cover slows ice; it does not stop it, so a fitted cover never clears the morning check.

**Pasture care (added v0.7)** — land upkeep tracked per zone. **PastureCareLog**: action (`seed | overseed | fertilize | spray | mow | drag | soil_test`), product/variety (e.g., winter rye), rate (lbs or units per acre), cost, date, attachments (soil-test results), notes. Seed, fertilizer, and chemical stock live in the supplies module, so costs flow into whole-farm operating reports and per-pasture cost history. A pasture can be marked **resting** — it renders dimmed/hatched on the Pen Board, and moving an animal into a resting pasture prompts a confirmation. Seasonal work (overseed rye every fall, fertilize each spring) uses recurring task templates tied to the zone, so the reminder shows up on the calendar and chore list when the season comes around.

**Animal** (base) — species, name, tagNumber, sex, dob (or estimate), status (`active | sold | deceased | processed | boarding | departed`), ownership (`own | client` + optional ownerId), **safetyLevel + safetyNotes** (see *Safety levels* below), photos[], **customInstructions** (animal-level), notes.

**ZoneAssignment** — animalId, zoneId, from, to. Current location is the open assignment; history is free. Client calves can hold *two* concurrent assignments tagged `inside` and `outside`.

**CareInstruction resolution** — any animal's effective instructions = its own instructions + its current zone's instructions + any group instructions, displayed merged on the Pen Board and in the housesitter guide.

**Safety levels (added v0.5)** — a farm-wide handling/difficulty scale so helpers know what they can safely interact with. Five levels with configurable labels, defaults:

| Level | Color | Default meaning |
|---|---|---|
| 1 | Green | Safe for anyone — gentle, halter-broke |
| 2 | Lime | Safe with basic caution |
| 3 | Yellow | Confident handlers only |
| 4 | Orange | Owners only |
| 5 | Red | Do not handle / do not enter |

Every animal carries a level plus **safetyNotes** stating *why* ("kicks when cornered," "protective with calf at side"). Every zone carries a baseline level for the place itself, and its **effective level is derived: max(zone baseline, highest-level animal currently inside)** — so a green pen turns red the moment the bull is moved into it, automatically, everywhere at once. Smart default: a dam is auto-suggested to an elevated level from calving until you clear it (protective mommas). Badges render on Pen Board zones (border color) and animal chips, stall cards, rosters, and profiles; the housesitter guide and `/sitter` view lead every pen section with its level and list what a helper may and may not interact with.

**FeedingPlan** — a plan owns its animals (decision 49): one `species`, the `animalIds` it feeds (and `flockIds`, for poultry, counted by headcount), `portion` (`each | total` — what each animal gets, or what they all get together), where they are fed (`placeZoneId` for livestock, `placeLabel` in words for a pet or a spot), lines of `{feedTypeId, quantity, unit, frequency, timeOfDay, receptacle, notes}`, special notes, and `active`. An animal may be on several plans — a base ration and a supplement — and its demand is the sum. The receptacle (bowl, dish, tongs, pan, bucket, bunk, trough, tub, hay ring, hay rack, hay net, creep feeder, hanging feeder, on the ground, by hand) is per line and offered per species.

**Contact** — one CRM for everyone the farm touches: tags (`vet | ai_tech | customer | buyer | seller | feed_vendor | supply_vendor | processor | hauler | emergency | friend_family`), multiple phones/emails, address, company, notes, and **linked history** — animals bought from or sold to them, treatments they administered, feed and supply purchases from them, egg dispositions, and (Phase 5) bookings, agreements, and invoices. Business customers are a Contact plus a portal login; the emergency-tagged subset auto-populates the housesitter guide. Route: `/admin/contacts`.

**Attachment** — polymorphic file link (registration papers, manuals, receipts, signed forms) → R2 key.

**Task / ChoreTemplate** — recurring templates (daily, weekly, cron-ish) generate dated instances; completable from kiosk; assignable; overdue state feeds notifications. Only a chore somebody wrote down carries forward as "Owed from earlier" until it is done. A template's instance, or a derived chore (feeding, weather), belongs to its own day whether it was ticked, never touched, or ticked and then un-ticked: a missed day shows as missed on that day's sheet and is not stacked onto the days after it. A template may also wait for the weather (`freeze_tonight`, `frost_tonight`, `freezing_today`, `rain_coming`, `wind_coming`, `heat_today`; added v1.8): it then generates only on days the forecast shows that, and is kept when no forecast could be read. The two "before" conditions look from the morning to noon the next day — rain likely (≥ 50 %), or gusts ≥ 40 mph / sustained ≥ 25 mph, or an NWS wind, storm or flood alert — and when the weather arrives during the day the chore is due by then. The weather's own jobs — covers the day before a freeze, an ice check per tank on a freezing morning, row cover on a frost night with something planted out — are derived chores on the same day sheet (§6), ticked like any other and keyed by tank and day.

**CalendarEvent** — mostly *projected* from other modules (calving windows, withdrawal ends, maintenance due, rule deadlines, planting windows, drop-offs) plus manual events. The calendar is a read model, so nothing is entered twice.

**Roadmap** (generic aggregate) — used by cattle, horses (active now), and equipment. Items: `type: goal | milestone | wishlist | planned_action`, title, detail, targetDate/season, priority, budgetEstimate, status. Cattle adds structured PlannedMatings (§5.2); equipment adds wishlist costing (§5.6).

**PurchaseCandidate** (generic aggregate, added v1.1) — the specific thing you are *actually looking at*, as opposed to the wishlist item saying you want one. A Roadmap wishlist entry says "truck, need, ASAP"; a PurchaseCandidate is "2018 F-250, 96k miles, $34,500, listed here." Many candidates hang off one wishlist item, and the point of the aggregate is to line them up next to each other when a large amount of money is about to move.

Shared fields, identical across every domain: `roadmapItemId` (optional — the want this would satisfy), title, **status** (`watching | contacted | inspected | offer_made | purchased | passed | gone`), askingPrice, **listingUrl**, seller → **Contact** (the CRM already holds vendors, sale barns, and private sellers), location + one-way distance, listedDate, firstSeen, expiresAt or sale date, photos[], attachments[] (listing snapshot, inspection report, papers), **pros[] / cons[]**, notes.

**Costs are itemized, not guessed.** `additionalCosts[]` of `{label, amount}` covers hauling, inspection, immediate repairs, commission, and anything else that only shows up after you say yes. **Total acquisition cost = askingPrice + Σ additionalCosts** is derived and is the number the comparison view sorts on, because the sticker price is the one number that never decides anything. Against the parent wishlist item's `budgetEstimate` the app shows over/under.

**Comparison view** — the real feature. Candidates for one wishlist item side by side as a table: the shared fields, the domain-specific fields below (§5.2, §5.6, §5.9), total acquisition cost, distance, days on market, and your own pros and cons. Sortable, exportable, printable — a decision this size gets discussed away from the screen.

**Planned → actual.** Marking a candidate `purchased` converts it into the real record — an `Equipment` (§5.6) or an `Animal` (§5.1) — carrying over the price, seller contact, photos, and attachments as the acquisition record. Same pattern as PlannedMating → BreedingRecord and PlannedPlanting → Planting: the plan becomes the fact in one tap, and nothing is typed twice. Marking one `passed` keeps it, with the reason — the record of what you turned down and why is worth as much next year as the record of what you bought.

**Notifications** — sale or auction date approaching, listing expiring, a candidate sitting in `watching` past a configurable age, and total acquisition cost crossing the wishlist item's budget.

### 5.2 Cattle module

**CattleProfile** extends Animal — breed composition as percentages (e.g., ½ Maine-Anjou ¼ Chi ¼ Shorthorn — show cattle are rarely purebred), polled/horned, color/markings, **registrations[]**: `{association: Maine-Anjou | Chianina | Shorthorn | Angus | other, regNumber, tattoo, registeredName, epdSnapshot?}` — an animal can be papered in multiple associations. Registries are named by the breed whose herdbook they keep, not by the association's initials: `ASA` is the American Shorthorn Association here and the American Simmental Association elsewhere, and the two herdbooks have overlapping numbers.

**The papers, for every animal** (ours first; a customer's cow gets the same fields with her owner shown, all optional). The cow page's **Papers** card shows herd ID, registered name, AMAA and ACA numbers, sire and dam (linked by id when on farm), embryo and transfer date, breed %, DOB, birth weight, color, sex, H/S/P spelled out (`hornStatus`, a chip), comments, and a **Structure** section (`structure`: high tail head, calf size, depth, length). Breeding history is shown by year, one row per attempt: AI sire and date, rebreed sire and date, clean-up bull, due date, comments, all derived from breeding records. The herd list has a desktop **Papers** table: sortable, with CSV export. Embryo, transfer date and birth weight are read from the calving and breeding records where the animal was born here, with `cattle_profiles` fallbacks for animals bought in (migration 0065). A calf's price and sold-to come from her sale record. The field mapping from the old herd sheets is in `docs/herd-records-mapping.md`.

**Pedigree** — sire/dam references resolving to either an on-farm Animal or an **ExternalAnimal** (name, regNumber, association, own sire/dam refs). External ancestors chain recursively, giving "all the way back" depth without requiring every ancestor to be a farm record. Pedigree view renders the standard 3/4/5-generation tree with drill-down.

**SemenInventory** — sire (ExternalAnimal or own bull, picked from the ancestors on file — the catalog offers the tank as the last step of bringing a bull across), strawsOnHand, tank/canister/cane location, source, pricePerStraw, purchase date. Decremented by AI breeding records, which inherit the straw's sire so the calf is pedigreed from it at calving.

**SyncProtocol** — named templates (e.g., 7-day CO-Synch + CIDR) as day-offset steps; applying one to a cow projects each step onto the calendar with notifications.

**HeatRecord** — cow, observed datetime, intensity, notes; supports 21-day return predictions.

**BreedingGroup** — one round of the synch protocol, worked by two people (what ZNT Manager used to hold): name, day 0 (CIDRs in), the farm's own cows in it, and the feeding plan its client cows are fed on. Owners bring cows for it: a **GroupDropOff** per owner and visit names the owner (a contact), drop-off and pick-up dates and the cows, which are ordinary animals with ownership `client` and status `boarding` while here (`departed` once picked up). Each protocol step done for a cow is a **ProtocolStepLog** (CIDR in on day 0; CIDR out and Lutalyse together on day 7), so it can be taken back. Breeding is on heat over days 9 to 11, by the AM/PM rule (breed about twelve hours after standing heat is first seen; a heat counts for a day). Marking a cow bred writes a BreedingRecord carrying the group, which may leave the sire out since the straw is the owner's; a later CalvingRecord (or an open pregnancy check) ends "bred", so a cow of ours comes into the next group without anybody clearing a flag. Today's catch list (steps due, cows to breed, pick-ups due), who needs bred and who is carrying are all derived (`module-cattle` `domain/breeding-group.ts`), so both people see the same list. The breeder, who is not a member, works the group from a link that opens only his page: mark bred, needs bred, log a heat, feed. He sets groups up there too (Eli, 2026-12-10; `/breeder/groups`): start a group, and add an owner with how many head they are bringing, what the farm does for them and a note, through the writers the board API uses. An owner already in the group is changed, never added twice. He cannot remove an owner, rename or close a group, and sees customers by name (with the last four digits of a phone when two share a name), never a phone number, email or address off their card. **Partial pick-up** (Eli, 2026-12-07): a pick-up takes the cows ticked and keeps the rest on the same drop-off, one group, never a split. Each cow carries her own `pickedUpOn` in the drop-off's plans (no new column); her calf goes with her, and she goes `departed`. The drop-off is picked up, and its invoice can be built, only when its last cow has gone. Yardage bills each cow to her own day. A cow put back "not picked up yet" reopens the drop-off.

**BreedingRecord** — dam, method (`AI | natural | ET`), the sire said any of four ways — a straw from the tank (which it decrements), a bull here, an ancestor on file, or his name typed in for semen the farm never held and services done elsewhere — embryo details if ET, date, technician, linked protocol, **pregCheck** {date, result, method}, projected due date = breed-configurable gestation (default 283 days) → creates a *calving window* calendar event two weeks out with notification. A service with no sire at all is saved with the sire unknown and flagged "sire unknown" in the list (Eli, 2026-12-07); the due date and calving window still show, and the calf is pedigreed when the sire is picked.

Services are **grouped into attempts**, derived rather than stored (§2): a cow that comes back open is bred again — often to a different bull, sometimes by a different method — and what the log answers is not "what happened on 14 February" but "what it took to get her in calf". An attempt ends at a calving, or when more than a full gestation has passed since the last service. Only the service that still stands projects anything: one due date per attempt, not one per service, and a re-breeding retires the window, the preg check and the watch of the service it answers.

**CalvingRecord** — dam, **the breeding it answers**, date, birthWeight, calvingEase (1–5), vigor, notes, assist details; **creates the calf as a new Animal** with pedigree pre-wired to dam + service sire. The link runs both ways: the breeding log shows the calf that came of each service and the actual gestation against the projection, one service answers one calving, and a service she has answered leaves the calving watch.

**Customers' calves** (Eli, 2026-12-07). A customer's cow calves through the same calving flow: the calf is owned by the customer, pedigreed to the cow and the service sire (sire unknown is allowed), placed in her pen while she is on the farm, and the service it answers is linked, so it leaves the calving watch. "Calf born" on the customer page records the calving and then offers a drafted note, copied or opened in mail; nothing is sent. The customer page's **Calves here** groups each calf under its cow and shows sex, age in days, birth date, sire, weaning readiness (the weaning watch's 120 and 150 days) and flags for not yet weaned, needs a tag, needs birth weight and sire unknown. `/admin/customers` shows a count of calves here per customer, and Today's calving and weaning watch name a customer's animal with its owner. In the portal, `/account/animals` lists each calf with its cow, birth date and whether it is here with her or at home. A customer can edit a calf's name, tag, color, marks, breed and bull or heifer (`saveOwnerCalf`, with the owner check); its birth date, dam, owner and sire stay the farm's record. Calves are derived from the existing animals, profiles and calving records, so there is no migration. The calving flow makes one calf per calving, so twins are not yet supported.

**WeightRecord** — animal, date, weight, context (`birth | weaning | yearling | other`). Birth weights are the reliable ones; weaning/yearling fields exist and, when present, the system computes ADG between any two weights and unadjusted 205-day weaning weight. (Association age-of-dam adjustments: future enhancement.)

**HealthRecord** — animal, type (`vaccination | treatment | exam | injury | deworming`), product → MedInventory, dose/route, administeredBy, vet contact, cost, **withdrawalDays → computed withdrawalEndDate** with a hard flag on the animal until it passes (critical for beef). Vaccination protocols can schedule boosters.

**MedInventory** — product, qty, unit, expirationDate (expiry alerts), cost, defaultWithdrawalDays, storage location.

**AcquisitionRecord / SaleRecord** — counterparty contact, date, price, type (`private | sale_barn | auction | breeding_stock | show`), transport notes. 

**ProcessingRecord** (packer) — processor contact, dates, **liveScaleWeight, hangingWeight (HCW), computed dressing %**, processing cost, payment received, and **CutLine[]**: `{cut, pounds, disposition: kept | sold, pricePerLb?, buyer?, total}`. Rolls up: revenue from sold cuts, pounds kept for the freezer, and full per-animal picture.

**Per-animal P&L** (read model) — acquisition/breeding costs + allocated feed (§5.3) + health costs + processing costs vs. sale/packer/cut revenue. Herd-level rollups feed Reports.

**CattleCandidate** (extends PurchaseCandidate, §5.1) — breeding stock and show prospects under consideration. Adds: breed composition, sex, DOB or age, **registration status** (association + number, or "unpapered"), EPD snapshot where published, pedigree reference — which may point at an existing **ExternalAnimal**, so a sire you already track in someone else's pedigree resolves without re-entry — bred/open and service sire if bred, sale type (`private | sale barn | auction | online sale | production sale`), lot number, and sale date. Sale dates project onto the calendar; auction lots are a deadline, not a browse.

**HerdRoadmap** — Roadmap + **GeneticGoal** (trait, direction, notes), target herd-size milestones by year (1 → 20 over 5 years), and **PlannedMating**: `{dam or dam-criteria, planned sire (semen inventory link), target season, rationale, status}` — one tap converts a planned mating into a real BreedingRecord when it happens.

### 5.3 Feed module (cross-species)

**FeedType** — name, category, unit (`round_bale | square_bale | bag | bucket | scoop | block | lb | ton | oz | cup | can | each`), estWeightPerUnit, currentUnitCost, reorderLeadDays, reorderThreshold. The category says who eats it and whether it is a feed, a supplement or a treat: hay, haylage, grain, pellets, creep, mineral and licks for cattle and horses; layer and starter feed, scratch, grit and oyster shell for poultry; dry, wet and raw food for dogs and cats; live insects, frozen prey and calcium dust for reptiles; treats; and supplements for any animal. A plan only offers the feeds whose category suits its species.

**FeedPurchase** — feedType, qty, unitCost, vendor, date, receipt attachment → inventory in.

**Inventory & projections** — on-hand = purchases − consumption. Daily demand is *derived from active FeedingPlans* (Σ quantity × frequency × the plan's heads on the place, for an "each" amount), correctable by manual consumption entries (a torn bag, an extra bale). **Run-out date = onHand ÷ dailyDemand**, with a "buy more" notification at `runOutDate − reorderLeadDays`.

**Cost per head** — consumption valued at purchase cost, allocated to animals directly (animal plans) or split by headcount (group/zone plans), rolled into per-animal P&L and the feed-spend report. Client calves' allocations flow to their boarding invoices later.

### 5.4 Poultry module

**Flock** — species (`chicken | quail | ...` — quail is a dropdown value, not a new module), coop (Zone), breed mix, headCount maintained by an **adjustment log** (`added | died | predator | culled | sold`, qty, note) so count history is auditable. **The egg round is derived from the flocks, not written as a template**: while any active flock has a bird in it that day, the day sheet carries one "Collect eggs" chore for the property (detail: each laying flock and its coop, with its headcount), due by the end of the day and keyed `eggs:YYYY-MM-DD` like a feeding trip. Sell the last hen and it stops; add pullets and it starts. Ticking it opens Egg Quick-Entry (§4.4) wherever it is ticked.

**EggLog** — date, flock/coop, total count, optional breakdown rows by `{color, size, count}`. Kiosk quick-entry logs the count only — tap the basket up and log it once; the color/size breakdown is entered from the admin app, never at the coop. Eggs logged before any flock exists are saved unassigned and flagged "No flock yet" (Eli, 2026-12-07); a flock is assigned later from the edit form, and the coop zone follows it.

**EggDisposition** (lightweight, optional) — date, qty, `kept | given | sold`, contact, price. Keeps the door open for real sales without pretending it's a business.

Hatching/incubation: not built; the module boundary leaves a clean seam if that changes.

**Coop readers** — five RFID readers in the coop (one at the pop door, one under each of four nest boxes) read the band or disk on a hen and report to **Hive**, not to this app: the readers, their visits (repeat reads of one tag within a minute merge into one visit with a first and last read) and the tag list (which number is which hen) are rows in Hive's Postgres, schema `coop`. `/admin/chickens/coop` reads them live through `GET /api/coop` (session-checked, `records.read`; polled every 20 s while the screen is visible) and saves a tag through `POST /api/coop` (`records.write`), with Hive's `coop_reader` login in `HIVE_COOP_DATABASE_URL` (server-only; it sees one household, can add and edit tags, and cannot delete anything). `HIVE_COOP_PROPERTY_ID`, if set, names the one property the coop belongs to. Unset, the screen says the readers are not connected. Nothing is synced or stored here. A single door reader sees a hen pass, not which way, so where a hen is starts from a nest read (she is inside) and flips at each door pass after it; anything but "on a nest now" (a nest read in the last 3 minutes) is shown as "probably". A nest visit of 15 minutes or more is a **long sit**, shown on the hen's week and as a hint beside Collect eggs ("4 long nest sits today") — never as an egg, because a broody hen sits for hours and lays nothing. A tag is retired (`active: false`, with undo), never deleted. A reader that restarts 3 or more times in an hour, or is silent for a day, is called out at the top of the screen. Logic in `module-poultry` `domain/coop.ts`, the reading in `infra-db` `coop-source.ts`.


### 5.5 Garden module

**Bed** — a child of a garden Zone: shape/position from the layout designer, type (`raised_bed | row`), dimensions, soil notes.

**Crop / Variety** — name, **family (for rotation logic)**, scientific name, daysToMaturity, spacing, source. **SeedInventory** — variety, qty (optional — a packet nobody counted is still in the box), packedForYear, source, germination notes.

**The family is inferred, not asked for.** A built-in table of common garden crops (`GARDEN_CROPS` in the garden module — Solanaceae: tomato, pepper, potato, eggplant; Brassicaceae: cabbage, kale, broccoli; Cucurbitaceae; Fabaceae; Amaryllidaceae, which folds the older Alliaceae; Apiaceae; Asteraceae; Amaranthaceae; Poaceae; and the rest of an ordinary kitchen garden) maps a crop's name, or failing that its scientific name's genus, to its family. It works offline, and it is what the rotation guard reads whenever a crop stores no family of its own. A family that is stored — typed as an override behind the crop form's "Family · Change" disclosure, or supplied by a plant-search pick for something the table does not know — always wins. A family that merely repeats the table's answer is not stored, so it stays derived (§2). Old family names are normalized (Alliaceae → Amaryllidaceae, Leguminosae → Fabaceae …) so one rotation is never read as two. Family is never required; a crop the table cannot place reads "family unknown — rotation not checked".

**Plant search.** The crop form's name box is also a search, and the variety form has a "Find the plant" box that files the variety under the matching crop (adding the crop if the list has none). Picking a match fills the name, scientific name and family, and how the plant grows: typical days to maturity and spacing, cool or warm season, sun, sowing (direct, transplant or either), annual / biennial / perennial, and planting depth. Those come from a built-in table for every crop the family table knows, and from Growstuff (`/api/plants/growing`, open data, session-checked, cached for a day) for the rest — taken only from a Growstuff record whose scientific name is the one picked, so a fuzzy search never fills borage with rosemary's figures. Every growing fact is optional and editable; a crop saved without them falls back to the table, as its family does. A new variety starts from its crop's days and spacing, filling only blanks, and keeps its own off the packet. The built-in table answers instantly and offline; `/api/plants/search` (session-checked, server-side, answers cached for a day) adds GBIF's species API — accepted plant species of the GBIF backbone, re-ranked so a common name that *is* the query beats one that merely contains it. The browser never calls GBIF directly, and when the route or GBIF is unreachable the form says so in one quiet line and still works by hand.

**Planting** — bed (optional until it is in the ground — a tray indoors has none), variety, method (`direct_sow | transplant | indoor_start`), indoor start date, hardened-off date, plantedDate, expectedHarvestDate and harvest window (derived), status (`planned | started | hardening | growing | harvesting | finished | failed`).

**When things go in (decision 50).** Every crop carries frost tolerance (`tender | half_hardy | hardy`), days to sprout, weeks before the last frost to start indoors, weeks from the last frost to plant out, weeks before the first fall frost for an overwintering crop, harvest length and succession interval — from a built-in table, editable per crop. With the farm's frost dates (its own, or its zone's for 3a–11b) these give each crop's schedule: start indoors → harden off → transplant, or sow direct (held open to the last date it would still finish for a succession crop), a fall sowing for cold-hardy crops, and a harvest window. **Companions**: a built-in table of good and bad neighbors, each with its reason, warned of (never blocked) in the planting form, the beds list and the layout. **Space**: how many plants fit in a bed at a spacing, and how full each bed is. **CareLog** — bed/planting, action (`fertilize | water | weed | pest_treatment | amend`), product, notes.

**SeasonPlan → planting notifications.** A per-season plan of **PlannedPlanting** entries: `{variety, method (indoor_start | direct_sow | transplant), target bed, window}` — the window auto-derives from the property's growing zone + the variety's timing, or is set manually. When a planned window opens, a notification fires (*"start tomatoes indoors this week," "direct-sow okra window opens Friday"*), and one tap converts the plan into a real Planting record — the same planned→actual pattern as PlannedMating → BreedingRecord. Notifications fire only for what's *in the plan*, not the whole seed catalog; the general planting calendar remains browseable for everything else.

**Rotation guard** — each bed keeps its crop-family history; planting the same family in a bed within a configurable window (default 3 years) raises a visible warning in the designer.

**HarvestLog** — planting, date, qty (optional — the date is what says how long a variety kept giving), unit. **PreservationLog** — method (`canned | pickled | frozen | dried | freeze_dried | fermented | cellared`), qty (optional, and may be edited down to zero as jars are eaten — the batch stays on record), date, storage location — your pantry inventory. A picking's editor offers "Put some by", which opens a pantry batch already naming it.

**Planting calendar** — derived from the property's growing zone (dynamic; Fort Worth ≈ 8b today, but it's a property setting): per-crop sow/transplant windows and frost dates projected onto the unified calendar.

### 5.6 Equipment module

**Equipment** — name, category (`vehicle | trailer | implement | tool`), make/model/year, VIN/serial, photos, purchase info, status, attachments (manuals, receipts). Seeded: gooseneck cattle trailer, hay bale buggy.

**MaintenanceRule** — per equipment: trigger `every N engine-hours | N miles | N months` (any combination), task, parts. **MeterReading** — hours/miles logs drive due calculations. **MaintenanceLog** — date, task, cost, parts, meter snapshot. **FuelLog** — date, gallons, cost, meter → consumption and cost-of-operation stats.

**EquipmentCandidate** (extends PurchaseCandidate, §5.1) — a specific unit you are evaluating. Adds: category, make, model, **year**, **mileage** and/or **engine hours**, VIN/serial, condition, title status (`clean | rebuilt | lien | bill of sale only`), service history available, warranty remaining, known faults, and tire/track or implement condition where it matters. Where both mileage and hours are known the comparison view shows **price per mile and per hour**, which is the only honest way to compare a low-hour expensive unit against a high-hour cheap one.

**EquipmentRoadmap** — Roadmap items with priority + budgetEstimate. Seeded: truck (**need, ASAP**), tractor (want), ATV (want). Candidates hang off these items, so the truck wishlist entry accumulates the actual trucks you looked at.

### 5.7 Business module (scaffold — full schema + rules now, UI in Phase 5)

**Customer** — user (role `customer`) + contact + QuickBooks customer id (nullable).

**BookingRequest** (`/book`, public) — customer details, calf details (dob, sex, breed, weaned?, visible ID?), requested drop-off, services → **admin approve/decline**. Approval runs the eligibility rules and creates the agreement + client animal records.

**BoardingAgreement** — customer, rates {dailyBoard, feedRate}, packages[] (`halter_breaking | hair_growing | showing_service | ...` with prices), startDate, estPickupDate, liabilityFormId, status, termination record (date, reason) for the behavior clause.

**ProgramEnrollment** — the training/showing program is **decoupled from ownership**: any Animal, `own` or `client`, can be enrolled, so your own show calves run through the identical pipeline as customers'. Fields: animal, **halterColor** (every calf in the program has one — **defaults to black**, rendered as a color swatch on the Pen Board chip, program roster, stall cards, and profile header, so anyone in the barn can match calf to halter at a glance), startDate, targetEndDate, inside + outside zone assignments, feeding requirements (FeedingPlan), packages/goals. **Client enrollments additionally carry**: owner, dropOffDate, estPickupDate, the BoardingAgreement, invoice lines, and owner-responsibility notes (medical/vaccines are the owner's per your rules — tracked as owner-provided records, not your vet workflow). Own-animal enrollments skip billing, liability, and the drop-off eligibility rules. The program roster shows everything enrolled regardless of ownership — which is also your real capacity picture, since your own calves occupy the same pens and hours.

**TrainingLog & Milestones** — dated entries per **enrollment** (so they apply equally to your own calves); milestone flags: `haltered, leads, sets_up, washed_blown, loads` with achieved dates. Milestones are what customers see for their animals; your own calves' progress stays internal.

**ProgramSchedule (added v0.6)** — the show barn's daily rhythm as data. A program-wide **default template** of time-slotted activities — `morning_chores | rinse | blow_dry | exercise | training | evening_chores | feeding | custom` — where any activity can repeat (rinse at 10:00 *and* 4:00; hair-growing season means more slots). Each enrollment can **override the template** (this calf rinses 3×, that one gets extra stick work), and packages can imply schedule additions (the hair-growing package adds rinse/blow slots automatically). The schedule generates **daily checklist instances per calf** that merge into the farm-wide chore system — checkable from the kiosk, with completion logged per calf per slot so you can see at 2 p.m. exactly who's had their second rinse and who hasn't. Missed-slot alerts follow the normal overdue-chore path.

**ShowEntry** — customer-created (their transport, their supplies): show name, date, location, and a `requestUsToShow` flag that triggers your approval + the extra fee on the invoice.

**LiabilityForm** — versioned template (adapted from your existing form), **e-signature** (typed/drawn name, timestamp, IP, form version) with an immutable PDF snapshot attached; visible in both admin and customer views; unsigned form blocks drop-off.

**RuleEngine** — your rules encoded as first-class, testable policy objects, evaluated at booking and continuously against DOB (**client enrollments only** — your own calves bypass eligibility gates):

| Rule | Enforcement |
|---|---|
| Must be weaned at drop-off (no pairs unless cow is here for breeding) | Booking checklist gate |
| Under 6 months old at drop-off | Hard validation from DOB |
| Tagged / visible ID | Booking checklist gate |
| Bulls ringed by 8 months | Auto deadline event + escalating notifications |
| Bulls depart by 10 months | Auto deadline + pickup scheduling prompt |
| Heifers/steers depart by 12 months | Auto deadline + pickup scheduling prompt |
| Behavior termination clause | Manual action with documented incident log |
| Owner pays feed & supplies | Feed allocations flow to invoice lines |
| Owner liability for damages / no responsibility assumed / owner handles medical | Encoded in liability form text + agreement record |

**Invoice** — line items (board days, feed allocation, packages, showing fee, damages); **QuickBooks Online adapter** behind an `InvoicingProvider` port (OAuth + customer/invoice sync when you launch — the port exists from day one so nothing needs restructuring).

### 5.8 Pets module

**Pet** — Animal subtype (species `dog | cat | reptile`; a reptile also carries its `kind`, `gecko` today), reusing HealthRecord (vaccines, meds), FeedingPlan, vet visits (Contact), photos, and free-form notes. Pets appear in the housesitter guide automatically.

**A pet has no zone.** A pen is a fact about grazing, handling and gates; a dog lives in the house and goes where the family goes, so "which pasture is the cat in" is a question with no answer worth storing. Pets are therefore absent from everything that joins an animal to ground — no chip on the property map and none in its tray of animals off the map, no line on the Pen Board, no head against a pen's capacity, no contribution to a zone's effective safety level, and no share of a zone feeding plan. The housesitter guide briefs them in its own pet section instead, which is where §5.10's reader looks for them. Placements naming a pet — an accidental drag on the map wrote them before this rule existed — are ignored wherever occupancy is worked out rather than deleted, because history is append-only (§5.1).

### 5.9 Horses module (placeholder)

Module skeleton with stub routes for herd / pens / feeding / breeding ("coming soon" shells so navigation and permissions are already real), plus an **active HorseRoadmap** and **HorseCandidate** now — the latter extending PurchaseCandidate (§5.1) with breed, age, sex, height, training level and discipline, soundness and vet-check status, temperament notes, and registration. Horses are the purchase furthest out and the one most worth researching slowly, so the shopping surface is live long before the module is — same Roadmap aggregate as cattle, so goals, target acquisitions, and budget planning start today. When horses arrive, the build is filling in a prepared module, not designing one.

### 5.10 Housesitting module

**CareGuide** — a composed document: auto-sections pulled *live* (animals grouped by pen **with each pen's effective safety level leading its section and per-animal safety badges/notes**, merged care instructions and feeding plans; today's/weekly chores; emergency contacts; vet info; equipment quirks) + custom sections you write. Three outputs from the same source: **print-perfect PDF**, **`/sitter` limited login** (read + chore check-off, time-boxed), and **kiosk Housesitter Mode**. Update a feeding plan anywhere and every format is already current.

**Trip** — when the owners are away, and how to reach them before they are back: name, destination, `startDate`/`endDate`, who is away, a number to try, notes, and the journey as `legs` (transport, service number, from, to, departure and arrival). The guide says how the place is run; this answers the question a sitter asks first and the guide never addresses. Stored rather than derived — nothing else in the farm's records knows a trip is happening. `awayWindow` turns the dates into the "back Sunday" a kiosk leads with and `currentTrip` picks the one trip a sitter's screen should be about (whoever is away now, else whoever leaves soonest), so no helper is ever asked to choose from a list.

*Two storage decisions that look inconsistent and are not.* `startDate`/`endDate` are real timestamps because they are compared against today on every render. The times inside `legs` are **wall clocks with an IANA zone beside them** — a departure is a clock face in a place ("nine twenty-one, Central"), read aloud to a sitter and never compared to anything, so converting it to an instant on the way in and back on the way out would need a zone database twice, could be wrong across a DST boundary, and would buy nothing. `legs` is one jsonb field rather than a child table for the reason `includes` is `text[]`: sync patches *fields* (§4.2), and a child table has no field-level patch.

*Travel is planned elsewhere.* `Trip`'s field names are deliberately [Wander](https://github.com/elliotmai/tripplan)'s field names, so a connector can fill this record from its `trip_legs` by renaming snake_case and nothing more — an owner should not retype a flight time into two apps. `source` (`manual | wander`) says which app owns a row and `externalId` is Wander's own trip id, so a pull updates the row it wrote last time instead of adding a second copy.

*How the connector works.* The owner mints a token in Wander (Account → Connected Apps), pastes it once under Travel on `/admin/housesitter`, picks which trip the farm follows, and the farm pulls its dates and legs into a `Trip` row. Four properties make it safe and boring:

- **The credential never reaches a device.** `wander_connections` sits outside `allTables` with `kiosk_pins` and `push_subscriptions`, on the strongest version of their argument: the token reads *every* trip its owner is on in another app, so a copy on a barn screen is the owner's whole travel history readable from an unlocked feed room. It is also write-only from the browser's side — it arrives once and nothing ever sends it back.
- **`integrations.manage` is owner-only**, separate from `settings.manage` for the reason `branding.manage` is: what is stored is a credential to somebody else's account, and revoking it silently takes "back Sunday" off the sitter's board.
- **A pulled trip travels the ordinary way.** It is written through `applyPush`, the same door a kiosk's writes go through, so it lands in the sync audit and reaches every device. Matched on `externalId` rather than name or dates — rename a trip in Wander and it is still the same trip.
- **Nothing is converted at the boundary.** A leg missing its zone, or carrying an offset where a wall clock belongs, is dropped rather than guessed at: a flight shown at the wrong hour is worse on a housesitter board than a flight not shown at all. The screen says how many were left off.

A trip deleted on the farm is not resurrected by the next pull — deleting it is how somebody says "stop showing this" — and disconnecting forgets the token while leaving the trips already pulled, which are the farm's records by then. `whoIsAway` keeps whatever the owner wrote, because Wander's profile names are "Elliot Mai" and a sitter reads "Elliot and Mai".

### 5.11 Supplies module (added v0.3)

Everything the ranch runs on that isn't feed, medicine, or engine-bearing equipment — from shavings to show sticks.

**SupplyItem** — name, kind (`consumable | durable`), category (`bedding | show_and_fitting | tack | pen_hardware | feeding_gear | pasture_seed_chem | poultry | general`), unit, qtyOnHand, reorderThreshold, storageLocation, photo. Seeded from your list: shavings, nesting pads, Revive and other fitting/hair-care products (consumables); panels, gates, feed pans, bunks, halters, neck ties, show halters, show sticks, combs (durables).

**SupplyPurchase** — item, qty, unitCost, vendor (Contact), date, receipt attachment — the same purchase/cost pattern as feed, so every dollar the ranch spends lands in one reporting model.

**SupplyUsage** (consumables) — qty, date, optional target (animal or zone); decrements stock and triggers a **low-stock notification** at the reorder threshold. Usage tagged to a client calf flows straight onto its boarding invoice lines in Phase 5 — this is the mechanism behind your "owners pay for all feed and supplies" rule.

**Durable tracking** — count (24 panels), condition, optional assignment to a zone or animal (which show halter lives with which calf), and a retired/lost/damaged log.

Route: `/admin/supplies`. Builds in Phase 2.

## 6. Cross-cutting services

**Unified calendar** (`/admin/calendar`, kiosk board) — projected events from every module: breeding protocol steps, preg checks due, calving windows, withdrawal-period ends, booster schedules, med expirations, feed run-out, maintenance due, rule deadlines (bull ring / departures), drop-offs & est. pickups, planting windows, chores, manual events. Filter by module; month/week/agenda views.

**Chores** — cross-farm daily checklist generated from templates; kiosk check-off; overdue escalation.

**Notifications** — email now (Resend), web push later behind the same `Notifier` port. Default triggers: vaccine/booster due · withdrawal ending · preg check due · calving window opening · sync-protocol step today · feed run-out approaching · med expiring · maintenance due (hours/miles/date) · bull ring due · bull/heifer/steer departure approaching · new booking request · liability form unsigned near drop-off · drop-off/pickup reminders · planting window opening (per season plan, indoor & outdoor) · chore overdue · low semen inventory · supply low-stock · purchase-candidate sale date approaching · candidate listing expiring · frost warning · tank-freeze warning · calving watch (pressure drop / full moon / cold snap inside a due window). Per-trigger opt-out and lead-time settings. No customer is ever messaged by the app on its own (Eli, 2026-12-07). A pick-up note is drafted for Eli to read and send from the group's drop-off: Copy, or Open in mail when an address is on file. Request replies (Requests, and each open request on the customer page) and invoice-ready notes (Build invoice) use the same drafter (`lib/customer-draft.ts`) and show the same Copy and Open in mail buttons; with no email on file, Copy only. The farm alerts above go to owners and members only.

**Weather, moon phases & calving watch** — a `WeatherProvider` port with two adapters: **Open-Meteo** (free for non-commercial use, no API key, hourly forecasts including surface pressure) as primary and the **National Weather Service API** (free, official US watches/warnings) for alerts. A scheduled function polls forecasts for the property's coordinates and projects onto the calendar and notifications:

- **Frost warnings** for the garden: forecast low below a configurable threshold (default 36 °F) during the growing season.
- **Tank-freeze alerts:** when forecast lows cross a hard-freeze threshold (default 28 °F, or sustained sub-32), you're alerted the evening before, and a *"break ice / verify tank heaters"* chore is auto-injected for each freeze day — **one per active WaterSource**, naming every zone it serves, with heaterless sources called out as the vulnerable ones. Per §5.1 the chore is derived per tank, never per zone: tanks are shared, and one chore per zone would send someone to the same trough more than once. The evening-before alert carries a second, earlier list: **the covers to put on** (added v1.4) — every active tank whose cover exists and is off, raised once for the first freeze in the forecast rather than once per freeze day, because nobody puts the same cover on three nights running. It is the only piece of freeze work that is useless done late.
- **Calving watch:** for every cow inside her calving window (due date ± 14 days, configurable) **who has not yet calved** — the calving closes the breeding out, so a cow with a calf at side leaves the watch that day rather than sitting on it for the rest of the fortnight — the dashboard shows a watch card and notifications fire when the window coincides with a **full moon** (± 1 day — computed locally with an astronomy library, so moon phases render on the calendar indefinitely and offline), a **rapid barometric fall** (default ≥ 4 hPa / ~0.12 inHg within 24 h) or forecast low-pressure trough, or a **cold snap** (calf-chill threshold, default 20 °F). Example alert: *"Front arriving Thursday night + full moon Friday — Dolly is at day 279."*
- Licensing seam: Open-Meteo's free tier is non-commercial; when the boarding business launches, its inexpensive commercial plan or a full switch to NWS closes the gap — both sit behind the same port.

**Reports** — cost per head · per-animal & herd P&L · feed spend and consumption trends · **supply spend by category & whole-farm operating cost** · egg production trends (by coop/color/size) · herd inventory growth vs. roadmap targets · processing yields (dressing %, $/lb realized) · equipment cost of ownership · **capital planning — open wishlist items, their budgets, and the candidates under consideration against them** · business revenue (Phase 5). All exportable to CSV.

## 7. Route map

```
/                               landing (public, later)
/book                           asking about breeding or boarding: points at sign-up and sign-in
/signup                         a customer makes their own account; it sees no cattle until the
                                farm links it to an owner on /admin/requests
/login
/invite/[token]                 set a first password from a single-use invitation; public by
                                necessity, since the account cannot be signed in to yet
/offline                        what the service worker serves for a document this device has
                                never loaded and cannot fetch (§3); precached, so it needs no
                                session and no data

/admin                          Today: today's chores, alerts, calving countdowns, run-outs; its
                                Calendar is a tab beside it. The bar's four rooms are Today,
                                Animals, Farm, Business and never change (§8 v1.8)
/admin/animals                  the Animals room: a card per herd or flock, then every animal
                                on the place in one list; select several to log one thing for
                                all of them (§8 v1.7)
/admin/farm                     Places (the Farm room, §8 v1.8): the plan of the farm with a
                                head count on every pasture and pen, every place as a line,
                                the machines, then pastures and pens, feed and supplies,
                                equipment, the garden and money (decision 84)
/admin/farm/[id]                one place: its jobs, who is there, one log for all of them,
                                what happened there lately (decision 84)
/admin/breeding                 the season's breeding workspace, at a desk: cows to breed, a
                                sire from the tank or the catalog, the pairing's risks (§8 v1.7)
/admin/log                      log anything for one animal or several: what, who, details
                                (§8 v1.7); ?kind=, ?animals= and ?flock= start it part-way
/admin/map                      property map — draw pens/pastures over aerial photo,
                                drag animal chips between zones, tap for instructions; each
                                zone opens a panel for its boundary and temporary fencing
/admin/pastures                 care logs (seed/overseed, fertilize, spray, mow), rest status,
                                seasonal reminders, per-pasture cost history; ?zone= opens
                                that zone's editor (the map's "Edit zone details")
/admin/calendar                 unified calendar
/admin/chores                   templates + today
/admin/reports
/admin/contacts                 CRM: vets, buyers/sellers, vendors, customers + linked history
/admin/customers                customers A to Z by last name: who is here now, invoices to enter
/admin/customers/[id]           one customer: herd as ear tags (here, at home, went home),
                                visits, breeding, health, invoices, history read from past
                                QuickBooks invoices, items to check
/admin/customers/[id]/invoice   build an invoice draft for one customer's pick-up, to copy into
                                QuickBooks by hand (drafts only; nothing is sent)

/admin/cattle                   herd list
/admin/cattle/[id]              one animal (decision 85): news · story · details chips
                                (pedigree · registrations · genetics · money · details ·
                                weights · breeding · photos) · where · what happened ·
                                coming up · history
/admin/cattle/group             breeding group: today's catch list, heats, owners and their cattle, feeding, breeder's link
/admin/cattle/breeding          heat log, sync protocols, semen tank, breedings, preg checks
/admin/cattle/calving
/admin/cattle/health            treatments, withdrawal board, med inventory
/admin/cattle/pens              the herd by pen: who is in each, how many of what, every ration fed there
/admin/cattle/weights           weights, ADG, unadjusted 205-day
/admin/cattle/supplies          semen tank, semen orders, medicine fridge, sync protocols
/admin/cattle/invoices          invoice drafts built from a group's records (not sent to QuickBooks)
/admin/cattle/feed              feeding plans per animal & group
/admin/cattle/sales             acquisitions, sales, processing records
/admin/cattle/roadmap           genetic goals, target size, planned matings
/admin/cattle/candidates        breeding stock & show prospects under consideration
/admin/cattle/ancestors         external animals: ancestors on paper that are not ours
/admin/cattle/catalog            search the crawled association herdbooks; bring an animal across
/admin/cattle/risks             eight checks across the herd: open cows, rebreeds, losses, defects

/admin/feed                     inventory, purchases, run-out projections, cost per head
/admin/supplies                 ranch supply inventory: consumables, show/fitting gear, hardware
/admin/chickens/flock           Chickens: every flock and bird kept by name, on the species-page
                                shape (decision 44); add a flock
/admin/chickens/headcount       the flocks' headcount log and the losses line
/admin/chickens/flock/[id]      one flock, by name, on the one-animal shape (decision 85):
                                count and today's eggs, where, what happened, eggs this
                                week, coop chores, one history, photos, details
/admin/chickens/eggs            logs + trends
/admin/chickens/coop            the coop's RFID readers, live from Hive: who is on a nest, who is
                                probably in or out, a week of each hen's visits, tags, reader health
/admin/garden                    Today in the garden: what to water, plant and pick now
/admin/garden/layout            visual designer (beds/rows, rotation warnings); a bed's row opens
                                its record under plantings ?tab=beds&bed=
/admin/garden/plantings         + beds, care logs, season plan; ?tab=beds|care|plan opens a tab,
                                ?bed=<id> opens that bed's editor, ?plantIn=<id> a new
                                planting on that bed
/admin/garden/bed/[id]          one garden bed, on the one-animal shape (decision 85): what is
                                growing and what is ready, where it is, watered · planted ·
                                picked · weeded · fed, what is ripening, one history
/admin/garden/seeds             seed box · crops & varieties, with plant search (§5.5) — names
                                come from the built-in table and GET api/plants/search?q=
                                (built-in + GBIF, cached, session-checked); how a pick
                                grows from the table or GET api/plants/growing (Growstuff)
/admin/garden/harvest           + preservation; ?tab=harvest opens the log
/admin/equipment                fleet · /admin/equipment/[id] · /admin/equipment/roadmap
/admin/equipment/candidates     purchase candidates: compare units, true cost, links, decision log
/admin/pets/dogs                Dogs, on the species-page shape (decision 44); add a dog
/admin/pets/dogs/care           Dog care: the dogs' vet visits, medicine and rations (decision 46)
/admin/pets/cats                Cats, on the species-page shape (decision 44); add a cat
/admin/pets/cats/care           Cat care: the cats' vet visits, medicine and rations (decision 46)
/admin/pets/reptiles            Reptiles, on the species-page shape; add a gecko (decision 48)
/admin/pets/reptiles/care       Reptile care: vet visits, medicine and feeding (decision 48)
/admin/pets/[id]                one pet, on the one-animal shape (decision 85): what a
                                sitter needs (handling, food, medicine) first, then what
                                happened (the care due next leads), coming up, one history,
                                photos; slug per lib/animal-slug
/admin/horses                   Horses, on the species-page shape (decision 44); add a horse
/admin/horses/roadmap           horse goals and purchases planned (active)
/admin/horses/[id]              one horse, on the one-animal shape (decision 85): Farrier
                                leads, coming up, one history, photos; its slug steps
                                around the section's own views
/admin/horses/pens              shell — which horse is in which trap
/admin/horses/feeding           shell — rations, and what a horse costs to keep
/admin/horses/breeding          shell — covers, foaling dates, what a cross was for
/admin/horses/candidates        horses under consideration (active)
/admin/business                 the Business room: ZNT in one place (the group, requests, the
                                tank, people, the whiteboard, Dad's link, how to pair the office
                                tablet), and GLXY's show string as its own block (§8 v1.8)
/admin/glxy                     GLXY's show string: a card a calf (halter, owner, packages, day,
                                today's barn day, milestones, the running bill); put a calf on
/admin/glxy/[id]                one calf on the program: today's barn day, the bill, milestones,
                                notes (each marked for the owner or not), shows and results,
                                photos; edit what was agreed; she went home
/admin/requests                 customers' asks (the people are in /admin/contacts): who to
                                get in touch with (logged by call, text, email or in
                                person), then who is ready for a group: service, cows, sires,
                                semen and calves at side; turn away; merge a duplicate owner;
                                add a customer and their cows by hand when they have no account
/admin/housesitter              guide builder + PDF + access management
/admin/settings                 branding (farm & business names), users/roles, property & zones,
                                feed types, breeds/gestation, notification prefs, kiosk devices, integrations
/admin/settings/farm            farm & business names, property and zones, feed types, breeds
/admin/settings/people          users and roles, invitations
/admin/settings/devices         kiosk devices
/admin/settings/apps            connected apps (tokens)
/admin/settings/notifications   who is told what
/admin/settings/watch           what Today watches for
/admin/settings/display         Simple or Full view, and how the app looks, on this device
/admin/settings/trash           deleted records, restore, owner-only purge (§4.5 clause 4)

/account                        customer portal home: their breeding group's CIDR and Lutalyse
                                dates, their cattle here, where their requests stand
/account/animals                every animal of theirs: not at the farm yet, here now, gone home
/account/animals/new            add a cow: color (required), tag, other identification, breed,
                                born month or age, calf at side
/account/animals/[id]/edit      change a cow that has not arrived yet
/account/animals/[id]           one animal: breeding, groups, CIDRs, Lutalyse, breedings, preg
                                checks and calvings (never heats)
/account/requests               what they asked for and the farm's answer; withdraw while open
/account/requests/new           ask for breeding, boarding or something else
/account/profile                their name and phone, sign-in email, change password, sign out
/account/invoices               invoice drafts and issued invoices (line items, totals), and stored
                                straws the farm keeps for them; no due queue (Phase 5)
/account/forms                  forms to sign (typed name, acknowledged statements); signed forms
                                are immutable and shown on the customer's admin page (Phase 5)
/account/forms/[form]           read and sign one form
/account/shows                  their show calves with GLXY: notes marked for them, milestones,
                                days worked, shows and results, photos, the bill so far
/sitter                         housesitter view
/breeder                        breeder's view, and the Simple view: what needs him (tank, withdrawals),
                                mark bred, needs bred, log a heat, feed; feed on hand with a count;
                                the house list while somebody is away; tank, groups and office at the foot
/breeder/link                   opens the breeder's link and signs him in
/breeder/groups                 he sets groups up: start one, add an owner with head, what the
                                farm does for them and a note; a row changes who is down
/breeder/office                 the office tablet: the breeder's view beside the whiteboard,
                                the tank, and who is coming and going this fortnight
/kiosk                          pen board · feed room (/kiosk/feed-room: scoop totals, pen by pen, ticked as fed, then what is on hand) ·
                                calendar · chores · egg entry · housesitter mode ·
                                barn day (/kiosk/program-day: step × calf, ticked as done) ·
                                ZNT office (/kiosk/office: the group, whiteboard and tank)
```

## 8. UI/UX notes

### Design language (locked v0.9) — "Flying Double M"

Supersedes v0.8's "Midnight Nebula / Bluebonnet Linen", which was retired because it read as a hobby project rather than a working business. The cause was a misreading of the name: the mark is a **brand iron** — a registered livestock brand, as "Flying Double M" says outright — and the world it comes from is paperwork, not outer space. v0.8 had drawn a starfield, two nebula washes and a ninety-second drift animation behind screens somebody reads a weight off.

**Daylight is the look; night is a working mode.** `flying-day` is what the farm looks like: registration certificates, sale catalogs and herd ledgers are daylight objects, and so are the jobs — printing a pedigree, showing a buyer a screen, reading a kiosk in a sunlit barn.

Night is not a second look, it is a mode for people doing chores in the dark, so the surfaces divide by what happens on them rather than by preference:

| Surface | Theme | Why |
| --- | --- | --- |
| `/admin`, `/kiosk`, `/sitter`, `/breeder` | `flying-auto` | Work happens here at every hour. A barn screen at four in the morning during calving is the one place a white page is not neutral but a torch in the face. Follows the device — nobody sets a preference for a farm app, they set one for their phone and then open whatever they open. |
| `/account`, `/book`, public pages | `flying-day` | The farm presented rather than worked. These get printed and shown to buyers, and whoever arrives at the front door should get the one impression rather than whichever of two their laptop was set to. |

`flying-auto` shares the `flying-day` block and swaps to the `flying-night` values under `prefers-color-scheme: dark`. A media query rather than `light-dark()`: on a browser that does not know that function the whole declaration is invalid, which leaves the token unset and paints the surface transparent rather than falling back — and a barn kiosk is exactly the machine still running an old browser. The night values are therefore written twice, and `theme-tokens.test.ts` compares the two copies so they cannot drift.

The three following surfaces set their own `themeColor`; chrome that stayed light above a dark page is a bar of the wrong color across the top of every screen.

| Role | `flying-day` | `flying-night` |
|---|---|---|
| Canvas | `#F5F6F8` | `#0F1419` |
| Panel / card | `#FFFFFF` | `#171D24` |
| Raised | `#EDEFF3` | `#1F2831` |
| Text | `#14171B` | `#E8EBEF` |
| Muted | `#525860` | `#9BA5B0` |
| Border — bounds a control | `#7F8B96` | `#63727B` |
| Rule — separates content | `#DDE1E6` | `#2A333D` |
| Action & identity — ink navy | `#1B3A5C` | `#8FB3D9` |
| Calm — sage | `#4E6654` | `#A3BCA9` |
| Danger | `#A8321F` | `#E8897C` |

**One accent, four status colors.** Ink navy is both the brand mark and every primary action, link and interactive control; a separate identity hue would be a second accent competing with the first. The status colors are not accents. Each marks a state a record is in, and each is a tint with an ink on it, asserted at AA on both grounds in `contrast.test.ts`: **heat** (`--gf-heat`, red-orange, for a cow in heat and an overdue step), **withheld** (`--gf-warn`, amber, for milk or meat out), **done** (`--gf-ok`, sage, for a finished step) and **info** (`--gf-info`, blue, for a due or plain note). Each has a `-tint` token for its ground. Danger is not a fifth status color: it is the safety scale's level 5, so "do not enter" reads the same on a pen board and on a chip. Every status chip carries its word and an icon as well as its color, because color is never the only signal. Sage remains gray-leaning, under half the safety scale's saturation, so it is never mistaken for "safe to handle". Brass `#C9A24B` remains the reserved champion accent and remains unused; it cannot carry text at 2.0:1 on white.

**Three card weights.** A group of content states how much it asks of the reader. `action` is filled with the accent and holds the one thing to do, with its button in it. `record` is a plain light row on the panel, which is most of what a screen shows. `reference` has no box at all, only a rule above content to be read. `Card` takes a `weight`; without one it keeps the look it has always had, so no screen changes until it asks for a weight.

**Animals have faces.** A list of animals shows a face before it shows a word: the photo when there is one (lazy-loaded, its square reserved so nothing jumps), else her coat color as a tile with her ear tag in its tag color, else the first letter of her name. Our cattle lead with their name and show a tag only when they have one. A customer's cattle show the owner and the tag, especially a ZNT animal's. No species icon appears where every animal shown is the same kind; a mixed list, and the nav, use one.

**Every page has a way up.** The four rooms and the front door of each surface have none. Every other page names the page above it with a chevron: in the phone's top bar, and in the page header on a laptop. It is always the same page for the same address, however the page was reached, and a record climbs to the list that owns it. A page that does not resolve to a page of its own fails `route-parents.test.ts`.

**Motion is three things.** A press that gives under the thumb, a row that leaves when it is done, and a tick that settles. Each uses transform and opacity only, runs under 300ms on an ease-out curve, and does not exist at all under `prefers-reduced-motion: reduce`. There is no `transition: all` and no animation library.

**Two edges, not one.** `border` bounds a control and is a measured 3:1 against canvas, panel and raised, because §1.4.11 treats a control's boundary as information. `rule` only separates one group of content from the next and is deliberately far quieter. v0.8 had a single edge held to the control standard, which is why its cards read as outlines: its panel was 1.13:1 against its canvas while that border was 4.36:1 against the panel.

**The safety scale is unchanged** — saturated green→red, always numbered. Three of its five fills do not clear 3:1 against a light ground (2.32, 1.82 and 2.85 for levels 2, 3 and 4); darkening them would flatten the progression the scale exists for, so the ring `SafetyBadge` already draws carries §1.4.11 instead, in the border token that is measured for it.

**Type is a property of the density**, not of the app — the three surfaces are not one layout at three sizes:

| Density | Treatment | Display face | Targets |
|---|---|---|---|
| Desktop | Herd book — ledger tables, hairline rules | **Source Serif 4** over IBM Plex Sans | 36 px |
| Mobile | One grotesque, soft cards, bottom bar | **IBM Plex Sans** | 44 px |
| Kiosk | Signage — condensed caps, hard rules | **Barlow Condensed** over IBM Plex Sans | 64 px |

IBM Plex Mono carries tag numbers, registration numbers and serials on all three. Tabular figures wherever numbers carry meaning. All four faces are SIL Open Font License and are committed under `apps/web/app/fonts/` and loaded with `next/font/local` — a build that must reach Google for a typeface is the same bargain this project refuses for its database.

Signature elements: the **Flying Double M Connected** mark, and pedigrees drawn as a **certificate bracket** rather than v0.8's constellation — on paper it has been that bracket for a century, and the bracket is what a buyer can read. Every slot is drawn including the empty ones, quietly, because "dam unknown" is a fact about the animal; a repeat is marked with the word, never a hue, since `identity` and `action` are the same navy here.

- **Design system first** (`packages/ui`): tokens above, then components. Clean, professional, generous whitespace; no template feel. Distinct density modes: desktop (data-dense tables + side panels), mobile (card stacks, bottom nav, one-thumb logging), kiosk (oversized type + targets).
- **The Pen Board is the heart of the app** — the property map with live animal positions, merged instructions, halter-color swatches, and **safety-level color coding** (pen borders show effective level; chips show each animal's) is what you'll glance at ten times a day and what barn screens show by default.
- **SpatialEditor** (one component, two skins): property mode (satellite/aerial background, free polygons, animal chips) and garden mode (grid snap, bed shapes, planting chips, rotation warnings).
- **Property imagery — hybrid Google + owned (resolves v0.1 Q4):** pens are stored as real lat/lng polygons, so they render over any base layer. **Online**, the editor loads the **Google Maps JavaScript API satellite layer** and you trace/adjust pens directly over live imagery; Dynamic Maps includes 10,000 free map loads per month (a Google Cloud billing account must be on file), and this household's usage won't approach 5% of that. **Offline and on barn kiosks**, Google's terms don't permit storing its tiles, so the identical polygons render over an **owned, cached background**: a georeferenced **USDA NAIP** aerial image of the property — public-domain imagery covering the continental US at roughly 0.3–0.6 m resolution, refreshed on a 2–3-year cycle, downloadable free (USGS EarthExplorer / USDA Geospatial Data Gateway) — stored once in R2 and cached by the service worker. One data model, two interchangeable backgrounds, no terms-of-service risk, and the Pen Board works with zero bars in the barn.
- **Logging must be fast**: every frequent action (egg count, weight, treatment, chore) reachable in ≤2 taps from its context, with smart defaults (today's date, last-used product).

## 9. Hosting & cost options (decided: Option B — see below)

Prices verified August 2026; treat as estimates and re-verify before committing.

| | Option A — Free start | Option B — Usage-based (recommended) | Option C — Bundled |
|---|---|---|---|
| Frontend | Netlify free | Netlify free | Netlify free |
| Postgres | Supabase Free *used as plain Postgres* (500 MB DB — years of farm records; daily use avoids the 7-day pause) | **Neon Launch** — pure usage-based, no monthly minimum, ~$0.106/CU-hr + $0.35/GB-mo, scale-to-zero | Supabase Pro $25/mo (8 GB DB, bundled storage, always-on compute) |
| Photos/docs | Cloudflare R2 free (10 GB) | R2 free → pennies | Supabase storage (100 GB incl.) |
| Email | Resend free | Resend free | Resend free |
| **Est. total** | **$0/mo** | **~$1–8/mo** at your traffic | **~$25/mo** |
| Trade-off | Hard free-tier cutoffs; upgrade path is simply switching connection string | Bill scales with actual use; cold starts hidden by local-first reads | Simplest mentally; pays for capacity you won't use for years |

**Decision (v0.9): Option B across the board.** Netlify (frontend) + **Neon Launch** (usage-based Postgres, no monthly minimum, card on file required) + **Cloudflare R2** (photos/documents) + **Resend** (email). Expected bill at your scale: roughly $1–8/month, dominated by Neon compute; scale-to-zero cold starts are invisible because the local-first client never waits on the database for reads. The Google Maps satellite layer (§8) sits on its own Google Cloud billing account within its 10k-free-loads tier. Because everything speaks plain Postgres and S3-compatible storage, the eventual self-host migration (§10) remains a connection-string change.

## 10. Self-hosting migration path (later)

1. Postgres in Docker on a small home server/NUC; nightly `pg_dump` to R2 or a second disk from day one of self-hosting.
2. `pg_dump` from cloud → `pg_restore` at home. Change `DATABASE_URL`. Done — Drizzle migrations are plain SQL, Auth.js users live in the same DB.
3. Expose to the Netlify frontend via **Tailscale Funnel** or a Cloudflare Tunnel (no port-forwarding, no static IP needed).
4. Optional later: move the API itself home (application packages run unchanged in a Node container beside the DB); optional MinIO to bring photos home too. Kiosks on the barn LAN then work even when the internet is out entirely.

## 11. Build roadmap

**Phase 0 — Foundation (build first).** Monorepo + module skeletons, design system, Auth.js + roles, PWA shell, **sync engine** (the hard part — built and tested before features pile onto it), Property + Zones + SpatialEditor property mode, base Animal + photos, kiosk pairing.

**Phase 1 — Cattle core.** *Your cow is bred — this phase races her due date.* Cattle profiles + registrations, pedigree (incl. external ancestors), breeding records + due-date projection + calving-window alerts, calving flow (creates the calf), health + withdrawal tracking + med inventory, weights, feed module (types, purchases, plans, run-out, cost/head), pen board with live assignments, herd roadmap + planned matings, **purchase candidates** (the shared aggregate plus the cattle extension), semen inventory, sync protocols, **calving watch** (weather + moon monitoring for cows in a due window — pulled forward from Phase 3 because it applies to this pregnancy).

**Phase 2 — The rest of the daily farm.** Chickens (flocks, egg logs, kiosk egg entry), equipment (fleet, maintenance rules, fuel, roadmap — get the truck on the wishlist — and **equipment purchase candidates**, so the trucks you are actually looking at line up against each other), **horse candidates**, **supplies inventory**, **contacts CRM**, pets, chores, unified calendar, email notifications, **tank-freeze alerts** (rides on the Phase 1 weather service, lands before winter), **pasture care logs** (in time for fall overseeding), sales/processing records.

**Phase 3 — Garden.** Layout designer, seeds, plantings + care logs, rotation guard, harvest + preservation, zone-aware planting calendar, **season plan + planting notifications**, frost-warning notifications.

**Phase 4 — Sharing the farm.** Housesitter guide (PDF + `/sitter` login + kiosk mode), reports suite, settings polish, push notifications.

**Phase 5 — Business launch (~1 yr+).** Booking flow + approval, customer portal, e-signature liability forms, training milestones UI, show entries, invoicing + QuickBooks OAuth. (Schema, rules, and routes already exist from Phase 0/1 scaffolding.)

### 11.1 Quality gates (CI)

Every push and pull request runs the full gate, and **every check blocks the merge**. Nothing here is advisory. The gate exists because this is a two-person project with a real cow on a real due date — the pipeline is the code reviewer that is always available.

| Gate | What it enforces |
|---|---|
| Lint | Style and correctness rules across every package |
| Typecheck | `tsc --noEmit` on the whole workspace, no `any` escape hatches in domain code |
| **Architecture boundaries** | The §4.1 dependency rules, checked mechanically — `modules/*/domain` imports only `core`; modules never import each other; domain never reaches for infrastructure, React, or Next; only `apps/web` composes |
| **Route-map conformance** | Every route in §7 exists in the app, and every route in the app appears in §7 — the spec and the router cannot drift apart silently |
| **Data-operations conformance** | The §4.5 contract: every registered entity declares a Zod schema, a full CRUD surface, and a delete behavior for each relationship; every delete path routes through the confirmation wrapper. An entity that skips a clause fails the build unless it is on the enumerated exception list |
| Unit tests + coverage | Domain and application logic under Vitest, with coverage thresholds that fail the build when they drop |
| Build | The production Next.js build compiles |
| E2E | Playwright smoke pass over the primary surfaces |

The point of expressing §4.1 and §4.5 as *executable* checks rather than prose is that architectural rules which are merely written down decay under deadline pressure. These do not decay; they fail the build.

## 12. Decision log

**v0.2 — v0.1 open questions resolved:**

1. **Registry data → manual entry.** All three associations run on Digital Beef, which exposes nothing programmatically. Registrations are entered by hand; a low-priority backlog item covers CSV import if Digital Beef's exports ever become worth parsing.
2. **Gestation → flat 283-day default** for all breeds, editable in settings. No Chi-influence adjustment needed.
3. **QuickBooks Online** confirmed for the Phase 5 invoicing adapter.
4. **Mapping → hybrid Google Maps + owned NAIP imagery** (full design in §8): live Google satellite for online pen editing, public-domain USDA aerial imagery cached for offline/kiosk rendering.
5. **Weather → yes**, including the full-moon and low-pressure calving watch (full design in §6), with calving watch pulled forward into Phase 1.

**v0.3 additions:**

6. **Tank-freeze alerts** with auto-injected ice-breaking chores, driven by per-zone water/heater flags (§6).
7. **Whole-ranch supplies module** (§5.11) — consumables and durable gear with purchases, usage, low-stock alerts, and client-calf usage flowing to future boarding invoices.
8. **Season plan → planting notifications** (§5.5) — indoor-start and outdoor windows alert only for planned varieties.
9. **Contacts expanded to a full CRM** (§5.1) with tags and linked buy/sell/vet/vendor/booking history at `/admin/contacts`.
10. **Farm & business names as global BrandingConfig** (§5.1) — undecided names set once in settings later, propagated everywhere; signed liability PDFs keep their as-signed name.

**v0.4 additions:**

11. **Program decoupled from ownership** (§5.7) — ProgramEnrollment replaces ClientAnimal, so personal herd calves run through the same training pipeline, roster, and milestones as customer calves; billing, liability, and eligibility rules attach only to client enrollments.
12. **Halter color per enrolled calf** (§5.7) — a required field on every enrollment, own or client, shown as a color swatch on Pen Board chips, the roster, stall cards, and profiles.

**v0.5 additions:**

13. **Safety/difficulty levels** (§5.1) — five-level, color-coded scale on every animal (with safety notes explaining why) and a baseline level on every pen/coop; a zone's effective level derives from max(baseline, most dangerous occupant), so moving an animal recolors the map instantly. Surfaced on the Pen Board, kiosks, rosters, and prominently in the housesitter guide and `/sitter` view so helpers know exactly what they may and may not interact with. Dams auto-suggest an elevated level from calving until cleared.

**v0.6 additions:**

14. **ProgramSchedule** (§5.7) — the show program's daily routine as a time-slotted template (morning chores, repeatable rinses, blow-outs, exercise, training, evening chores) with per-calf overrides and package-driven additions; generates per-calf daily checklists in the chore system, checkable from a new **Program Day Sheet** kiosk board (§4.4).
15. **Halter color defaults to black** (§5.7).

**v0.7 additions:**

16. **Pasture care** (§5.1) — per-zone logs for seeding/overseeding, fertilizing, spraying, mowing, dragging, and soil tests with rates and costs; seed/chem inventory in supplies; a resting status that dims the pasture on the map and challenges animal moves into it; seasonal recurring reminders (fall rye, spring fertilizer). Lands in Phase 2 ahead of fall overseeding.

**v0.8 additions:**

17. **Design language locked** (§8) — "Midnight Nebula" dark theme for `/admin` and `/kiosk`, "Bluebonnet Linen" light theme for `/account`, `/book`, `/sitter`, and public pages; shared bluebonnet-blue / nebula-purple / sage-green hue anchors at mode-tuned stops; mirrored neutrals (starlight ↔ linen, ink ↔ midnight); safety scale untouched; gold reserved as an optional champion accent; Zilla Slab + Inter with tabular figures; Double M brand logomark and constellation pedigrees as signature elements.

**v0.9 additions:**

18. **Hosting decided: Option B for everything** (§9) — Netlify + Neon Launch (usage-based Postgres) + Cloudflare R2 + Resend, est. $1–8/mo, with Google Maps on its own free-tier Google Cloud account; self-host path unchanged.

**v1.0 additions:**

19. **Data operations contract made non-negotiable** (§4.5) — full CRUD on every entity against a small, closed list of exceptions (derived read models, immutable legal/audit records, system-owned rows); one shared Zod schema per entity validating client forms, sync payloads, and API handlers alike; a three-tier confirmation requirement on every destructive action, naming the record and its dependents; soft delete with a restorable Trash and an owner-only purge; and a declared delete behavior on every relationship. Applies retroactively to every entity in §5 and forward to every entity added later.
20. **Quality gates are blocking** (§11.1) — lint, typecheck, architecture-boundary checks, route-map conformance against §7, data-operations conformance against §4.5, unit tests with coverage thresholds, production build, and Playwright e2e all run on every push and pull request, and all of them block. The §4.1 and §4.5 rules are expressed as executable checks rather than prose specifically so they cannot decay.

**v1.1 additions:**

21. **Purchase candidates** (§5.1, §5.2, §5.6, §5.9) — a generic aggregate for tracking the specific things under consideration before a large purchase, separate from the Roadmap wishlist item that says one is wanted. Shared fields (status pipeline, asking price, listing URL, seller from the CRM, distance, dates, photos, attachments, pros and cons) plus itemized `additionalCosts[]` so the comparison sorts on **total acquisition cost**, not sticker price. Extended per domain: equipment adds year, mileage, hours, VIN, title status and derived price-per-mile/hour; cattle adds breed composition, registration, EPDs, pedigree reference and sale/lot dates; horses add training level and soundness. Marking a candidate `purchased` converts it into the real Equipment or Animal record, the same planned→actual pattern used by PlannedMating and PlannedPlanting. Routes at `/admin/equipment/candidates`, `/admin/cattle/candidates`, `/admin/horses/candidates`.
22. **Logomark chosen: Flying Double M Connected** (§8) — two M's sharing a leg, with a crest on each outer shoulder, read outside in and top to bottom the way a registered brand is. Drawn in livestock-brand grammar, one color and one stroke width in both variants, identity carrying the whole mark. Narrowed from thirteen candidates against the Texas & Southwestern Cattle Raisers Association's published grammar; the shared leg and the outward turn of the crests are both load-bearing, and the crests are the first thing to close below about 24px. Supersedes the Rocking Double Star, which held this slot while the brand was undecided. Admin and customer variants live in `packages/ui/src/brand/`. The wordmark still waits on the farm and business names.

**v1.2 additions:**

23. **The sync audit is a field-level change log, not a conflict-only log** (§4.2). Given only timestamps there is no way to distinguish a sequential edit from a concurrent one — that would need vector clocks or a server-assigned version per field, neither of which this design carries. Rather than invent a concurrency signal the data does not have, every superseded value is written down. A genuine conflict is therefore always recoverable, which is what the clause asks for, and any field's history can be reconstructed as a side benefit. The cost is a larger log than a conflict-only one would be; at two writers and a handful of kiosks that is not a meaningful cost. Revisit only if the log's volume ever becomes a problem, at which point vector clocks are the upgrade path.

**v1.3 additions:**

24. **Water is its own record** (§5.1, §6) — `WaterSource` with `hasHeater` and `active`, referenced many-to-many by `Zone.waterSourceIds`, replacing the `hasWaterTank` / `hasTankHeater` booleans. Forced by the real layout: four tanks serve eight zones, one serving three, so the per-zone freeze chore would have fired eight times for four tanks. Freeze chores derive per tank and name the zones served; a stowed seasonal tank raises nothing.
25. **`working_facility` zone type** (§5.1) — for the tub, chute, and alley. They hold cattle under handling but nothing lives there, and typing them as pens would put them on the Pen Board as occupied.

**v1.4 additions:**

26. **Per-field write times are stored server-side** (§4.2) — `sync_field_meta`, a row per (entity, record, field) holding when the field was written and by which device. Field-level LWW is unimplementable without it: the row's `updatedAt` is the time of the last change to *any* field, so a note written offline on Monday and pushed on Wednesday would lose to an unrelated rename on Tuesday and vanish without trace. A row per field rather than a JSON blob per record, so two pushes touching different fields cannot lose each other through a read-modify-write. A field with no recorded write and no value is treated as never written, so an uncontested first write always wins; a field holding a value but no write record — seeded or imported data — falls back to the record's `createdAt`.
27. **`updatedAt` is server arrival time, not device edit time** (§4.2) — it is the pull cursor, and a record stamped with a past timestamp would land behind cursors other devices already hold and never be delivered. The device's own edit time is preserved in `sync_field_meta`, which is where the merge reads it from, so nothing is lost by the distinction.
28. **Patch, merge, cursors, and the transport shapes live in the kernel** (§4.1, §4.2) — not in the sync adapter. The server runs the same merge the device runs, and §4.1 forbids one adapter importing another; two implementations of who-wins would agree until the afternoon somebody changed one of them.
29. **Every import must be declared, third-party as well as workspace** (§11.1) — `tests/architecture/boundaries.test.ts` fails the build on any package importing something its `package.json` does not list. Written while trying to make a checkout work on an exFAT volume, where `node-linker=hoisted` flattens `node_modules` and lets an undeclared import resolve anyway. That attempt was abandoned — pnpm symlinks workspace packages regardless of the linker, so exFAT cannot host this repo at all — but the check earned its place independently: it is the difference between a dependency graph that is declared and one that merely happens to work.

**v1.5 additions:**

30. **Design language replaced: "Flying Double M" supersedes "Midnight Nebula / Bluebonnet Linen"** (§8, v0.9). v0.8 read as a hobby project, and the cause was a misreading of the name: the mark is a brand iron, so the world it belongs to is paperwork rather than outer space. The starfield, the nebula washes and the ninety-second drift animation are gone; every surface renders light, on a neutral ground with one accent that is both the brand and every primary action. `flying-night` is defined for the barn after dark; entry 34 wires it. The palette layer cost almost nothing to swap — 786 uses of semantic token classes across 68 screens and zero hardcoded colors — which is what made a change this size a two-file edit rather than a rewrite.
31. **The typefaces are loaded, and loaded locally** (§8). Zilla Slab and Inter had been named in `globals.css` since the first day and never fetched — no `next/font`, no `@font-face`, no link — so every heading in the app rendered in Georgia and the design language had never once reached a browser. They are now four faces committed under `apps/web/app/fonts/` and loaded with `next/font/local`. `next/font/google` would be identical at runtime but makes `pnpm build` require a network, and taking a third party as a build dependency for a typeface is the same bargain this project already refuses for its database.
32. **Type is a property of the density** (§8) — a text serif for the herd book on a laptop, one grotesque for a phone at arm's length, condensed caps for signage read from the alley, all on one palette. The three surfaces are not one layout at three sizes, and the token layer already had the mechanism: the families are set in the `[data-density]` blocks beside the targets and the gaps, so no component knows which surface it is on.
33. **`border` and `rule` are separate tokens** (§8) — a control's boundary is information under WCAG 2.1 §1.4.11 and is held to 3:1; a separator between two groups of content is not, and holding it to the same bar is what made v0.8 read as a grid of outlines. Its panel was 1.13:1 against its canvas while its border was 4.36:1 against that panel, so every card's outline was four times more visible than the card itself.
34. **Pedigrees are a certificate bracket, not a constellation** (§8 v0.9). The star chart was drawn for Midnight Nebula and its own docstring said so. Rendered on the new ground three things failed at once: the halo became the "smudge on cream" it predicted for a light theme; its stated reason for existing — drawing unknown ancestors as unnamed stars, so a gap "looks like something rather than like nothing" — was never implemented, since `place` returned early on `undefined` and left the slot blank; and a repeated ancestor was marked by switching to the identity color, which in this palette is the same navy as the action color, so line breeding became undetectable. The bracket draws every slot including the empty ones, quietly, and marks a repeat with the word.
35. **A type scale in `em`, so hierarchy follows the surface** (§8 v0.9). Headings were Tailwind's fixed rem steps chosen per screen, which do not move with density: the kiosk ran 20px body text under the same 24px heading a laptop got at 15px, so the hierarchy grew *weaker* as the screen got further away. Sizes are now `em` on `h1`–`h4`, measured against the density root, with a minor third between the steps — and in `@layer base`, so a screen that genuinely needs its own size still wins with a utility.
36. **The explanation is folded, not deleted** (§8 v0.9). `subtitle` and `description` are both documented as one line and were both being handed paragraphs — 199 of them, median 116 characters — so Supplies opened with three lines about how a running total is computed before a single supply appeared. None of it is padding, and a farm app that hides why a number moved is worse than a wordy one; but it is read once and competes with the records every day after. The first sentence stays, the rest goes behind a disclosure, and the whole text prints.
37. **Night follows the device on the working surfaces only** (§8 v0.9). `flying-night` had tokens, a contrast suite and an entry in this document, and nothing anywhere selected it. `flying-auto` selects it, on `/admin`, `/kiosk` and `/sitter`; `/account` and the public pages stay in daylight because they are the farm presented rather than worked, and get printed. A media query rather than `light-dark()`, because an unknown function leaves the token unset and paints the surface transparent rather than falling back — and a barn kiosk is the machine still running an old browser.

**v1.6 additions:**

38. **A pet has no zone** (§5.8). Reported from the field: a dog was dragged into a pen on the property map. The map offered the move because it drew him — a pet has no pen, so his chip sat in the tray of animals not on the map, in among the stock and one gesture from the North Trap. A pen is a fact about grazing, handling and gates, and a dog goes where the family goes, so the placement had nothing true to record. Pets are now absent from every join between an animal and ground: no chip on the map or in its tray, no line on the Pen Board, no head against a pen's capacity, no contribution to a zone's effective safety level, no share of a zone feeding plan. The guide keeps briefing them in the pets' own section, which is where §5.10's reader looks. The filter is on **placements, not animals**, and it is read-side: rows an earlier mis-drag wrote stop counting rather than being deleted, so §5.1's append-only history stays intact and no migration is needed.

**v1.7 additions:**

39. **The admin is light unless a device chooses otherwise** (§8, amends 37). The owners prefer daylight on the admin, on the phone as well as the laptop, so `/admin` now renders `flying-day` and Settings offers Light, Dark or Match device. The choice is kept on the device and never syncs: two people share the farm, and the phone in the barn and the laptop in the house can sensibly differ. A boot script applies a stored choice before first paint, so a device set to dark does not flash white. `/kiosk` and `/sitter` still follow the device under 37.
40. **Weather work is decided by the forecast, and done from the chore list** (§5.1, §6). A tank cover that is off is not by itself a job: Today used to list the covers every day, and people learned to scroll past them. Covers now appear only the day before a freeze the forecast shows, ice checks only on a freezing day, and garden cover only on a frost night with plantings in the ground — as chores, on Today, the kiosk, the Chores screen and the housesitter's list alike, so they are ticked where the rest of the round is. Forecast days are matched by calendar date, not instant, because a bare forecast date reads as the previous evening west of Greenwich.
41. **Every page reached by a step has a step back** (§8). The admin layout draws "‹ <previous page>" above any page that was not reached by changing tab. A tab change starts the trail afresh, as in any phone app; moving along a section strip replaces the current step rather than adding one; a page opened cold falls back to the list it sits under, or to More. The Log's Close and Done return to the page it was opened from (`?from=`).
42. **Pets, horses and flocks have their own pages, like cattle** (§5.8, §5.9, §5.4, §7). The Animals list opens every animal onto its own record page, laid out the same way: who it is, the things people do to it as big buttons, what is coming up, one history, then the details behind one link.
43. **Photos upload through the app, not straight to the bucket** (§4.2, amends its presigned PUT). A browser PUT to R2 is cross-origin and needs a bucket CORS rule for every origin the app is served from — the farm's domain, each deploy preview, a laptop — and with none in place every photo sat queued on the phone and never arrived. `/api/storage/presign` still names the key, but now hands back `/api/storage/upload`, which checks the same rules (a writer, the caller's own property's prefix, a photograph, the size limit) and forwards the bytes server to server. A photo is compressed to about 300 KB on the device first, so the second hop costs little. Reads stay signed bucket URLs, which an `<img>` loads without CORS. The photo buttons no longer force the camera, so a picture already on the phone can be chosen too.
44. **Every species has a page of its own, laid out the same way** (§7, §8). Cattle, Horses, Chickens, Dogs and Cats each open on the herd page's shape: the head count, search, Filter & group, the species' classes as chips, a list opening each animal's own page, and Add — the species' existing add form, so there is one way to write each. The species' tools (breeding, feeding, pens, eggs, headcount, vet and medicine) follow in the strip above, as cattle's do. Horses, Chickens, Dogs and Cats are one component (the Animals list with one species in it), so they cannot drift apart. On the Animals list each species chip opens that page rather than filtering in place. Dogs and cats are separate pages; their vet, medicine and feeding stay together on Pet care.
45. **The Animals tab reopens the species last looked at, and each species page is its own** (§8, amends 44). Getting to a species was awkward: a strip of species tabs that scrolled off a phone's edge. The title of every animal page is now the switcher — "Cattle ▾" opens the five species with their counts and Every animal — and the Animals tab reopens whichever was chosen last on that device (kept in localStorage, never synced). The species strip is gone; the strip under the title is the species' own tools. Each species page leads with its own facts and jobs: cattle with due to calve, calves to wean, withdrawals and Treat/Weigh/Move/Heat; horses with turnout and handling, and Move/Note/Feeding/Pens; chickens with eggs today and this week, birds and losses, and Eggs/Headcount/Feeding/Trends; dogs and cats with shots and medicine overdue or due, rations missing, and Medicine/Feeding/Note/Rations. Rows say what matters for the species — a pet's next shot, a horse to handle with care, a flock's eggs today.
46. **Pets are moved like any animal, care is per species, and a day count stops at the calving** (§5.1, §5.8, amends 44). Dogs and cats can be moved to a pen or pasture and into a barn — a livestock guardian dog lives with the flock, barn cats live in the barn — so Move takes them and a pet's page says where it is. Dog care and Cat care replace the shared Pet care page, each in its own species' strip (`/admin/pets` redirects to Dog care). How many days along a cow is stops at her calving ("calved at day 281") and shows nothing after a preg check finds her open, rather than counting up from the service for ever.
47. **A plant pick fills in how it grows** (§5.5). Picking "Tomato" filled the name and family and left everything a gardener plants by blank. Crops now carry typical days to maturity and spacing, season, sun, sowing, lifecycle and depth (migration 0040, all nullable), filled from a built-in table or Growstuff and editable. The variety keeps its own days and spacing — the packet is the authority — and only starts from the crop's.
48. **Reptiles are a species, and the kind within it is a field** (§5.8). A gecko is a pet, so `reptile` joins `dog | cat` as a pet species with its own page and care page, in the switcher and the guide like the others. Unlike a dog or a cat, "reptile" covers animals fed and housed nothing alike, so a reptile must say which kind it is: `Animal.kind` (migration 0041, nullable), checked against a list per species (`SPECIES_KINDS`, `gecko` today). Adding a snake is one more word in that list, not a new species with its own routes. Species without a list carry no kind; a cow's breed stays on its papers.
49. **A feeding plan owns its animals** (§5.1, §5.3, §5.8, migration 0042). A plan was aimed at one animal, a pen or the whole place, with `alsoFeeds` bolted on for animals sharing a bowl, and a pen plan fed whoever stood in the pen. Nobody thinks that way round — they think "the heifers get this" — and it let one plan mix a dog and a cow. Now a plan names one species and the animals (or flocks) it feeds, says each or total, says where they are fed, and each line says what the feed goes in. The app knows pets from livestock (`SPECIES_AUDIENCE`): it offers each species its own feeds by category, its own receptacles, and asks where as a zone for livestock and in words for a pet. One editor writes plans on every screen. Existing plans convert: an animal plan keeps its animal and company, a pen plan feeds the livestock in it that day and is fed there, a coop plan feeds its flocks, a whole-place plan feeds the commonest livestock species; one left with nobody is switched off. `pet` feed becomes `dry_food`. Feeding trips now merge by place, so the dog and the cats fed in the kitchen are one stop. A trip is titled by its plans' names ("Morning feed · Heifer ration"), not the place: the pen is the row's own location, and a place in words leads the detail.
50. **The garden knows when, how cold, who with, and how much room** (§5.5, migration 0043). The garden stored plantings but knew almost nothing: windows were typed by hand, frost dates covered five zones, there was no companion data, no notion of a seedling before it had a bed, and the frost-cover chore fired for kale. Now crops carry timing and frost tolerance (table-filled, editable); the farm can set its own frost dates over its zone's; plan windows fill from them; a browseable "When to plant" lists every crop's next dates on a rolling year; the calendar shows plan windows, seedlings' harden-off and transplant days and harvest windows; "Up next" turns all of it into the fortnight's jobs with a button each; companions and bed capacity are warned of in the form, the beds list and the layout; an indoor start is a seedling with no bed until it goes out; the first harvest moves a planting to harvesting; and the frost chore counts only what the cold would hurt.
51. **The garden knows kinds, and never speaks Latin** (§5.5). The built-in table stopped at the species, and so does every plant database: a jalapeño and a bell pepper are both *Capsicum annuum*, and zucchini and butternut both *Cucurbita*, so "jalapeño" filled in a bell's figures and "zucchini" a pumpkin's. Kinds now sit under their crop (`GARDEN_KINDS`: peppers by heat, tomatoes by use, summer and winter squash, lettuce by head, onions, beans and peas by habit, potatoes, kale, Asian greens), each with a gardener's note ("Hot · medium heat") and only the figures that differ from its crop. A kind is its crop for family, rotation and companions (`gardenCropFor`) and itself for growing facts (`gardenEntryFor`); a variety's name finds its kind first ("Early Jalapeño"). The picker shows the note or the growing line under a name, never the scientific name; the crop form no longer asks for one, though a pick still stores it for matching a species online; search never matches on it; and an online result with no English name is left out rather than listed in Latin.
52. **One list of plants** (§5.5). Crops and varieties were two lists, and nobody could say which a jalapeño belonged in. The Seeds screen now has one, Plants: a plant is the variety record, named as the packet names it, and what it *grows like* — the crop — is worked out from the name ("Early Jalapeño" grows like Pepper), created the first time it is needed, shown as one changeable line, and never managed on its own. The facts every plant of that kind shares (family, sun, sowing, frost, timing) are edited behind a disclosure on the plant and saved to the crop. Records are unchanged and nothing is migrated: a crop with no plant still shows as a row to fill in or delete, and deleting the last plant of a kind takes its crop too, undo restoring both. Every garden screen says "Plant" where it said "Variety".
53. **Every screen can be shared** (§8). The household all run the installed app, and the thing worth sending is a few lines and a link, not a screenshot. One Share button sits in the app's own bar (beside Search on a phone, under it on a laptop), so it is on every screen. It opens the phone's share sheet (Web Share), or copies the words and the link where there is none. A page says what matters with `useShareSummary` — Today (weather, what needs a person, chores done, what is left), every animal page (name, tag, its line of facts), Feed (today's round, ticked or not), the garden's Up next — and any other page shares its heading and the line under it (`data-share-detail`). The link opens the same page on the same tabs: the button writes each open tab strip's tab into the link as `tab` values, and a strip arriving reads them once and switches through `onTabChange`, as a tap would.
54. **Plan my garden from a wish list** (§5.5). Planning was one plan entry at a time, with the window and the bed chosen by hand. Now Plantings → Plan opens "Plan my garden": say what you want to grow (your plants, or anything the table knows, added to Plants on save), how many, how each is started (seed indoors, seed outside, bought seedlings) and whether it goes in again for fall; pick up to three years; and `planGarden` works out each planting's steps and window from the frost dates and a bed for it — no family back in a bed within three years (counting what actually grew, what is already planned, and earlier years of this plan), room checked at each crop's spacing for the time it is in the ground (so spring lettuce makes way for fall carrots), clashing companions kept apart, part-used beds filled first. Nothing is refused: a plant with no room says how much it is short, a rotation it had to break says so. The review shows every planting with its dates, harvest and bed (changeable); saving writes plan entries into each year's season plan (making one if needed), and from there Up next, the calendar and the reminders carry it.
55. **Ideas before seeds** (§5.5). "Seeds", "Seed box" and "Plants" all read as things already owned, and a garden starts as a list of things somebody might like to grow. Garden → Seeds is now **What to grow**, second in the strip after Plantings, opening on **Ideas** (the plant list: a name is enough, each says how it grows and "no seeds yet" until a packet is recorded) with **Seeds I have** beside it. "Plan these" on Ideas opens Plan my garden with every idea already on its list (`/admin/garden/plantings?tab=plan&plan=ideas`). The planner says "your ideas", and an empty Up next points to jotting ideas down first.
56. **A name is enough** (§5.5). Writing down what you want should not ask how you will grow it. The Ideas form is a name and nothing else on screen; what it grows like, days, spacing, source, notes and the shared growing facts sit under one folded "Details · optional" line. Plan my garden's first step is names only, as chips; how many, how each is started and fall come on a second step, already filled in. Green beans are called that: the bean kinds are "Green bean (bush)" and "Green bean (pole)" (with snap, string, bush and pole as other names), and a search name containing every word typed ranks above one sharing only some.
57. **Shared links open the app where the phone allows** (§8). The manifest now names its `id` (the start URL Chrome already derived, so no install becomes a second app), `handle_links: preferred` and `launch_handler` (`navigate-existing` first), so Android — and desktop Chrome — open a shared link in the installed app, in the window already open. iOS never hands a link to a home-screen app, and Safari keeps its own sign-in, so a shared link carries `shared=1` and, on an iPhone in Safari (the admin pages, and sign-in), `OpenInAppHint` says so with a Copy link button; pasting the link — or the whole shared message — into Search in the app offers "Open the shared screen" (`appPathFromLink`, which keeps only the path, so it can only ever open a screen of this app). Signing in now keeps a link's query as well as its path, so a shared tab survives the sign-in.
58. **One row of navigation on a phone** (§8). Under the app bar and above the title, a phone stacked an underline strip of sections and a strip of pills, and the underline row scrolled the current section off its own edge — in the garden it showed Feed, Pastures, Map, Supplies and not Garden. A phone now gets one row: a chip naming where you are ("Garden ▾", "Herd ▾") that opens every sibling in a sheet with the current one ticked, then that place's own views as pills (the one that repeats the chip's name reads "Overview"). Laptops keep both strips. Every strip, and every `Tabs` strip, scrolls its current item into view, never the page. Garden Plantings drops from six tabs to five — Up next, Plan, Plantings, Beds, Care — with When to plant inside Plan (`?tab=calendar` still lands there). On a phone, an animal page's glance hides facts that are zero; a laptop still shows them.
59. **The coop's readers are Hive's, read live** (§5.4). The RFID readers in the coop report to Hive's database, so the Coop screen reads them there through a login that can see one household's coop tables and nothing else, instead of copying visits into this one. That breaks "everything is local-first" for one screen, on purpose: the readings are only worth having live, a copy would go stale the moment a hen walked through the door, and offline there is nothing new to see anyway. The screen says plainly when Hive is unreachable and keeps the last reading on screen. Hens are not individual records here (a flock is a headcount), so the tag list's hen name is the hen.
60. **Customers sign themselves up; the farm gets in touch before a group** (§7). Anyone can make an account at `/signup` with what they need, about how many head (a guess is fine) and when; there is no approval gate, and turning someone away never deletes their account. They add their own cows, each needing only a color (tag, other identification such as a brand or markings, breed and birth month or age are optional), with a calf at side assigned per group because a calf can be born or weaned between groups. Every ask, from a new or a returning customer, needs a logged contact that reached them before `/admin/requests` will put them in a group. A drop-off carries a service: the farm does everything, the owner does the CIDRs (and who pulls them is chosen per drop-off), the owner does the CIDRs and Lutalyse, or the owner does all setup and the farm breeds at their place on one day. Each cow carries the sire she is bred to, which the owner can change until she is bred, and where the semen comes from: ordered, brought by the owner, or a straw from the farm's stock, drawn when she is marked bred. Cows not yet here are `expected`, which keeps them out of every pen, catch list and feed count until they are marked arrived. The farm can add a customer by hand, with their ask and their cows, for somebody who never makes an account; the ask goes to an owner already on file with the same phone or email, and if they sign up later the sign-up is offered for merging into that owner. Owners only ever see their own animals. New customers and asks notify owners and members, and the breeder by ntfy with a message that names nobody.

**v1.8 additions:**

61. **Four rooms that never change** (§7, §8, amends 41, 45 and 58). Finding things took up to five layers (bar, Home's tiles, a "Herd ▾" sheet, pills, a page's tabs), and Home and More were pages you only passed through. The bar is now Today, Animals, Farm and Business, and stays that way as the farm grows: a new herd, a meat flock, pigs, a hay field or the GLXY show-prep business arrives as a card inside a room, never as a tab. Each room opens on its cards (Animals: a card per herd or flock, then every animal; Farm: pastures and pens, feed and supplies, equipment, garden, money; Business: ZNT's group, requests, tank and people). A section draws one row of its own tabs and never a row of its siblings: every herd uses Herd, Breeding, Health, Feed and Sales, with a tab's views as pills when it has more than one. The calendar is a tab of Today. Settings is a gear in the top bar and holds the sitter guide, chores and trash; search and Log sit in the top bar beside it. `/admin/home`, `/admin/more` and `/admin/znt` redirect to Animals, Settings and Business.
62. **The way up, not the way back** (§8, replaces 41). The link above a page names the page it sits under — a cow under Cattle, Cattle under Animals, Trash under Settings — rather than the last page visited, which put "‹ Weights" on the ZNT page. It reads the same however the page was reached, every admin page but a room's own landing has one (a test walks every route), and a page the nav does not know falls back to the nearest address above it that it does. The browser's own back still walks history.
63. **Nothing floats over the page** (§8). The floating add buttons covered the last row of a list and the Log button rose over the tab bar. Every page's Add is in its title row on every screen size, and Log sits beside search, so the bottom of a phone is the four tabs and nothing else.
64. **A feed room board and the herd by pen** (§4.4, §5.1). The farm runs cattle in groups, one group to a pen, with the show calves among the heifers and bulls on their own mixes. Cattle › Herd › Pens shows each pen with who is in it (Name Tag), how many of what, and every ration fed there. The barn's Feed Room board shows, for each part of the day, how much of each feed to scoop altogether and then pen by pen what goes where; ticking a pen ticks that feeding chore everywhere, because it is the same chore.
65. **Our cattle read Name Tag** ("Andromeda 6001A") wherever a cow is listed by name or tag alone, the customer portal and the breeder's page included. An ear tag drawn as a tag still shows only what is on the tag, with her name under it.
66. **The GLXY barn day is the barn's own routine, coded** (§5.7, §4.4, narrows 14). The routine is one barn's, written once: in to the barn for breakfast under the fans; a washrack rinse at midday (a calf that cannot lead yet is rinsed tied in the chute); in the evening tied in the barn, Revive brushed in, and walked to the outside pen. Summer (May to September) adds the spray on the way in, misters, and tying wet under the fans, with dinner inside; winter skips the spray, dries them completely, and feeds dinner outside. Weekends add the full wash, setting up with the show stick and halter, trailer loading and ring walking. A calf's first three days start with the halter going on and dragging. The Barn Day board (`/kiosk/program-day`, kept so locked screens keep working) is a step × calf grid ticked as each is done; a tick is a training log carrying the step's key, so the calf's page reads the same ticks.
67. **GLXY is billed by the day, and owners see the work** (§5.7, §7). Each calf on the program carries a daily feed rate and a daily service rate set by the package agreed; the bill counts every day she is here, the day she came and the day she went included, and stops when she goes home. Owners are contacts, shared with ZNT. On `/account/shows` an owner sees their calves' notes marked for them, the milestones (haltered, leads, sets up, washed and blown, loads) with the day each was reached, how many days she has been worked, her shows and results, photos, and the bill so far. Notes kept for the farm and the barn day's own ticks stay with the farm; our own calves run the same program with no bill.
68. **Customers' cattle go by the owner's last name** (§5.1, amends 65). People have a first and a last name (a business with no one person's name keeps its company as its name). Wherever customers' cattle are listed among others, a cow reads as her owner's last name and then what she goes by: "Waller 52", "Haney blue tag" for an untagged cow with a colored tag, "Morrison black horned" for one known by how she looks, or "Morrison cow" when nothing else is known. Our own cattle stay Name Tag. A list already headed by one owner (their card, their pick-up) needs no prefix. Owners entered before the split are read by the last word of their name until their last name is filled in.
69. **Every owner has a herd** (§5.1, §5.2; Eli, 2026-12-01). A herd is every animal one owner has, by the owner's contact id, whatever her status: a cow who went home is still in it when she comes back, and one animal can be in ZNT breeding groups and on the GLXY program with one history. Every animal has a color (required on every add and edit), marks (brands, build, markings), breed and a GLXY halter color; an untagged cow is findable by color alone. Within one herd no two animals with a color share tag color, tag number, color and marks (case and spacing ignored), enforced by the form and a unique index. Moving an animal to another owner writes a dated ownership change; past breedings, drop-offs and bills keep the owner they were for. Notes about animals are dated records of their own, on one or many animals, farm-only unless shared with the owner. Owners have farm-only notes and a "don't take their cattle" flag. A female is a heifer from one until two and a cow from two on, by age (amends the calving rule). Calves at side are not herd animals in the ZNT history: they are a note on the cow for that group.
70. **Owners come to a group by head count** (§5.2; Eli, 2026-12-01). Adding an owner to a breeding group says who and how many head they are bringing, set with minus and plus, and nothing else: no stand-in cows are made. The group counts their head before anybody knows which cows they are. When they arrive, each cow is identified on their card, picked from their herd or added as a new cow of theirs (color required). The count can be changed with minus and plus until they come, and never below the cows already identified.
71. **Each customer animal picks how she is called** (§5.1, amends 68; Eli, 2026-12-03). By default a customer's tagged animal reads as her tag color and number, "Green 75"; with no tag color on file, or no tag, 68 still applies ("Waller 52", "Haney blue tag"). Any animal can instead pick the pieces of her name, said in a fixed order: what we call her (her farm name, "Philly", when her owner's tag says Paisley), her owner's name for her, her owner's first name (said as whose she is) or last name, color, horns (horned, polled, dehorned), tag color, tag number and breed: "Butch's Longhorn", "Edwin's Green 75", "Horned Brahman". The pick is used wherever she is listed and in records, her own page's title included; pieces she has no value for are left out, and a pick that says nothing falls back to the default. She is still found by her tag, her names, and by owner and tag.
72. **Visual refresh foundation: status colors, animal faces, card weights, a one-row header and a way up on every page** (§8; Eli approved the visual refresh mockups, 2026-12-06). The mockups in `docs/mockups/visual-refresh/` set the direction. This amends the one-accent rule in §8 by adding four status colors (heat, withheld, done, info), each a tint and ink pair asserted at AA, with danger carried by the safety scale's level 5. It adds three card weights, the animal face rule, the one-row phone header with its way up, and three CSS-only motion effects. No web font and no animation library are added, and the status colors mark state only, never decoration.

73. **Phase 5 portal lands in one batch** (§5.7, §7; Eli, 2026-12-07). The request form asks which drop-off service the customer wants (the four services of decision 60), and Eli can change it on the ask. The landing page's words (region, headline, summary, footer location) live on BrandingConfig and are editable in settings, shipped text as the default. Customers see their invoice drafts and issued invoices on /account/invoices, and their stored straws there too; invoices are copy-only drafts, never sent. Customers sign forms on /account/forms, shown on the admin customer page. Admins build a draft from a customer's charges or from a drop-off on the customer's Build invoice page. Storage has no due concept.

74. **Carrier status is the genetic test, read three ways** (§5.2; Eli, 2026-12-07). TH, PHA and DS are not a second field: a cow's `geneticTests` already hold them, and the place reads each as **free** (free or free by parentage), **carrier** (carrier or affected) or **unknown** (untested or a possible carrier). In our own herd and our own breeding a carrier blocks: a carrier of ours on either side of a pairing, or any carrier entering our breeding (a bull from outside, a straw, an ancestor's semen bred to one of our cows). A pairing of two customers' cattle is information only; the owner breeds their herd as they like (`carrierBlocksPairing`, `carrierSummary`). The pairing planner lists carrier pairs last with a chip; ours read "Carrier pair" in red, a customer's "Carrier (customer)" in blue.
75. **Storage due is not a concept** (Eli, 2026-12-07). There is no storage-due queue and none is to be built. Storage is not a due item on Today, the Money list or the test script.
76. **Hay: how long it lasts** (§5.3; Eli, 2026-12-07). The projection counts all three inputs: the animals on the place that a plan feeds (`herdDemand`, the same demand the run-out dates read), the active feeding plans, and the bale stock. Bales are hay feeds (category `hay`, unit round or square bale, `hayKind` hay or alfalfa), recorded in the feed ledger: adding bales is a purchase (with optional pounds each and where it is kept), a recount is a correction, bales used are an extra. `projectHay` gives pounds on hand, pounds a day, days left and the run-out date, and says what it could not count: a bale with no weight, and animals no plan feeds. It is low when the bales are at or under their reorder point, or run out inside the supplier's lead time. The Feed shed shows it as "Hay and bales", and Today's "Needs you" carries it when it is low. Migration 0064 adds the three nullable columns.
77. **The coop door shows its last reading, live when it can** (§5.4; Eli, 2026-12-07). The pop door's state is the newest door event from Hive, shown as "closed, 12 min ago". The screen opens on the last reading kept on this device, so it never waits on Hive, swaps in the live reading when the poll arrives, and says "last stored reading" when Hive does not answer (`doorReadingOf`, `doorWords`).

78. **Customer messages are drafts, and a customer's cow is transferred, not sold** (§5.2, §5.4, §6; Eli, 2026-12-07). The app never messages a customer by itself. The pick-up note is a draft that Eli sends; request replies and invoice notes are drafts with the same helper, shown on their screens for Eli to send. Eggs logged with no flock yet are saved unassigned, flagged "No flock yet", and assigned later. Bred with no bull picked is saved with the sire unknown, flagged, and the calving date still shows. Selling a customer's cow is a transfer of ownership to the new owner, dated and kept in her history, with no sale record. A partial pick-up keeps one group open and marks each cow on her own day.

79. **In-page views and filters live in the URL hash** (§8; Eli, 2026-12-07). Every screen with tabs, sections, a segmented view or a filter (chips, a status or period select, a sort, a show-archived switch, a search box) keeps the open choice in the address: `/admin/customers/<id>#breeding`, `/admin/cattle/candidates#status=open`, `/admin/cattle/herd#layout=papers&sort=color&dir=desc`. A refresh, a shared link and Back land on the same view. **Grammar.** The hash body is `&`-separated parts. A bare part (`breeding`) is the view of the page's unkeyed tab strip. A `key=value` part is a keyed strip (`hashKey=history`) or a filter, sort or switch with its own key: `status=open`, `pet=<id>`, `flock=<id>`, `pen=<id>`, `class=<key>`, `sort=<column>&dir=asc|desc`, `period=30`, `archived=on`. `q=<text>` is a search box: written only while it is 40 characters or fewer, and 300 ms after the last keystroke, so typing does not rewrite the URL. Keys are short and per screen; a route never reuses one for two controls on screen at once. **Values** are stable ids or enum values, never names, tags or codes, and are URL-encoded on write. Breed, association and other names stay in memory. The animal list and the chickens flock page (and every species page on the same list) are on the hash too: `where=<zone id or none>`, `sex`, `status`, `class=<key>`, `by=<group>`, `q`, `archived=on`, and the trends' `flock=<id>`. **Defaults and fallbacks.** The default value writes nothing, so the URL stays clean; the exception is a default that depends on the day's data (the breeding group opens on Heats while a cow needs breeding), where the chosen tab is written even when it is the default, so a reload cannot change it. A value the screen does not know falls back to the default and is not rewritten. Any other part of the hash, such as a sign-in `token=`, is never read, rewritten or removed. The hash is written with `replaceState`, so tapping through adds no history entries, and it is read after mount, so the server render is always the default view. The Share button copies the hash with the page. Old `?` links (`?tab=`, `?view=`, the animal list's `?where=`, `?sex=`, `?status=`, `?class=`, `?by=`, and `?flock=` on the eggs trends) are read once on arrival and copied into the hash, where a value the hash already holds wins; the copied names are then taken off the query string. Nothing writes a query string back. Deep-link prefills (a form opened with `?animal=`, `?dam=`, `?item=`) and sign-in or redirect parameters are not view state and are not in this rule.

80. **A cow's card shows her coat, and her ear tag or her name** (§5.1, §8, builds on 65 and 71; Eli, 2026-12-11). Wherever one cattle animal has a card, a row, a tile or a chip of her own, the card is drawn on her coat color as it is on file: one color, or mixed (two colors, a white face, roan, brindle, spots). On it she shows her ear tag in the tag's own color with its number when she is called by her tag, which is the default for a customer's cow ("Green 75") and for our own tagged cattle, whose name leads the line beside the tag (65). When pieces of her name were picked for her that leave the tag out ("Philly", "Butch's Longhorn"), or she has no tag number, the card shows her name instead: its first letter on a small face, the name itself on a large tag tile. The name on the card is hers alone, never her owner's. One rule, `cardMark` in core, decides tag or name for every screen; `faceOf`, `EarTag` and `RowTag` draw it. No coat on file, or coat words with no color in them ("mottled"), gets no made-up coat on a tag tile, and a stable neutral tone on a face. On her owner's own pages the card is drawn without the farm's name for her or its pick of what to call her (`taggedForOwner`): she shows her tag, or the name her owner gave her. Left as words on purpose: a name inside a sentence or an alert, select options, a grid of tick boxes in a form, a table cell in a history, and registry or pedigree records of outside animals.

81. **With no tag, or a blank one, she goes by her color, her owner and what stands out about her** (§5.1, builds on 71 and 80; Eli, 2026-12-11). An unnamed cow with no tag number is named by her coat color and her notable marks as they were typed, with horns when on file: "Red horned white sock"; a customer's leads with the owner's last name, "Haney Red white sock". A blank tag's color is not her name: it colors the tag on her card, and is said ("Haney blue tag") only when nothing about her looks is on file. Her card is drawn on her coat with those words on the tag plate, or their first letter on a small face. `lookName` in core says it; `ownedName` and `cardMark` use it.

82. **A show calf's color borders her tag** (§8, builds on 80; Eli, 2026-12-11). The color a show calf is given (`Animal.halterColor`, picked when she is enrolled) is drawn as a border around her ear tag or her face on every card she has, not only on the show pages, with a thin dark line outside it so a white one still shows. The color stays on her record after she goes home, so it is offered again next season.

83. **Animals: the species switch always shows, the tags stand by place, and a customer's cow wears her owner's color** (§8, amends 45, builds on 80 and 81; look stage K3, 2026-12-11). The title menu of decision 45 is now a row of cells that is always showing on every animal page: Cattle, Horses, Chickens, Pets and All, each with how many are on the farm. Dogs, cats and reptiles share the Pets cell, and a pet page spells them out in a second row. The Animals tab still reopens the species looked at last. Under the switch is a search box that is always showing, then three buttons on the cattle page: All, Ours and Customers', each with its count. The page opens on All. Cattle are drawn as ear tags grouped by the pen or pasture they stand in (an outdoor place before a stall), then those off the farm, those with no pen or pasture, and those that have left. Our own lead with the name, with the tag number small under it. A customer's cow leads with her tag number, and a band under the tag carries the owner's last name on the owner's color. That color is worked out from the owner's record, so it is the same on every screen and two owners here together do not share one; the tag keeps its own color. A strip along the bottom of a tag says the one thing that is up: a withdrawal, a handling warning, a calving due, or that she has left. A list and the papers table are the other two views of the same herd. Flocks and pets are tiles in the same grid: a flock by its head count, a pet by its face.

84. **Places: the plan gets its own tab, every place its own page** (§8, builds on 83; look stage K4, 2026-12-11). The Places tab (`/admin/farm`) opens on the plan of the farm, larger than on Today, with a head count written on every pasture, pen, stall and coop; a count turns red where a job is late, and a 0 or a name is left off where pens crowd each other. Tapping a place on the plan opens it under the plan: its jobs, who is standing there as ear tags, one button to log for all of them, and a link to its own page. The place picked is kept in the address, so Back from a cow returns to it. Under the plan every place is a line, the ones with no outline too: places with no area first, then each area with the pens in it, then places away from the farm; a barn's stalls are set in under it. A line says how many are there, or Empty, or how many beds; what is late or still to do; and the handling level when it is 3 or more. Then the machines still on the books, with one that is down or overdue for service first, since a machine has no place on file. Then the rest of what the place runs on (pastures and pens, feed and supplies, equipment, the garden, money). A place has its own page (`/admin/farm/[id]`), in this order: a small plan showing where it is; its jobs, yesterday's leftover first; who is there now; one log for everyone there (Collect eggs for a coop), and Move in or out; the beds in a garden with what is growing in each; the places inside it; and what happened there lately (moves in and out by the day, pasture care, each finished job once, the last egg count). An empty place offers Move animals in, which opens the Log's move with that place already picked. Stock is counted by the head (cattle and horses) and poultry by the bird; pets are not counted, and a pet's placement is not a placement (as on the map). A cow counts once, in the pasture or pen she stands in, not the stall she is shut in at night; a barn's count and jobs take in its stalls; an animal with no pen still counts in the total on the place. Today's small plan now opens Places, and Today's Around the place fold (cattle on the place, pens in use, a card for each pen) is gone: its counts and handling levels are on Places.

85. **One animal's page: the news, her story, where she is, what happened, what's coming, her history** (§8, builds on 80, 81 and 84; look stage K5, CATTLE-R32, 2026-12-11). A cow's page (`/admin/cattle/[id]`) reads top to bottom in one order. A navy block holds her tag or initial, her name, whose she is when she is a customer's ("Belongs to" and the owner), Edit, and one line of news when there is any: that she died or left, then a withdrawal she is under, then a calving due, then care that is due or late. Having no pen is not news, and neither is boarding. A handling level of 4 or 5 is the chip beside her name, with its notes under it. Under the block her story is a few sentences: her age and class, her breed makeup (the first three parts, then "among others"), her dam and sire by name, her last heat or her due date, her last calf, her last weight. Then her coat. Then her details as chips that stay closed until one is tapped, and the one open is kept in the address: Pedigree, Registrations, Genetics, Money, Details, Weights, Breeding, Photos. Then where she is: a small plan with her place marked, the place's name linking to its page, since when, and Move her. Then "What happened?": five buttons and More, the likely one first and filled navy (In heat for an open cow or heifer, Calved for a bred one, Weighed for a calf, Fertility test for a bull, Treated otherwise), each opening the Log with her picked. Then Coming up, then History as one line with a dot for each entry, the first twelve and Show all. A horse, a pet, a flock, a machine and a garden bed take the same shape in their own words. A horse leads with Farrier, and its news is the farrier coming due or late. A pet leads with whichever care is due next; its news is care that is late, then no feeding plan, then that it is on medication. A flock's badge is its count, its news is today's eggs, its story the count and the breeds, and Move them opens the move form. A machine's news is that it is down, sold or retired, then a service overdue, then its meter; its ledgers (Meters, Maintenance, Service log, Fuel, Details) are the chips; its buttons are Meter read, Serviced and Fueled, with Serviced first when a service is overdue; its history is every reading, service and fill in one line. The machine page's tabs, its large meter number and its overdue list are gone: the news line, Coming up and the chips carry what they showed, and the meter is said in the story when something else is the news. A garden bed has a page of its own (`/admin/garden/bed/[id]`), reached from the beds list and from the garden's place page: its news is that it is switched off, then what is ready to pick, then two crops that should not share it, then Empty, else how many are growing; its story is its kind and size, what is growing and how full it is, and when it was last watered; its place is the garden it is in, with no move; Watered, Weeded, Fed, Pests treated and Soil amended are one tap each, written for today with Undo, while Planted opens a new planting on that bed and Picked opens the harvest log; Picked leads once something is ripe, Watered otherwise; Coming up is what is ripening, by its expected day; its history is everything planted, done and picked there; What grew here and its details are the chips, and Edit opens the bed's editor on the beds list. Each of these pages waits for every table it reads from the device and then paints once, so nothing says "No pen or pasture" for a beat and nothing under it moves.

86. **Ask: one sheet to ask a question, search, or say what happened** (§7, §8; look stage K6, 2026-12-11). The search box grew into Ask. It slides up over whatever screen is open (the Ask button, Ctrl+K or ⌘K, or `/`), titled Ask, with the box focused. With nothing typed it offers six questions to tap: What's late? Who's due to calve? Who's on withdrawal? How many eggs this week? What's ready to pick? What needs service? Tapping one writes it in the box and answers it; tapping it again clears it. A typed line is one of three things. A question the records can answer (one of the six in other words, such as "is anything overdue?", or "Where is Daisy?") gets one sentence, then the animals, flocks, beds or machines it is about as links, then a link to the page the answer came from. A line that says what happened ("Daisy weighed 1,240", "moved Rose to the north pasture", "2 dozen eggs", "fed the hens", "bought 50 lb of feed") is shown as an entry to check: its kind, who, what and Today, with one button, Check and save, which opens the Log on its last step with those filled in. Ask never saves anything itself. Anything else is a search, as before. The answers are worked out on the device from the records already there, so Ask answers with no signal, and no AI service is called. What a line is read for: names, call names and tags (a tag that is a word is read like a name; "#12" and "tag 12" are tags; a number with a unit or a kind of animal after it, "10 cc", "3 days" or "12 cows", is an amount; a tag that is a color is not a name); possessives ("Daisy's calf" is her calf and not her); a weight with its unit, after "at", after the verb, or last in the line, and never a gain ("up 50 lb") or a time of day; a move's place after "to", "into" or "in" and never the one after "from", "off" or "out of"; eggs by the count or the dozen, and only a basket collected (eggs sold or broken are not an entry). One line is one entry: with two things said ("Rose limping, Duke died") the entry is for whoever is in the clause with the verb, while a clause of names only ("moved Daisy, Rose and Star") belongs with it; an explicit note is about everyone in it. Calved, died and sold are read before a weight in the same line; "fed" is a feeding and feed "bought" or "delivered" is Feed or supplies in, both written for nobody; who a cow is bred to, and who she is put in with, is not who the entry is for. "Put", "gave" and a bare "50 lb" are an entry only when somebody is named, and "heat stress", "first aid" and "covered in" are not a heat or a breeding. An animal the entry is not written for (a steer said to be in heat) is left out and named. A name with other words and no verb ("Daisy Hereford") is a search when the search finds her, and is offered as a note about her only when it finds nothing. No entry is offered while the Log is open. The answers: late is Today's late chores and the reminders past their day; due to calve is every cow of ours bred and not yet calved or checked open, soonest first, each with her date; withdrawal leaves out animals that have left; eggs is the last seven days by flock, with a row for baskets logged for no flock; ready to pick is plantings being picked or past their expected day; service is machine service due within the week and papers running out. "Where is" says her pasture or pen, or why she is not on the place (sold, died, not here yet), with her and the place to open. An egg count or a move's place carried in the Log's address belongs to that entry: Back to "Log what?" drops it.

87. **The helper's page takes the look: the farm's bar, left and done in one line, finished jobs folded** (§5.10, §8, builds on 32 and 86; look stage K7, 2026-12-11). `/sitter` opens under the same navy bar as every other surface, with the farm's mark and name, so the page's own header is the guide's title and the day on one line. Today's jobs lead with the line the owner's Today uses: how many are left, how many are late, and the tile that fills as the day does. A finished day keeps its one green thank-you line. Jobs already done when the page opened fold into one gray line ("10 done, Show") and open to say who ticked each one and when. A job ticked on this screen stays where it was, struck through, so a slip of the thumb is undone in the same spot. A job unticked inside the opened fold goes back on the list above, and the keyboard's place goes with it. A row carries no clock time: a job is left, late or done. A job left from an earlier day says "From an earlier day" and "Late" and is counted late; the "Owed" pill is gone from this page. Section headings are in the slab face, not small capitals. The barn screens, the breeder's page and the customer portal already wore the bar. The barn screens and the breeder's page keep their condensed signage face (decision 32).
