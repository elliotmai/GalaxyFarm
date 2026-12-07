# Redesign checklist

Tracks the visual refresh (branch `redesign/visual-refresh`). A row is done only when the screen is built, checked in a browser at 390px and desktop width, and meets the performance budget. Mockups: `docs/mockups/visual-refresh/` (direction only, see its README).

Owners: **F** foundation (tokens, primitives, nav, icons), **A** Today and Log, **B** Animals, **C** Business and breeding, **D** Farm and settings, **E** barn screens, sitter, portal, public.

## Rules for every row

- Pages with no board still get status chips, card weights, animal faces and a back path.
- Our cattle lead with their name; customer cattle show the owner (and tag). No species icon where every animal is the same type.
- Restyle with data that already exists. A missing column or migration is listed in "Needs a decision or a build", not built.
- Customer portal invoices and forms are Phase 5: restyle only.
- No Hive bar (Eli: later).
- Motion under 300ms, ease-out, off with `prefers-reduced-motion`. No new web fonts.

## Audit items

| Item | Owner | Status |
|---|---|---|
| Visual 1 Icons: text glyphs to Phosphor | F | partial: shell, shared components and BackLink done; screen glyphs listed below for owners |
| Visual 2 Animal rows with a face | F, B | foundation done (AnimalFace, AnimalRow); screens todo (B) |
| Visual 3 One status chip system | F | foundation done (StatusChip, status tokens); screens todo |
| Visual 4 Three card weights | F | foundation done (Card weight prop, HeroStat, NeedRow); screens todo |
| Visual 5 Slimmer one-row phone header | F | done in the admin shell (390px checked) |
| Visual 6 Numbers as the hero (Business, Reports) | C | todo |
| Visual 7 Motion on the few things that matter | F | CSS done (press, leave, tick); screens apply the classes |
| Flow: Log menu in three groups, last used on top | A | todo |
| Flow: animal actions by state, rest under More | B | todo |
| Flow: Settings as an index, one page each | D | todo |
| Flow: one section row, sub-views as a switch | F | todo |
| Flow: long lists get letter jumps, collapsed groups, summary-first Reports | C, D | todo |
| Flow: verb labels and reasons on disabled buttons | all | todo |
| Pain 1 Today as an ordered "Needs you" list | A | todo |
| Pain 2 Open breeding group reachable from Today, one run sheet | C | todo |
| Pain 3 One heat sheet everywhere, one bull picker | C | todo |
| Pain 4 One drop-off flow | C | todo |
| Pain 5 Pickup offers "Build invoice"; Money list | C | todo |
| Pain 6 Request page with three steps | C | todo |
| Pain 7 One search | B | todo |
| Pain 8 ZNT tablet roster tiles | E | todo |
| Pain 9 Sitter: photos, always-on Call | E | todo |
| Pain 10 Portal restyle (invoices and straws are Phase 5) | E | todo |
| Back path on every non-room page | F | done for admin and every route in the route test; portal, kiosk, sitter and breeder layouts do not render the link yet |
| Performance: baseline and budgets | F | baseline recorded below |

## Routes

