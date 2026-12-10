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

**Order of work:** A (business) cases A1 to A14 in sequence, because each one creates the data the next one reads. Then B (animals), C (farm operations), D (poultry, garden, Hive), E (cross-cutting), F (data integrity).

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
Expected: a single list of "owners with cattle picked up and no invoice". There is no "storage due" list: storage is not a due concept. Log MISSING if absent. Edge: drafts for closed groups; draft marked entered with no number.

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
# PART B. Animals: cattle herd, health, calving, sales

Entry: bar Animals, then a herd card. Routes: `/admin/animals`, `/admin/cattle` (+ `/[id]`, `/pens`, `/weights`, `/health`, `/calving`, `/feed`, `/sales`, `/breeding`, `/ancestors`, `/catalog`, `/candidates`, `/risks`, `/roadmap`, `/supplies`). Every case: Role = Eli unless said. Every event must tie to a cow and appear on that cow's page.

### B1. Find any animal in five seconds (Eli, household; phone)
1) Animals, open Cattle. 2) Search: "75", "green 75", a name, a registration number, an owner last name. 3) Filter own vs customer cattle, status (here, boarding, departed), pen. 4) Open the result. Expected: customer cattle read "Waller 52" (owner last name + tag), own cattle read Name + Tag; second tags split; count shown; one add button, not two floating ones. Edge: same number across owners; departed (QuickBooks-built) cattle hidden by default but searchable; accents and case; empty result says what to try.

### B2. Add an animal (Eli; phone, in the pen)
1) Add an own cow with tag color + number, sex, DOB (estimate flag), breed, photo. 2) Add a customer cow from the customer page. 3) Add a calf at side. 4) Add with "tag later". 5) Save with the minimum. Expected: saved with owner + one identifier; own farm counts as an owner; every animal has an owner. Edge: duplicate tag inside one herd refused with a reason; same number in two herds allowed; wrong color fixed in two taps; species picker remembers last species; ownership change when we buy or sell writes an ownership_changes row.

### B3. Animal page: everything about one cow (Eli; phone and laptop)
Open an own cow with history and a customer cow. Walk every tab: overview, breeding, calving, health, weights, feed, finance, notes, photos, pedigree. Expected: each tab shows rows from the right table and each has a next action ("log a weight"). Check the edit form (status select, ownership), photos upload and display, notes, "Breeding screen" link. Edge: cow with no data on a tab (empty state with a button); cow with 50+ records; deceased cow.

### B4. Log anything, for one cow or several (Eli, household, sitter; phone)
Start: Log button in the top bar and "Log for this animal". Run each kind: treatment (med, lot, dose, withdrawal), weight, feeding, calving, heat/breeding, move, eggs, supplies, note/photo. Do one for three cows at once. Expected: fewest taps; saved record appears on the cow page and Today; medicine fridge count drops; withdrawal end shows on the cow. Edge: wrong cow (edit or undo); unknown medicine; offline in the pasture (queues, then syncs); Log treatment only allows active cattle (what about a boarding customer cow? log it); no Log kind for sale, death or fertility test (MISSING; log it).

### B5. Pens and moves (Eli, sitter, kiosk)
1) `/admin/cattle/pens` read pen occupancy and the feed plan on each pen. 2) Move a group from the herd screen. 3) Move one cow in Log. 4) Move one cow on the kiosk Pen Board (`/kiosk/pen-board`). Expected: all three paths agree and the other two screens update at once; customer cattle count in pens; pens page is read-only today (PAIN: moves live in three places). Edge: cow in two pens; empty pen; show calves in a pen with non-show heifers but a different mix.

### B6. Health and the medicine fridge (Eli)
1) `/admin/cattle/health` see due items. 2) Add a treatment with lot and dose; confirm the fridge decrements. 3) Open Tank and fridge, Medicine fridge tab: add a product, lot, expiry, low threshold. 4) Try to sell the cow under withdrawal (B11). Expected: calendar shows withdrawal ends and boosters; low and expiring alerts show on Today. Edge: product used on a customer cow (is it billable? the invoice builder only knows CIDR, Lutalyse, Cystorelin; log any other billable treatment as a gap); expired lot selected; dose larger than the stock.

### B7. Weights and growth (Eli)
1) `/admin/cattle/weights`: enter weights for a whole pen. 2) See gain per day and the growth chart. 3) Weaning watch. Expected: bulk entry in one screen, not one cow at a time. Edge: scale unavailable (estimated flag); weight lower than last time (confirm prompt); show calves vs herd comparison.

