# GalaxyFarm use-case test script

Written 2026-12-05 for a Claude Code session in VS Code that opens the live app, runs every use case below in order, and logs pain points and fixes. Business side first (Part A), then the rest of the farm (Parts B to F).

## 0. How to run this script

**Ground rules**
- **Test on dev.** Use the `dev--` branch deploy of the GalaxyFarm Netlify site (the same host as production with `dev--` in front). Never click through on production for anything that writes. Branch deploys are free; production deploys cost 15 credits.
- **Never write to QuickBooks.** GalaxyFarm only builds invoice drafts. Eli types them into QuickBooks by hand. Any QuickBooks MCP use here is read-only.
- **Sign in as Eli (owner/admin).** Use Dad's breeder link (`/breeder`) for the Dad cases, a kiosk pair code for kiosk cases, and a throwaway customer account created through `/signup` for customer cases. Approve that account as Eli, then delete it at the end (Settings, Trash).
- **Two widths for every case:** phone 390x844 and laptop 1366x768. Also 1024x768 landscape for kiosk and office tablet cases.
- **Real data exists** (Neon project `empty-pine-88028893`, snapshot 2026-12-05): 101 contacts, 347 cattle (14 client cattle boarding now, 331 departed client cattle built from QuickBooks history, only 2 active own cattle), 4 breeding groups (2 open), 11 drop-offs (5 not picked up), 599 breeding records (584 with no group, from history), 65 protocol step logs, 20 heats, 87 semen rows (26 with no owner), 1 semen order (the Dec 2 Genesource shipment, already billed), 0 invoice drafts, 4,128 QuickBooks history events, 223 open "To check" review items, 0 sales, 0 halter-breaking enrollments, 0 training logs, 0 show entries, 3 users.
- **Test data you create:** prefix every name with `ZZ Test` (e.g. contact "ZZ Test, Pat", tag "ZZ1") so it can be found and trashed. Do not edit real customers; read them, and copy a pattern onto a ZZ record.
- **Rules from Eli that the app must obey** (check each as you go): every event is tied to a cow; Cystorelin and Lutalyse are steps of the breeding record, not separate things; semen inventory and storage live on a customer's Semen tab; customer names use QuickBooks spelling and sort by last name; ZNT only breeds to the bull the customer names (no seasons, mating plans, genetic goals on the business side); GLXY is halter breaking billed per day; no gold or brass color; no two sidebars; real icon libraries only (no hand-drawn SVG); American spelling; no floating buttons covering info; you can never get stuck on a page; back-to-Hive is top-left of a consistent top bar.
- **Taste checks on every screen:** 44 px touch targets, disabled buttons say why, empty/loading/error states exist, no hard-to-read text, nothing cut off at 390 px.

**What to record for each case.** Copy this block into `docs/test-results-YYYY-MM-DD.md` and fill it in:

```
### <case id> <title>  — PASS | PAIN | BROKEN | MISSING
Width: phone / laptop     Role: <who>
What I did: <steps actually taken>
What happened: <one line>
Pain point: <what was slow, unclear, or a dead end>
Fix: <smallest change> — [done on dev: <commit>] or [needs decision]
```

**Severity.** BROKEN = cannot finish the job. MISSING = the step does not exist in the app. PAIN = finishes, but slowly or confusingly. Fix BROKEN and MISSING small items first; batch everything on `dev`; open one PR per theme into `dev`; release to `main` only in the daily batch. Bring real product choices to Eli as ONE decision card (not one per question).

**Order of work:** A (business) cases A1 to A14 in sequence, because each one creates the data the next one reads. Then B, C, D, E, F.

---

## The business flow in one picture (what each step writes and who reads it)

