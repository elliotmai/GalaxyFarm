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
| Visual 1 Icons: text glyphs to Phosphor | F | todo |
| Visual 2 Animal rows with a face | F, B | todo |
| Visual 3 One status chip system | F | todo |
| Visual 4 Three card weights | F | todo |
| Visual 5 Slimmer one-row phone header | F | todo |
| Visual 6 Numbers as the hero (Business, Reports) | C | todo |
| Visual 7 Motion on the few things that matter | F | todo |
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
| Back path on every non-room page | F | todo |
| Performance: baseline and budgets | F | todo |

## Routes

| Route | Board | Owner | Status |
|---|---|---|---|
| `(account)/account` | PortalHome | E | todo |
| `(account)/account/animals` | PortalCattle | E | todo |
| `(account)/account/animals/[id]` | none, apply the system | E | todo |
| `(account)/account/animals/[id]/edit` | none, apply the system | E | todo |
| `(account)/account/animals/new` | none, apply the system | E | todo |
| `(account)/account/forms` | none, apply the system | E | todo |
| `(account)/account/invoices` | PortalBills (Phase 5) | E | todo |
| `(account)/account/profile` | none, apply the system | E | todo |
| `(account)/account/requests` | none, apply the system | E | todo |
| `(account)/account/requests/new` | PortalAsk | E | todo |
| `(account)/account/shows` | none, apply the system | E | todo |
| `(admin)/admin` | Main | A | todo |
| `(admin)/admin/animals` | Search, AddCow | B | todo |
| `(admin)/admin/breeding` | none, apply the system | C | todo |
| `(admin)/admin/business` | Customers | C | todo |
| `(admin)/admin/calendar` | Calendar | A | todo |
| `(admin)/admin/cattle` | Cattle | B | todo |
| `(admin)/admin/cattle/[id]` | Cow | B | todo |
| `(admin)/admin/cattle/ancestors` | none, apply the system | B | todo |
| `(admin)/admin/cattle/breeding` | Heat, Bull, Mating | C | todo |
| `(admin)/admin/cattle/calving` | Calving, Watch | B | todo |
| `(admin)/admin/cattle/candidates` | none, apply the system | B | todo |
| `(admin)/admin/cattle/catalog` | none, apply the system | B | todo |
| `(admin)/admin/cattle/feed` | none, apply the system | B | todo |
| `(admin)/admin/cattle/group` | Group, RunSheet, Heat | C | todo |
| `(admin)/admin/cattle/health` | Treat, Preg | B | todo |
| `(admin)/admin/cattle/invoices` | Invoice, Money | C | todo |
| `(admin)/admin/cattle/pens` | none, apply the system | B | todo |
| `(admin)/admin/cattle/risks` | none, apply the system | B | todo |
| `(admin)/admin/cattle/roadmap` | none, apply the system | B | todo |
| `(admin)/admin/cattle/sales` | Sale | C | todo |
| `(admin)/admin/cattle/supplies` | Meds, Tank | B | todo |
| `(admin)/admin/cattle/weights` | Weights | B | todo |
| `(admin)/admin/chickens/coop` | none, apply the system | B | todo |
| `(admin)/admin/chickens/eggs` | Eggs | B | todo |
| `(admin)/admin/chickens/flock` | Flock | B | todo |
| `(admin)/admin/chickens/flock/[id]` | none, apply the system | B | todo |
| `(admin)/admin/chickens/headcount` | none, apply the system | B | todo |
| `(admin)/admin/chores` | Chores | A | todo |
| `(admin)/admin/contacts` | none, apply the system | C | todo |
| `(admin)/admin/customers` | Customers, Check | C | todo |
| `(admin)/admin/customers/[id]` | Customer, Pickup, DropOff | C | todo |
| `(admin)/admin/equipment` | Equipment | D | todo |
| `(admin)/admin/equipment/[id]` | none, apply the system | D | todo |
| `(admin)/admin/equipment/candidates` | none, apply the system | D | todo |
| `(admin)/admin/equipment/roadmap` | none, apply the system | D | todo |
| `(admin)/admin/farm` | none, apply the system | D | todo |
| `(admin)/admin/feed` | Feed, Hay | D | todo |
| `(admin)/admin/garden/harvest` | none, apply the system | D | todo |
| `(admin)/admin/garden/layout` | none, apply the system | D | todo |
| `(admin)/admin/garden/plantings` | Garden | D | todo |
| `(admin)/admin/garden/seeds` | none, apply the system | D | todo |
| `(admin)/admin/glxy` | Calf | C | todo |
| `(admin)/admin/glxy/[id]` | none, apply the system | C | todo |
| `(admin)/admin/horses` | none, apply the system | B | todo |
| `(admin)/admin/horses/[id]` | Horse | B | todo |
| `(admin)/admin/horses/breeding` | none, apply the system | B | todo |
| `(admin)/admin/horses/candidates` | none, apply the system | B | todo |
| `(admin)/admin/horses/feeding` | none, apply the system | B | todo |
| `(admin)/admin/horses/pens` | none, apply the system | B | todo |
| `(admin)/admin/horses/roadmap` | none, apply the system | B | todo |
| `(admin)/admin/housesitter` | SitterSetup | A | todo |
| `(admin)/admin/log` | Log | A | todo |
| `(admin)/admin/map` | none, apply the system | D | todo |
| `(admin)/admin/pastures` | Pens | D | todo |
| `(admin)/admin/pets/[id]` | Pet | B | todo |
| `(admin)/admin/pets/cats` | none, apply the system | B | todo |
| `(admin)/admin/pets/cats/care` | none, apply the system | B | todo |
| `(admin)/admin/pets/dogs` | none, apply the system | B | todo |
| `(admin)/admin/pets/dogs/care` | none, apply the system | B | todo |
| `(admin)/admin/pets/reptiles` | none, apply the system | B | todo |
| `(admin)/admin/pets/reptiles/care` | none, apply the system | B | todo |
| `(admin)/admin/reports` | Reports | C | todo |
| `(admin)/admin/requests` | Request, AddCustomer | C | todo |
| `(admin)/admin/settings` | Settings | D | todo |
| `(admin)/admin/settings/trash` | Trash | D | todo |
| `(admin)/admin/supplies` | Supplies | D | todo |
| `(breeder)/breeder` | none, apply the system | E | todo |
| `(breeder)/breeder/link` | none, apply the system | E | todo |
| `(breeder)/breeder/office` | Office | E | todo |
| `(kiosk)/kiosk` | KioskHome | E | todo |
| `(kiosk)/kiosk/calendar` | none, apply the system | E | todo |
| `(kiosk)/kiosk/chores` | KioskChores | E | todo |
| `(kiosk)/kiosk/eggs` | none, apply the system | E | todo |
| `(kiosk)/kiosk/feed-room` | KioskFeed | E | todo |
| `(kiosk)/kiosk/housesitter` | none, apply the system | E | todo |
| `(kiosk)/kiosk/office` | none, apply the system | E | todo |
| `(kiosk)/kiosk/pair` | none, apply the system | E | todo |
| `(kiosk)/kiosk/pen-board` | none, apply the system | E | todo |
| `(kiosk)/kiosk/program-day` | KioskDay | E | todo |
| `(public)` | none, apply the system | E | todo |
| `(public)/book` | none, apply the system | E | todo |
| `(public)/invite/[token]` | none, apply the system | E | todo |
| `(public)/login` | SignIn | E | todo |
| `(public)/offline` | none, apply the system | E | todo |
| `(public)/signup` | none, apply the system | E | todo |
| `(sitter)/sitter` | Sitter | E | todo |

## Needs a decision or a build

Filled in as agents report (storage-due queue, hay projection, carrier risk, and so on).