### B8. Calving (Eli, Dad, sitter at night; phone)
1) `/admin/cattle/calving` watch list (window opens 14 days before due, closes 14 after; a confirmed-open check ends the watch). 2) Record a birth: dam, date, sex, birth weight, assistance, vigor, notes. 3) Confirm the calf animal is created and tied to the dam and owner, first weight written. 4) Dashboard calving card. Expected: a customer cow's calf belongs to that customer; owner told. Edge: twins; stillborn; dam died; calf born at our place from a customer cow (is there a billing line? log gap); `?dam=` deep link works from the animal page.

### B9. Preg checks and rebreeding (Eli)
1) Log a preg check per cow (blood, palpation, ultrasound, visual; result bred/open/recheck). 2) See open cows. 3) Follow an open customer cow to "rebreed in the next group". Expected: the customer page flags open cows; preg result ends or extends the calving watch. Edge: recheck; own cows vs customer cows; cow bred twice.

### B10. Our own breeding decisions (Eli; laptop)
1) `/admin/breeding` Plan matings (own cows only). 2) `/admin/cattle/breeding` Breeding log. 3) `/ancestors`, `/catalog` registry search (search as you type, name and registration), `/candidates`, `/risks`, `/roadmap`. Expected: own herd only, never mixed into the ZNT customer flow; planner follows Eli's block/flag rules; sire ranking explains itself. PAIN to check: two breeding screens in two rooms. Edge: missing pedigree data; name-only sires; inbreeding flag.

### B11. Sell, process, buy (Eli)
1) `/admin/cattle/sales`: record a sale (registered heifer to a contact: price, date, transport, commission), a sale-barn cull, a processing record (live weight, cuts, cost), an acquisition. 2) Confirm the animal's status changes and an ownership change is written. 3) Check Money (Reports) profit. Expected: one action does all three (sale, status, ownership) or the screen says what is left to do. Today they are unlinked (PAIN/MISSING). 0 sales exist, so forms are untested. Edge: withdrawal warning; partial payment; buyer is a customer; sell a customer's cow (should be blocked or ask).

### B12. Cattle feeding plans (Eli)
1) `/admin/cattle/feed` and `/admin/feed` (Plan view): create a plan for a pen: rounds, cubes, salt, extra feed, show mixes; set frequency and times of day. 2) Confirm the plan drives Today chores, the feed-room kiosk, calendar run-out dates and sitter view. Expected: one feeding per part of day on chore lists; cows once a day, bulls once or twice, show cattle twice on their own mixes. PAIN: two screens edit the same plans; two forms create feed types. Edge: plan with no animals; seasonal change; hay once the field produces.

### B13. Horses (Eli, family)
1) `/admin/horses`: add a horse. 2) Open its page: move, note. 3) Try health, farrier, dental, vet visit, weight (no entry point: MISSING). 4) `/horses/pens`, `/feeding`, `/breeding`: empty shells. 5) Roadmap and candidates. Expected: same rule as cattle, every event tied to an animal; horse feeding plans live in Feed. Edge: riding vs working horses; the "turned out" fact links to an empty shell.

### B14. Pets (household, sitter)
1) `/admin/pets` dogs, cats, reptiles. 2) Pet page: vaccination, medicine, deworming, vet exam, ration, move, note. 3) Care pages (care guide per species). Expected: sitter sees care guide, feeding and petHealth only. Edge: pet on a medicine schedule; pet away.

---

# PART C. Farm room and daily operations

### C1. Today (Eli, household; phone, every morning)
Start: bar Today. Read chores, feeding, calving watch, weaning, running group card, requests to contact, low supplies, weather, "needs you", office notes. Tick a chore. Open every card. Expected: opens instantly on the saved screen, refreshes on resume; a running group shows only while running; no dead links. Edge: quiet day; busy day; offline; two people ticking.

### C2. Chores (Eli sets, household and sitter tick)
1) `/admin/chores` (reached through Settings, Chores and feeding: confirm it is findable). 2) Add a repeating chore (daily, weekly, monthly), a one-off for a person, tied to a place. 3) Pause, edit, delete. 4) Use templates. 5) Tick on phone, the kiosk (`/kiosk/chores`) and Hive at the same time. Expected: one list everywhere; feeding chores are derived from feeding plans, not typed. Edge: two tick paths (client and server) writing one table; deleted chore; chore for a place that was removed.

### C3. Feed-room kiosk (any feeder; landscape tablet)
`/kiosk/feed-room`. See rations, mixes, amounts, frequency, locations; tick each; ticks show in Today chores. Expected: read-only except ticks; big targets; no typing. Edge: plan edited mid-day; no plans; PIN lock.