```
 sign up ──► contact + approval ──► CUSTOMER (Customers tab, QB spelling, last-name order)
    │                                   │ owns
    ▼                                   ▼
 request ("breed N head")        HERD (animals, owner_id; QB history = departed rows)
    │ Eli contacts them                 │ every animal is tied to an owner
    ▼                                   ▼
 BREEDING GROUP (ZNT): drop-off (head, arrival, service, pickup date) ◄── request.group_id
    │ CIDR in day 0 → Lutalyse day 7 → heats days 9-11 → A.I. (bull the customer names)
    │ step logs, heat records, breeding records (per cow, carry group + sire + straw)
    ▼
 SEMEN: order (Genesource, per-straw price, shipping split) → tank row (owner_contact_id)
    │ straw drawn at A.I.; stored per owner; storage billed per half-year
    ▼
 PICKUP (drop-off.picked_up_on) ──► INVOICE DRAFT (stay days inclusive, A.I., Cystorelin, Lutalyse,
                                         CIDR, semen + shipping share, storage, blank discount line)
    ▼
 Eli types it into QuickBooks → writes the QB invoice number back on the draft (status entered)
    ▼
 Customer page "Invoices" tab + portal Invoices page read it; QB history import keeps old invoices
```

---

# PART A. Business side (ZNT breeding, customers, semen, invoices, GLXY)

Actors: **Eli** (admin, phone and laptop), **Dad** (breeder link, tablet, runs the ZNT work in the barn), **Customer** (portal), **Office tablet** (kiosk board).

### A1. Customer signs up and Eli approves (Customer, then Eli; phone)
Start: `/signup` (signed out). Steps: 1) create an account with name, email, phone, farm name; 2) land on the waiting-for-approval state; 3) sign in as Eli, find the approval prompt (Today or Business or Requests, whichever the app uses); 4) approve; 5) sign in as the customer again.
Expected: a contact exists in QuickBooks spelling "Last, First", sorted by last name on Customers; customer sees an empty herd and a way to add animals and request breeding.
Data checks: `users` row linked to a `contacts` row; no duplicate contact if one with the same name or phone exists (it should match, not duplicate). Edge cases: customer's name already exists from QuickBooks import (spelling differs, e.g. Sponelli vs Spinelli); phone-only signup; two family members on one farm; denied signup; approval notification reaches Eli (ntfy/in-app).

### A2. Add a customer by hand (Eli; phone and laptop)
Start: Business, Customers tab. Steps: 1) look for "Add a customer"; 2) add "ZZ Test, Pat" with phone and email; 3) confirm the new customer opens on its own page.
Known gap to confirm: "Add a customer" currently sends Eli to People in Settings, a different place from the list he came from. Check if the new customer lands back in Customers in the right sorted place. Edge: duplicate name; business name vs person name; QuickBooks "Company, Person" display names; customer with no phone.

### A3. Customers list: find anyone fast (Eli; phone)
Start: Business, Customers. Steps: 1) scroll the list (A to Z by last name); 2) search "waller", then a tag like "green 75", then a phone number; 3) filter (boarding now / owes / has to-check items, whatever filters exist); 4) open a customer.
Expected: results in under a second, right spelling, count shown. Edge: 101 contacts at 390 px; last-name ties; names with suffixes (Jr), "Mc"/"Mac"; contacts with no animals (many are QuickBooks-only people).

### A4. Customer page: the whole picture in one place (Eli; phone and laptop)
Start: any customer with history (pick one with an open drop-off and one departed-only). Steps: read the status strip; read the herd (here / at home / went home); open each tab: Visits, Breeding, Health, Invoices, To check, Notes; tap an animal.
Expected: every animal is attached to this owner; QuickBooks-imported entries are visibly marked (dashed dot, invoice number) and uncertain ones say Check. **Eli's rule: semen storage and inventory live on a customer Semen tab. There is no Semen tab today; confirm and log as MISSING** (inventory is only on the Business "Tanks" tab, filtered by `owner_contact_id`, and 26 tank rows have no owner at all). Also check: does the page show the next action ("pickup due Dec 12", "invoice not built")? Does it link to the group they are in? Can Eli call or text from it (tel: and sms: links)? Can he add a note, an animal, a drop-off, a request from here without leaving?
Edge: customer with 80+ animals; customer whose cows have two tags (second tag shown split); animal with no color (QuickBooks-built); owner of a calf at side.