| Route | Board | Owner | Status |
|---|---|---|---|
| `(account)/account` | PortalHome | E | built, not yet browser-verified |
| `(account)/account/animals` | PortalCattle | E | built, not yet browser-verified |
| `(account)/account/animals/[id]` | none, apply the system | E | built, not yet browser-verified |
| `(account)/account/animals/[id]/edit` | none, apply the system | E | partly (name field added to CowForm) |
| `(account)/account/animals/new` | none, apply the system | E | partly (name field added to CowForm) |
| `(account)/account/forms` | StatusChip, card weights, back paths | E | built: sign-able forms, shown on admin customer page (Phase 5) |
| `(account)/account/invoices` | PortalBills, stored straws | E | built: drafts and issued invoices, stored straws (Phase 5) |
| `(account)/account/profile` | none, apply the system | E | built, not yet browser-verified |
| `(account)/account/requests` | none, apply the system | E | built, not yet browser-verified |
| `(account)/account/requests/new` | PortalAsk | E | built, not yet browser-verified |
| `(account)/account/shows` | none, apply the system | E | built, not yet browser-verified |
| `(admin)/admin` | Main | A | built, not yet browser-verified |
| `(admin)/admin/animals` | Search, AddCow | B | built, not yet browser-verified |
| `(admin)/admin/breeding` | none, apply the system | C | partly (chips; layout unchanged) |
| `(admin)/admin/business` | Customers | C | built, not yet browser-verified |
| `(admin)/admin/calendar` | Calendar | A | built, not yet browser-verified |
| `(admin)/admin/cattle` | Cattle | B | built, not yet browser-verified |
| `(admin)/admin/cattle/[id]` | Cow | B | built, not yet browser-verified |
| `(admin)/admin/cattle/ancestors` | none, apply the system | B | partly (chips, glyph, skeleton; screen not restyled) |
| `(admin)/admin/cattle/breeding` | Heat, Bull, Mating | C | built, not yet browser-verified |
| `(admin)/admin/cattle/calving` | Calving, Watch | B | built, not yet browser-verified |
| `(admin)/admin/cattle/candidates` | none, apply the system | B | partly (chips, skeleton) |
| `(admin)/admin/cattle/catalog` | none, apply the system | B | partly (chips only) |
| `(admin)/admin/cattle/feed` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/cattle/group` | Group, RunSheet, Heat | C | built, not yet browser-verified |
| `(admin)/admin/cattle/health` | Treat, Preg | B | partly (chips, skeleton) |
| `(admin)/admin/cattle/invoices` | Invoice, Money | C | built, not yet browser-verified |
| `(admin)/admin/cattle/pens` | none, apply the system | B | partly (no Move cattle) |
| `(admin)/admin/cattle/risks` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/cattle/roadmap` | none, apply the system | B | partly (chips only) |
| `(admin)/admin/cattle/sales` | Sale | C | built, not yet browser-verified |
| `(admin)/admin/cattle/supplies` | Meds, Tank | B | built, not yet browser-verified |
| `(admin)/admin/cattle/weights` | Weights | B | partly (no trend chart) |
| `(admin)/admin/chickens/coop` | none, apply the system | B | partly (pop door line: last stored reading, then live; flock page not done) |
| `(admin)/admin/chickens/eggs` | Eggs | B | built, not yet browser-verified |
| `(admin)/admin/chickens/flock` | Flock | B | built, not yet browser-verified |
| `(admin)/admin/chickens/flock/[id]` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/chickens/headcount` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/chores` | Chores | A | built, not yet browser-verified |
| `(admin)/admin/contacts` | none, apply the system | C | built (letter jump, owner cattle line) |
| `(admin)/admin/customers` | Customers, Check | C | built, not yet browser-verified |
| `(admin)/admin/customers/[id]` | Customer, Pickup, DropOff | C | built, not yet browser-verified |
| `(admin)/admin/equipment` | Equipment | D | built, not yet browser-verified |
| `(admin)/admin/equipment/[id]` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/equipment/candidates` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/equipment/roadmap` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/farm` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/feed` | Feed, Hay | D | built, not yet browser-verified |
| `(admin)/admin/garden/harvest` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/garden/layout` | none, apply the system | D | partly (chrome only) |
| `(admin)/admin/garden/plantings` | Garden | D | built, not yet browser-verified |
| `(admin)/admin/garden/seeds` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/glxy` | Calf | C | built, not yet browser-verified |
| `(admin)/admin/glxy/[id]` | none, apply the system | C | partly (bill, routine meter, last weight) |
| `(admin)/admin/horses` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/horses/[id]` | Horse | B | built, not yet browser-verified |
| `(admin)/admin/horses/breeding` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/horses/candidates` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/horses/feeding` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/horses/pens` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/horses/roadmap` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/housesitter` | SitterSetup | A | built, not yet browser-verified |
| `(admin)/admin/log` | Log | A | built, not yet browser-verified |
| `(admin)/admin/map` | none, apply the system | D | built, not yet browser-verified |
| `(admin)/admin/pastures` | Pens | D | built, not yet browser-verified |
| `(admin)/admin/pets/[id]` | Pet | B | built, not yet browser-verified |
| `(admin)/admin/pets/cats` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/pets/cats/care` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/pets/dogs` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/pets/dogs/care` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/pets/reptiles` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/pets/reptiles/care` | none, apply the system | B | built, not yet browser-verified |
| `(admin)/admin/reports` | Reports | C | built, not yet browser-verified |
| `(admin)/admin/requests` | Request, AddCustomer | C | built, not yet browser-verified |
| `(admin)/admin/settings` | Settings | D | built, not yet browser-verified |
| `(admin)/admin/settings/trash` | Trash | D | built, not yet browser-verified |
| `(admin)/admin/supplies` | Supplies | D | built, not yet browser-verified |
| `(breeder)/breeder` | none, apply the system | E | built, not yet browser-verified |
| `(breeder)/breeder/link` | none, apply the system | E | built (sign-in shape; no breeder board) |
| `(breeder)/breeder/office` | Office | E | built, not yet browser-verified |
| `(kiosk)/kiosk` | KioskHome | E | built, not yet browser-verified |
| `(kiosk)/kiosk/calendar` | none, apply the system | E | built, not yet browser-verified |
| `(kiosk)/kiosk/chores` | KioskChores | E | built, not yet browser-verified |
| `(kiosk)/kiosk/eggs` | none, apply the system | E | built, not yet browser-verified |
| `(kiosk)/kiosk/feed-room` | KioskFeed | E | built, not yet browser-verified |
| `(kiosk)/kiosk/housesitter` | none, apply the system | E | built, not yet browser-verified |
| `(kiosk)/kiosk/office` | none, apply the system | E | built, not yet browser-verified |
| `(kiosk)/kiosk/pair` | none, apply the system | E | built, not yet browser-verified |
| `(kiosk)/kiosk/pen-board` | none, apply the system | E | built, not yet browser-verified |
| `(kiosk)/kiosk/program-day` | KioskDay | E | built, not yet browser-verified |
| `(public)` | none, apply the system | E | built, not yet browser-verified |
| `(public)/book` | none, apply the system | E | built, not yet browser-verified |
| `(public)/invite/[token]` | none, apply the system | E | built, not yet browser-verified |
| `(public)/login` | SignIn | E | built, not yet browser-verified |
| `(public)/offline` | none, apply the system | E | built, not yet browser-verified |
| `(public)/signup` | none, apply the system | E | built, not yet browser-verified |
| `(sitter)/sitter` | Sitter | E | built, not yet browser-verified |

## Needs a decision or a build

Filled in from the agents' reports.

Status words: `built` means finished in code with type, lint and tests passing; `partly` says what is missing; nothing is `verified` until the central browser pass at 390 and 1366 has ticked it.

### Open items

- Weights trend chart and pens "Move cattle": need a view decision (sparkline in the row, or its own view; open the existing move flow?).
- Coop door on the flock page: not shown yet. The coop screen shows it (last stored reading, then live; spec decision 77).
- Carrier risk, hay projection and bale screen are built (spec decisions 74 and 76). Not done: the add-cow form has no TH/PHA/DS selects (set them on the cow's page), and the herd row has no carrier chips.
- Phase 5 built (2026-12-07): portal invoices and stored straws, portal forms, "Build invoice" from a customer or drop-off. Not browser-verified yet.
- Landing page words now come from BrandingConfig (region, headline, summary, location); its metadata is still static.
- Request form's service choice (decision 60) is not built.
- Breeding log rows keep Re-breed, Preg check and Delete; the board's "6 of 9 done" header has no grouping data.
- Eli's open decisions, not ours to make: automatic customer messages, eggs with no flocks, "Bred her" with no bull, selling customer cows, partial-pickup split.
- Test commands must run from `C:\GalaxyFarm` (capital C); a lowercase `c:` shell loads React twice.

## Performance baseline

First Load JS from `next build` (route table), measured on this machine before the foundation change and after it. The before build is the clean HEAD of `redesign/visual-refresh`; the after build is the same tree plus the foundation. Both were built in a scratch worktree, not the working tree.

| Route | Before (size / First Load JS) | After (size / First Load JS) | Change |
| --- | --- | --- | --- |
| `/admin` | 19.1 kB / 272 kB | 17.6 kB / 273 kB | +1 kB |
| `/admin/cattle` | 14.1 kB / 253 kB | 12.8 kB / 255 kB | +2 kB |
| `/admin/cattle/[id]` | 15.3 kB / 289 kB | 15.3 kB / 289 kB | 0 |
| `/admin/log` | 23.8 kB / 257 kB | 23.8 kB / 257 kB | 0 |
| `/admin/customers` | 2.88 kB / 265 kB | 2.88 kB / 265 kB | 0 |
| `/admin/animals` | 2.88 kB / 251 kB | 2.89 kB / 251 kB | 0 |

Shared First Load JS is 104 kB before and after. The rise on `/admin` and `/admin/cattle` is the admin shell (the header's icons and the way-up caret); no package was added, and icons are imported by name from `@phosphor-icons/react/dist/ssr`. No budget is set yet; screen work should say why if it adds more than this per route.

### After the screen work (production build, 2026-12-07)

Shared First Load JS is still 104 kB. The build passes; its one warning (jose using `CompressionStream` in the Edge runtime) is not from this work.

| Route | After foundation | After screens | Change |
| --- | --- | --- | --- |
| `/admin` | 273 kB | 282 kB | +9 kB |
| `/admin/cattle` | 255 kB | 266 kB | +11 kB |
| `/admin/cattle/[id]` | 289 kB | 292 kB | +3 kB |
| `/admin/log` | 257 kB | 274 kB | +17 kB |
| `/admin/customers` | 265 kB | 268 kB | +3 kB |
| `/admin/animals` | 251 kB | 253 kB | +2 kB |

New routes: `/admin/garden` 207 kB, `/admin/settings` 111 kB (was one page, now an index and sub-pages). `/account` 181 kB, `/kiosk` 225 kB, `/sitter` 129 kB, `/breeder` 133 kB have no earlier figure. The Log is the largest rise (the grouped menu with icons and the shared heat and bull pickers); worth a look if a budget is set.

## Screen glyphs for owners

Text glyphs used as controls in screen files. The foundation swapped the shell and shared components only (BackLink, admin-nav, the animal page back arrow, filter panel, species switcher, tag color picker). Matches in prose or code comments (a `›` in a breadcrumb label, a `→` in a comment) are listed where they sit in the file; check each one before replacing.

Owner A (Today, Log, Chores, Calendar): `admin/log/_components/log-flow.tsx` (‹), `admin/log/_components/move-details.tsx` (›), `admin/chores/_components/chores-screen.tsx` (‹ ›), `admin/calendar/_components/calendar-screen.tsx` (‹ ›), `admin/_components/weaning-card.tsx` (→), `admin/layout.tsx` (› in a comment).

Owner B (Animals, cattle health, chickens, pets, horses, GLXY, sitter): `admin/animals/_components/species-glance.tsx` (✚ ⚖ → ♡ ✎, the cattle quick actions), `admin/cattle/candidates/_components/candidates-screen.tsx` (→ ×3), `admin/cattle/ancestors/_components/refresh-all-panel.tsx` (→ ×2), `admin/cattle/ancestors/_components/import-panel.tsx` (→ ×2), `admin/cattle/ancestors/_components/refresh-panel.tsx` (→), `admin/cattle/ancestors/_components/ancestors-screen.tsx` (←), `admin/cattle/pens/_components/pens-screen.tsx` (› ×2), `admin/pets/_components/pet-feeding-panel.tsx` (› ×2), `admin/horses/candidates/_components/horse-candidates-screen.tsx` (→ ×3), `admin/pastures/_components/care-panel.tsx` (›), `admin/glxy/_components/show-string-screen.tsx` (›), `admin/housesitter/_components/wander-panel.tsx` (→ ×2), `admin/housesitter/_components/trips-panel.tsx` (→), `admin/housesitter/_components/sitter-access.tsx` (→), `(kiosk)/kiosk/_components/chore-board.tsx` (✓ › ✓), `(kiosk)/kiosk/housesitter/_components/trip-travel.tsx` (→ ×4), `(kiosk)/kiosk/_components/kiosk-nav.tsx` (←), `(kiosk)/kiosk/pair/page.tsx` (→).

Owner C (Business, breeding, customers, money, feed): `admin/cattle/breeding/_components/pairing-planner.tsx` (↓ →), `admin/customers/[id]/_components/customer-page.tsx` (›), `admin/cattle/feed/_components/cattle-feed-screen.tsx` (› ×4), `admin/feed/_components/feed-screen.tsx` (› ×4), `admin/feed/_components/feed-today.tsx` (› ×2), `admin/feed/_components/feed-shed.tsx` (› ×2), `admin/feed/_components/feed-plan.tsx` (› ×2), `admin/feed/page.tsx` (›), `(breeder)/breeder/_components/bull-picker.tsx` (✓).

Owner D (Farm, garden, settings, equipment): `admin/garden/layout/_components/garden-layout-screen.tsx` (→ ×7), `admin/garden/layout/page.tsx` (→), `admin/garden/plantings/_components/season-plan-panel.tsx` (→ ×4), `admin/garden/plantings/_components/planting-calendar-panel.tsx` (→ ×2), `admin/garden/plantings/_components/garden-planner.tsx` (→ ×2), `admin/garden/plantings/_components/up-next-panel.tsx` (→), `admin/garden/plantings/_components/beds-panel.tsx` (→), `admin/garden/harvest/_components/harvest-log-panel.tsx` (→ ›), `admin/garden/seeds/_components/plants-panel.tsx` (→), `admin/settings/_components/people-screen.tsx` (→ ×2), `admin/farm/page.tsx` (›).

Owner E (sitter, portal, public): `(account)/account/animals/[id]/page.tsx` (‹, a back link on the portal cow page; use the shared way up instead).

Not controls, left alone: `admin/_components/section-strip.tsx`, `admin/_components/search-palette.tsx` and `admin/_components/feeding-plan-editor.tsx` (› in labels and comments), and the glyphs in `admin-nav.tsx` and `back-link.tsx` (comments only).