### C4. Pair and manage kiosks (Eli; laptop and a tablet)
1) Settings, devices: create a pair code. 2) On the tablet open `/kiosk/pair`, enter it; lock the device to one board. 3) Switch boards; revoke the device. 4) Eight boards: pen board, calendar, chores, eggs, feed room, barn day, housesitter, office. Expected: a locked device redirects to its board and cannot reach admin; a revoked device stops working at once. Edge: expired code; PIN entry; two devices on one board.

### C5. Sitter and housesitter (Eli sets up; sitter; phone and kiosk)
1) `/admin/housesitter` (Settings, Sitter): build the care guide, trips (dates), invite a sitter with a window. 2) Sitter signs in at `/sitter`: one tabbed place (chores, feed, animals, pets, eggs, guide, contacts). 3) Tick chores. 4) Guide as PDF and on the kiosk. Expected: sitter sees no money, customers, cattle health or settings; access ends at the window end. Edge: sitter invited with a wrong email; trip spanning a calving window (should warn); three copies of the guide stay in step.

### C6. Calendar (Eli, household; kiosk)
`/admin/calendar` and `/kiosk/calendar`. See calving windows, group dates and pickups, withdrawals and boosters, maintenance due, run-out dates, weather and heat-check entries; add a manual event; check the kiosk copy. Expected: derived entries appear without typing and link to their source. Edge: events from about 20 tables; past events; all-day; Hive calendar link.

### C7. Pastures, water, map (Eli)
`/admin/farm`, `/pastures`, `/map`. Draw or edit zones, set water sources, care logs (reseed rye), assign herds to zones, see where animals are. Expected: a new field is a card, not new nav. PAIN: Map is reachable only as a sub-tab of Pastures. Edge: no rotation (no spare space); zone with no animals.

### C8. Hay and feed purchases (Eli, Dad at the office)
1) Office screen: tap +/- to log a hay delivery. 2) `/admin/feed` Shed: see the purchase; add its cost. 3) Look for any hay field or bale screen (none today: MISSING; Eli plans own cut and bale, rounds and squares). Expected: delivery shows in the shed with a cost prompt. Edge: delivery logged with no cost (the code comment promises billing later, not built).

### C9. Equipment (Eli)
`/admin/equipment` and `/[id]`. Add a tractor; log meter readings, fuel, maintenance; set maintenance rules; see due items on Today and Calendar; roadmap and candidates for purchases. Expected: cost per hour shown; reports agree. Edge: remove a machine; rule due by hours vs by date.

### C10. Supplies and the tank/fridge area (Eli)
`/admin/supplies` (shelf, items, purchases, used, durables) and `/admin/cattle/supplies` (semen tank, orders, medicine fridge, sync protocols). Expected: it is clear which screen holds what (nav labels today: "Feed & supplies", "Semen tank", "Tanks": PAIN). Edge: durable assigned to a person; reorder alert.

### C11. Reports and money (Eli; laptop)
`/admin/reports`: five read-only tabs, CSV export. Check numbers against screens (sales, feed, supplies, health costs, customer revenue). Known stale: the reports file still says supply spend, egg trends and equipment cost await modules that now exist. QuickBooks remains the books.

### C12. Log history and trash (Eli)
`/admin/log` shows who changed what; Settings, Trash restores soft-deleted records across tables. Expected: deletes ask why and are restorable; a restored customer or cow returns with its links. Edge: restore an animal whose owner was also deleted.

### C13. Settings (Eli)
Tabs: Settings (property), Sitter, Chores and feeding, Trash. Also people (users), devices, connected apps (API tokens for Hive), notifications (push and ntfy), watch settings, branding (ranch logo, Flying Double M). Expected: every setting saves and takes effect; gestation days (283 default) edits change projections everywhere. Edge: two owners; token revoke.