### A5. Settle the "To check" items (Eli; laptop, then phone)
Start: a customer with open review items (223 open overall). Steps: open To check; read the verbatim invoice text and the source invoice number; choose Mark settled; confirm the item leaves the list but is not deleted; try to fix the underlying animal or event instead of only settling.
Expected: settling never silently changes herd data; there is a way to correct the thing (merge two tags, rename, assign an event to a cow), not just dismiss. Pain-point hunt: is there a global To-check queue across customers, or must Eli open 100 customers? (Log as MISSING if there is no queue, with count badge on Customers.) Edge: tag pairs like 502 and 502C (same animal, trailing letter is a suffix); 253 vs 2253 (stay separate).

### A6. A customer asks for breeding (Customer, then Eli; phone)
Start: portal `/account/requests/new` as the ZZ customer. Steps: 1) request "breed 4 head, preferred date, notes, bull I want"; 2) as Eli open Requests; 3) mark Contacted (log call/text with note); 4) decide: Accept into a group / Decline with reply; 5) back as the customer, see status and Eli's reply.
Expected: a request names the bull the customer wants (ZNT breeds only to the named bull) and head count; Accepting attaches it to a group (`service_requests.group_id`) and creates or updates the owner's drop-off in that group in the same tap; customer's portal shows the new status. Data checks: only 1 request exists today (declined), so this path is barely exercised: expect gaps. Edge: no group is open; request for a date between groups; customer brings more head than asked (one extra off the trailer counts); decline reason; duplicate requests; the 10-day "to contact" nudge.

### A7. Create a breeding group (Eli; laptop, then phone)
Start: Business, ZNT tab, "New group". Steps: 1) name it (month name), set CIDR-in day 0, farm's own cows optional; 2) check the phase timeline (day 0 CIDR in, day 7 Lutalyse and CIDR out, days 9 to 11 heat watch and breed); 3) open Today, Heats, Owners and cattle tabs.
Expected: the group's dates drive Today's "what to do now" list and the calendar. Edge: two open groups at once (2 are open now); group with no cows yet; back-dating; closing a group (`closedOn`) and what then happens to unpicked-up cows and undrafted invoices; closed groups reachable for history.

### A8. Drop-off: owner brings cattle (Eli or Dad; phone at the trailer)
Start: group, Owners and cattle, "Add owner and cattle". Steps: 1) pick the customer (or add new, "ZZ Test, Pat"); 2) head count expected (e.g. 5), arrival date, pickup date, service (full / own CIDR / own CIDR + Lutalyse / on-site); 3) add each cow by tag color + number (tap color, type 75), mark "calf at side" pairs; 4) tag-later for an unidentified cow; 5) set which bull per cow (the bull the customer names) and where the straw comes from (order / owner's own / our stock); 6) mark "Dropped off".
Expected: each cow becomes or reuses an animal tied to the owner with status boarding; tag-later cows show as unidentified head; the group's Today list excludes protocol steps the owner does themselves; the calf is never caught for a heat or breeding. Edge: cow already on file from QuickBooks history (must reuse, not duplicate; tag suffix rule); wrong tag color; same tag number for two owners (per-herd uniqueness); owner brings fewer than said; add a cow after the group started.

### A9. Run the protocol day by day (Dad on tablet, Eli on phone)
Start: Today panel of the group on each device. Steps by day: day 0 tick "CIDR in" for the group or cow by cow; day 7 "Lutalyse + CIDR out"; day 9 to 11 log heats (Heats tab, intensity, time seen) and "Mark bred" with bull and straw; note a cow that is not in heat; copy the heat sheet text ("Copy heats") for Dad.
Expected: step logs are per cow (every event tied to a cow); Cystorelin and Lutalyse show as steps of the breeding record, not extra tasks; Dad and Eli see the same list instantly after a tick (no stale screen); owner-done steps are skipped. Data checks: a "Mark bred" writes one `breeding_records` row carrying group, sire, straw, method AI, and draws a straw from the tank (count cannot go below 0). Edge: bred twice in one window; wrong bull entered (undo path); straw count zero (clear refusal and a path to fix); offline in the barn (does it queue and sync); Dad uses his breeder link with no password; two people tick the same cow.

### A10. Semen: order, receive, store, use (Eli; laptop)
Start: Business, Tanks tab, Orders. Steps: 1) enter an order: vendor Genesource, each straw line with bull, owner (or "ours"), price; shipping total; 2) confirm shipping splits per straw (cents add up exactly); 3) receive: tank rows are created or topped up with the right owner, tank/canister/cane; 4) use a straw in A9 and watch count drop; 5) look at storage: $1.50 per straw per half-year (Apr 16 to Oct 15, Oct 16 to Apr 15).
Expected: one place to see "whose straws are where", per owner; low-stock alert only where a threshold is set; an owner's leftover straws roll into storage billing. Known gaps to confirm: 26 tank rows have no owner; order entry is manual (emails cannot be connected); no per-customer Semen tab; no "received" step separating ordered from in the tank; unclear if an order line becomes a tank row automatically. Edge: bull not in the catalog (name-only sire is allowed); customer's own straws shipped in (price blank, still stored); straws moved between owners; straw transferred or sold back; half-year boundary dates.

### A11. Pickup (Eli; phone)
Start: group Today or Owners and cattle. Steps: 1) tap "Picked up" for an owner (all or some cows); 2) confirm date; 3) see cows leave status boarding and become "went home"; 4) see the owner flagged "invoice ready to build".
Expected: pickup of part of the drop-off works; yardage later counts arrival and pickup day inclusive; calf at side leaves with the dam. Edge: pickup earlier or later than planned; a cow stays (not bred, rebreed next group, moves to the next drop-off); cow died or was sold (health/sale record, status change, billing effect).

### A12. Build, edit and hand over the invoice draft (Eli; laptop)
Start: group, owner card, "Build invoice" (also Business, ZNT, Invoices). Steps: 1) build for the ZZ owner after A8 to A11; 2) check lines against QuickBooks item names and prices: yardage days x rate, A.I. count, Cystorelin (= CIDRs in + A.I.s), Lutalyse, CIDR, semen at Genesource price plus prorated shipping, Semen Storage, blank discount line; 3) edit a line, add a custom line; 4) mark Ready; 5) read it as plain text ("Copy as text") and compare to a past real QuickBooks invoice for a similar stay (read-only, QuickBooks MCP search); 6) after typing into QuickBooks, enter the invoice number and mark Entered.
Expected: the draft totals match what Eli would have typed; a straw is never billed twice (second build leaves it out); rebuilding after more events replaces or updates the draft, not a second draft; the customer page Invoices tab shows the draft and the history together. Known data: December groups have no pre-built drafts (cattle still boarding). Edge: owner with two drop-offs in one group; mid-group pickup; discounts by hand (long stay, loyal customer); own-CIDR service (fewer lines); on-site service (no yardage); storage-only invoice for an owner with straws and no cattle on the place (is there any way to build it? log MISSING if not).

### A13. Billing queue and money overview (Eli; laptop)
Start: Business, ZNT, Invoices. Steps: list all drafts by status; open the oldest; see total outstanding in drafts; find "who still needs an invoice" (picked up but no draft).
Expected: a single list of "owners with cattle picked up and no invoice" plus "storage due". Log MISSING if absent. Edge: drafts for closed groups; draft marked entered with no number.