### C14. Roles and sign-in (all actors)
Sign in as owner (Eli), member (household), breeder (Dad, confined to `/breeder`), housesitter, kiosk, customer. For each, try URLs from other roles. Expected: redirect, never an error page or data leak. Check sign-out and switch account (the old session cookie bug fixed in #106). Edge: expired invite; Hive pass sign-in inside the iframe on a phone (no login flash).

---

# PART D. Poultry, garden, household extras

### D1. Eggs (household; phone and kiosk)
Four ways in: Log eggs, `/admin/chickens/eggs` collect buttons, `/kiosk/eggs`, Hive board API. Steps: log a collection from each; log a disposition (sold, given, kept, deleted, price, buyer); trends; send to the kitchen (KitchenHub egg link). Expected: all four land in the same log and totals match. Edge: broken eggs; duplicate entry from two devices; no collection day; sitter egg round.

### D2. Flocks, headcount, coop (Eli)
`/admin/chickens/flock`, `/flock/[id]`, `/headcount`, `/coop`. Add a flock (layers, meat batch), record a loss as "died", an addition, see coop RFID reads live from Hive. Expected: layers use a gravity feeder, so feed is a "check feeder" chore, not a ration; meat birds are batches with a processor date. MISSING: flock health or treatment. Edge: roosters split; quail species with no screen.

### D3. Garden (Eli, household)
`/admin/garden/plantings|seeds|layout|harvest`. 1) Draw beds. 2) Plan plantings (Ideas and Plan no longer repeat). 3) Seed box by crop with search and filters. 4) Log care. 5) Log harvest, preserve, pantry. 6) Weather cron adds frost and care events to Calendar. Expected: harvest feeds the pantry and the kitchen; succession dates show on Today. Edge: crop with no variety; bed moved after planting.

### D4. Hive and connected-app flows (Eli; from Hive, claude.ai connector)
1) Open GalaxyFarm inside Hive on the phone: top bar back-to-Hive, no second sidebar, no login flash. 2) From Hive Brain: ask for chores, add a chore, tick it, list groups, add an owner to a group, log a breeding, check the tank. Expected: same data as the app, within seconds; write tools refuse bad input clearly. Edge: token expired; deleted record.

---

# PART E. Cross-cutting checks (run on every part)

- **Navigation:** bar is Today, Animals, Farm, Business and never changes; every page has an Up link (parent based); sheets close; kiosk Home sits in the same corner; no page is reachable only by URL (known: `/admin/chores`, `/housesitter`, `/supplies`, `/map`, `/breeding`). Never possible to get stuck.
- **Top bar:** back-to-Hive top-left, same pattern as the other Hive apps; no floating buttons covering info.
- **Speed and offline:** opens instantly on the last screen, refreshes on resume; offline banner; writes queue and sync; conflicts when two devices edit one record.
- **Roles:** each role sees only its own area.
- **Visual:** no gold or brass; real icon library only (Lucide here); American spelling; 44 px targets; disabled buttons say why; empty, loading and error states; screenshot at 390, 1024 landscape and 1366.
- **Naming:** customers in QuickBooks spelling, last name order in every picker (People merge select is known not reordered).
- **Usage and notifications:** push and ntfy alerts arrive for calving, requests, low stock; usage tracking never records typed values.

---

# PART F. Cross-flow data integrity (run last, read-only SQL on Neon project `empty-pine-88028893`)

1. Every client animal has an owner; every event (`breeding_records.dam_id`, `heat_records.animal_id`, `protocol_step_logs.animal_id`, `health_records`, `weight_records`, `calving_records`, `herd_history_events`) points at a real animal. Known: 584 of 599 breeding records have no group (history); confirm they appear on the owner's Breeding tab.
2. Every `group_drop_offs.animal_ids` animal is owned by `owner_id` and boarding until `picked_up_on`.
3. Every semen row has an owner or is marked ours (26 have none).
4. A straw is billed once (`semen_orders.lines` vs `invoice_drafts.lines`).
5. No duplicate contacts by QuickBooks name; all match `qb_customer_links`.
6. Accepted `service_requests` have a `group_id` and a drop-off.
7. 223 open review items, by customer; count after A5.
8. Sold or died animals have a status, a sale or death record and an ownership change.

---

# FIX ORDER (draft; re-rank by what the run finds)

1. Customer page Semen tab and an owner on every tank row (Eli's rule).
2. Portal Invoices page (customers see nothing today).
3. Request to group to drop-off in one tap; customer sees status.
4. "Needs an invoice" queue; storage-only invoice.
5. Global To-check queue with a badge on Customers.
6. Sale, death and status as one action; Log kinds for sale, death, fertility test.
7. Add a customer inside Customers; reorder customer pickers by last name.
8. One breeding home, one feed-plan editor, one pen-move path.
9. Hay screen and bale-to-supplies link; hay delivery cost prompt.
10. Horse health, farrier, vet, weight entry; flock health.
11. Findable entries for Chores, Housesitter, Supplies, Map, Breeding.
12. Fertility tests: show them or remove them.

**One product choice for Eli after the run:** should GalaxyFarm send customers automatic "your cows are bred to X" and "ready for pickup" messages, or leave customer messaging by hand?