### A14. GLXY halter breaking and show prep (Eli, owner; phone, barn kiosk)
Start: Business, GLXY tab; `/kiosk/program-day` (currently a placeholder). Steps: 1) enroll a ZZ calf (owner, package, start day); 2) log a day's routine items (halter on, rinse, brush, tie, Revive, walk) from the barn kiosk; 3) add a progress note and a photo; 4) log a show entry and result; 5) see the per-day bill (feed + service by package) and an invoice draft; 6) the owner opens `/account/shows` and sees notes, photos and results.
Expected: billed per day; owners see everything. Known gaps: 0 enrollments, 0 training logs and 0 show entries exist, so this path is untested; the barn day grid at `/kiosk/program-day` is live (step-by-calf, writes training logs), so test it for real; no GLXY invoice draft builder confirmed. Edge: enrollment shares a pen with non-show cattle; pause days (sick, away); owner hauls to the show.

### A15. Dad's breeder view and the office tablet (Dad; tablet landscape)
Start: `/breeder` via link, and `/kiosk/office`. Steps: see the running group, today's tasks, whiteboard notes, tank; tick a step; add a whiteboard note; open the tank list and find a straw by bull name.
Expected: fits one screen at 1024x768, taps only, no typing needed for the daily work; Dad cannot see customer money. Edge: link rotated (old link stops working); two tablets open; offline.

### A16. Portal: what the customer sees (Customer; phone)
Start: `/account` as the ZZ customer. Steps: Animals (their herd, ear tag split display, add/edit an animal), Requests, Forms, Invoices, Shows, Profile.
Expected: customer sees only their own animals; their cows' progress during a group (dropped off, CIDR in, bred on date to bull, pickup date), their invoice once it is entered, their stored straws count. **Code check: `/account/invoices` and `/account/forms` render a placeholder page, so the customer sees no invoices at all.** Log as MISSING. Other gaps to confirm:  Is there any customer-facing status for a cow in a group? Is there a message or notification when cows are bred or ready for pickup? Can a customer upload a registration paper or a health form?

---
# PART B. Cattle herd, health and sales (Eli, Dad, household; phone first)

Entry: bar Animals, then a herd card, then Cattle. Routes to know: `/admin/cattle` (herd), `/admin/cattle/[id]`, `/pens`, `/weights`, `/health`, `/calving`, `/feed`, `/sales`, `/breeding`, `/ancestors`, `/catalog`, `/candidates`, `/risks`, `/roadmap`, `/supplies`.

### B1. Find a cow in five seconds (any household member; phone)
Steps: Animals, open Cattle; search "75", "green 75", a name, a registration number; filter own vs customer cattle; open the cow. Expected: customer cattle read "Waller 52" (owner last name + tag), own cattle read Name + Tag; split second tags shown; result count; no two FABs. Edge: same number across owners; departed cattle hidden by default but findable.

### B2. Add an animal (Eli; phone, in the pen)
Steps: add own cow with tag color + number, sex, DOB estimate, breed, photo; add a customer cow from a customer page; add a calf at side; add with "tag later". Expected: a cow can be saved with the minimum (owner + one identifier); every animal has an owner (own farm counts as an owner). Edge: duplicate tag within a herd (must refuse with a clear reason); ownership change when we buy or sell (ownership_changes row).

### B3. Log an event on one cow or several (Eli, sitter; phone)
Start: the Log button in the top bar. Steps: weigh, treat (med from the fridge, dose, withdrawal date), vaccinate, heat seen, note, photo, move pen; do it for three cows at once. Expected: every event is tied to a cow; the med fridge count drops; a withdrawal date appears on the cow and in sales checks. Edge: wrong cow selected (edit/undo); unknown med; offline in the pasture.

### B4. Pens and groups (Eli, sitter)
Start: `/admin/cattle/pens`. Steps: see who is in which pen with counts; move a group; add customer cattle to a pen when they arrive from a drop-off. Expected: feeding plans follow the pen; customer cattle in pens are counted and named in feed pages (PR #122). Edge: cow in two pens; empty pen; pen with show calves who eat their own mixes.

### B5. Health and the medicine fridge (Eli)
Steps: `/admin/cattle/health` list of due items; open the med fridge in Tanks, add a product, lot, expiry, low threshold; use it in B3. Expected: expiring/low alerts on Today. Edge: product used on customer cattle (bill it? the invoice builder only knows CIDR/Lutalyse/Cystorelin; log any other billable treatment as a gap).

### B6. Weights, weaning, growth (Eli)
Steps: `/weights` add weights for a pen; see gain per day; weaning watch. Expected: bulk entry by pen in one screen. Edge: scale unavailable (estimate flag).

### B7. Calving (Eli, Dad, sitter at night; phone)
Steps: `/calving` watch list (window opens 14 days before due, closes 14 after; confirmed-open ends the watch); log a birth: dam, sex, tag, weight, assistance, vigor; attach the calf to the dam as "at side". Expected: calf is a new animal tied to the dam and the owner; for a customer cow the owner is told. Edge: twins; stillborn; dead dam; calf of a customer's cow born at our place (billing event? log as gap if no line exists); preg-check open result.

### B8. Preg checks and rebreeding (Eli)
Steps: log blood/palpation/ultrasound result per cow; open cows flow to the next group's drop-off. Expected: open cow of a customer gets surfaced in that customer's page ("open, rebreed?"). Edge: recheck status; own cows as well as customer cows.

### B9. Our own breeding decisions (Eli; laptop)
Steps: `/breeding` planner ranks sires for an own cow (rules: block/flag per Eli); `/ancestors`, `/catalog` (registry search, search-as-you-type), `/candidates` (purchase candidates), `/risks`. Expected: this is the farm's own herd only and never mixes into the ZNT business flow (no seasons or mating plans for customers). Edge: data gaps (missing pedigree), name-only sires.

### B10. Sales and processing (Eli)
Steps: `/sales` record a registered heifer sale to a contact (price, date, transport notes, commission), a sale-barn cull, a butcher/processing record, meat sale. Expected: the animal leaves status active, buyer gets a contact, income lands in a profit view (profit-and-loss). 0 sales exist today, so expect empty states and untested forms. Edge: partial payment; a customer buys one of our show calves (does GLXY or the portal learn of it?).

### B11. Feeding plans for cattle (Eli)
Steps: `/admin/cattle/feed` open a plan per group (rounds, cubes, salt, extra, show mixes), frequency and time of day; see the plan appear on Today chores and the feed-room kiosk (C3). Expected: one feeding per part of the day on chore lists; pens page lists customer cattle. Edge: plan with no animals; seasonal change; hay when the field starts producing.

---

# PART C. Farm operations (Eli, household, sitters; phone, laptop, kiosks)

### C1. Today screen (Eli, household; phone)
Start: bar Today. Steps: read what is due (chores, feeding, calving watch, running group, to-contact requests, low supplies, weather); tick a chore; open each card. Expected: a running breeding group shows here only while running; nothing links to a dead end. Edge: empty farm day; many items; stale data after resume (should refresh).

### C2. Chores (Eli assigns; household, sitter ticks)
Start: `/admin/chores`, `/kiosk/chores`. Steps: add a repeating chore (daily/weekly/monthly), a one-off for a person, a place; pause it; tick it on the kiosk; check that the Brain connector shows the same list. Expected: ticks sync across phone, kiosk, and Hive. Edge: chore tied to a pen/zone; deleted chore; two people tick together.

### C3. Feed-room kiosk (any feeder; landscape tablet)
Start: `/kiosk/feed-room`. Steps: see rations, mixes, amounts, frequency, locations; tick each; see the same ticks in Today chores. Expected: no typing needed; PIN/pairing works (`/kiosk/pair`). Edge: plan changed mid-day; sitter mode.

### C4. Housesitter / sitter mode (sitter; phone)
Start: `/sitter` and `/kiosk/housesitter`, admin `/admin/housesitter`. Steps: Eli sets dates and what sitter sees; sitter signs in, sees one tabbed place (chores, feed, animals needing care, pets, emergency contacts, vet); ticks tasks; reports a problem. Expected: sitter cannot see money, customers, or settings. Edge: access expires at the end date; sitter on a kiosk.

### C5. Calendar (Eli, household; kiosk)
Start: `/admin/calendar`, `/kiosk/calendar`. Steps: see calving windows, group dates, pickups, chores due, vet and farrier, shows; add an event; check the kiosk shows the same. Expected: breeding-group dates and pickup dates appear automatically; Hive calendar link behaves. Edge: past events; all-day.

### C6. Pastures, water and the map (Eli)
Start: `/admin/farm`, `/pastures`, `/map`. Steps: draw/see zones, assign herds to pastures, water sources, care logs (reseed rye), see herd location on the map. Expected: new field = a card, not new nav. Edge: no rotation (spare space is zero).

### C7. Hay field and equipment (Eli)
Start: `/admin/equipment`, `/equipment/[id]`, roadmap, candidates. Steps: add a tractor, log hours/fuel/maintenance, set maintenance rules and see due dates on Today. Hay: confirm whether any hay-field or bale-count flow exists (Eli plans own cut and bale, rounds and squares, used for feed supply). Code check: there is no hay module or field entity. Hay is only a feed-type row plus an office-screen +/- counter that writes a purchase row with no cost. Log MISSING for a Hay screen (own cut and bale, rounds vs squares) and a bale-to-supplies link.

### C8. Supplies and feed purchases (Eli)
Start: `/admin/supplies`, `/admin/feed`. Steps: add a purchase (feed, fencing, meds), see stock, usage, cost per head per day, reorder alerts. Expected: costs feed profit and per-owner boarding cost thinking. Edge: bulk purchase split across herds.

### C9. Reports and money (Eli; laptop)
Start: `/admin/reports`. Steps: herd, breeding success, costs, sales profit, customer revenue; export CSV. Expected: numbers agree with Customers and Invoices. QuickBooks stays the books; GalaxyFarm shows drafts only.

### C10. Log and trash (Eli)
Start: `/admin/log`, Settings, Trash. Steps: find who changed what; restore a deleted record. Expected: deletions are soft with a reason and restorable.

---

# PART D. Poultry, horses, pets, garden

### D1. Eggs (household; kiosk and phone)
Start: `/kiosk/eggs`, `/admin/chickens/eggs`. Steps: log eggs collected, sold, given, eaten, sent to the kitchen (Hive KitchenHub link). Expected: layer coop flock count, free-feed gravity feeder = a "check feeder" chore, not a ration. Edge: broken eggs; no collection day.

### D2. Flocks, coop and RFID (Eli)
Start: `/chickens/flock`, `/coop`, `/headcount`. Steps: add a flock (layers, meat batch), headcount adjustment (loss/add), coop readers show reads (Hive schema `coop`). Expected: Meat birds as batches with processor dates. Edge: roosters flock split.

### D3. Horses (Eli; family)
Start: `/admin/horses`. Steps: add a horse, feeding plan (`/feeding`), pens, farrier/vet schedule, breeding page, roadmap. Expected: same event rules as cattle (every event tied to an animal).

### D4. Pets (household, sitter)
Start: `/admin/pets` cats, dogs, reptiles with care guides. Expected: sitter sees care guides and feeding; vet records.

### D5. Garden (Eli, household)
Start: `/admin/garden/layout|plantings|seeds|harvest`. Steps: place beds, plan plantings (Ideas vs Plan don't repeat), seed box grouped by crop with search, log harvest, preserve. Expected: harvest ties to the kitchen. Edge: succession plantings; frost watch.

---

# PART E0. Known code-level gaps (from reading the code, confirm each in the app)

- `/admin/horses/pens`, `/feeding`, `/breeding` render an empty shell; only the horse roadmap is live.
- `/account/invoices` and `/account/forms` are placeholders.
- Two breeding screens (`/admin/breeding` plan matings, `/admin/cattle/breeding` log) and two customer screens (`/admin/customers`, `/admin/requests`) under different rooms; decide the owner of each.
- Feed plans are edited in both `/admin/feed` and `/admin/cattle/feed`; eggs are entered in four places.
- `/admin/chores`, `/admin/housesitter`, `/admin/supplies`, `/admin/map`, `/admin/breeding` are reachable only by URL or via another section; confirm each has a visible way in.
- `fertilityTests` is stored but no screen shows it.
- Hay delivery comment promises a bill later on the Feed screen; not built.
- `lib/reports.ts` still says supply spend, egg trends and equipment cost await modules that now exist.
- Two chore tick paths (client `toggleChore`, server `tickChore`) write the same table; test a tick from phone, kiosk and Hive together.
- Cattle death and sale: "Died/Sold" is only a status in the animal editor; sales, status and ownership change are three unlinked records, and Log has no sale, death or fertility-test kind. Test B10 by selling a ZZ cow and checking all three.
- Horses have no health, farrier, dental, vet or weight entry point; the "turned out" fact links to the empty pens shell.
- Chickens and quail have no way to record flock health or treatment.
- Pens page is read-only; pen moves happen in three places (Log, herd screen, kiosk Pen Board).
- Feed types and feed purchases are written from two forms each; "Tank and fridge" and Supplies overlap, with nav labels "Semen tank", "Tanks" and "Feed & supplies".
- Breeding is split: Plan matings (`/admin/breeding`) under Cattle, Breeding log (`/admin/cattle/breeding`) under Business, group screen writes heats and breedings too.
- README says Program Day is a placeholder; it is live.

---

# PART E. Cross-cutting checks (run on every part)

- **Navigation:** bar is Today, Animals, Farm, Business and never changes; every page has an Up link; sheets close; kiosk Home sits in the same corner; no page is only reachable by URL (the `nav-reachability` test lists routes).
- **Top bar:** back-to-Hive top-left, consistent with the other Hive apps; no second sidebar when framed inside Hive.
- **Speed:** opens instantly on the saved last screen and refreshes on resume; no flash of login inside Hive; offline banner and queued writes.
- **Roles:** admin, breeder (Dad), customer, sitter, kiosk each see only theirs. Try URL-guessing across roles.
- **Visual:** no gold/brass; real icons only; American spelling; touch targets; screenshot at 390, 1024 landscape, 1366.
- **Naming:** customer names in QuickBooks spelling, ordered by last name in every picker (People merge select is known not to be reordered yet).

---

# PART F. Cross-flow integrity checks (data, run last with SQL read-only on Neon project `empty-pine-88028893`)

1. Every client animal has an owner; every event row (`breeding_records.dam_id`, `heat_records.animal_id`, `protocol_step_logs.animal_id`, `health_records`, `weight_records`, `herd_history_events` where an animal is expected) points at a real animal. Known: 584 of 599 breeding records have no group (history), so check they still surface on the owner's Breeding tab.
2. Every `group_drop_offs.animal_ids` animal is owned by `owner_id` and has status boarding until `picked_up_on` is set.
3. Every semen row has an owner or is marked ours (26 have none: decide and fix).
4. A straw is billed once: `semen_orders.lines` vs `invoice_drafts.lines`.
5. No duplicate contacts by QuickBooks name; all names match `qb_customer_links`.
6. `service_requests` accepted into a group have `group_id` and a drop-off.
7. Review queue: 223 open items, list by customer, count settled after A5.

---

# PRIORITY ORDER FOR FIXES (draft, to be re-ranked by what the run finds)

1. Customer Semen tab (Eli's rule, missing) plus owner on every tank row.
2. Request to group to drop-off in one tap; customer sees the status.
3. "Needs an invoice" and "storage due" queue; storage-only invoice path.
4. Global To-check queue with badge on Customers.
5. Add a customer inside Customers, not through People; reorder customer pickers by last name.
6. GLXY barn day kiosk and per-day billing draft.
7. Hay screen and bale-to-supplies link.
8. Customer-facing progress for cows in a group (dropped off, CIDR, bred, pickup date).

**One product choice to bring to Eli (decision card after the run):** whether GalaxyFarm should also build the customer-facing text/email "your cows are bred to X" automatically, or leave customer messaging by hand.
