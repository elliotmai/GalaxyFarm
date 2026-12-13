# GalaxyFarm use-case test results, 2026-12-05

## How this was run

- **Where:** local `next dev` of the `dev` branch (commit `94b98c5`) on `localhost:3100`, driven by Playwright in a visible Chrome window. This is not the `dev--` deploy.
- **Database:** throwaway local Postgres, 67 migrations plus the seed. **No live data.** Cases that depend on real history (101 contacts, QuickBooks events, 223 review items) are marked NOT TESTED.
- **External services off:** email, push, ntfy, Hive, KitchenHub, photo storage (R2), Neo4j, Google Maps.
- **Earlier pass on `dev--`:** before the switch, screens were opened on the dev deploy as Eli with writes blocked in the browser. Observations from that pass are marked *(dev, live data)*. The dev deploy appears to share the production database (Neon has only one running compute).
- **QuickBooks:** not queried. A12 step 5 (compare with a past invoice) is NOT TESTED.
- **Second pass:** `dev` moved to `3890ced` (#130, #131) during the run. It was pulled, the changed pages were retested, and more untested cases were run. No migrations in that push, so the database findings stand.
- **Third pass (after Eli approved):** read-only queries on production Neon (calving columns, all of Part F), one more read-only look at the dev deploy, and the remaining cases locally. Two changes were then made in the working tree, **not committed**: the calving migration and id-only addresses (see "Changes made").
- **Screenshots:** none kept; deleted at Eli's request.
- **Fixes:** every fix below is **[needs decision]** unless it says otherwise.
- **Dev mode caveat:** speed was not judged. A React hydration error appeared on `/breeder` locally, and React error #418 (hydration) on `/admin/glxy` and `/admin/settings` *(dev)*.

## Fix status (branch `fix/use-case-findings`, not yet merged)

The cases below describe the app as tested, before these fixes.

- **Fixed:** the "worst first" items except 9 (portal invoices and straws) and part of 7 (the bull picker now opens, but saving with no bull is still allowed, as on `/breeder`), plus most per-case fixes: duplicate warning, search, invoice queues, QuickBooks number required, To check filter, confirms relabeled, pickup sheet, horse health and weight, medicine edit and expiry warning, count and meter checks, sale with buyer, death and fertility test in Log, ids-only addresses.
- **Seen working on a production build:** sitter page, Trash restore reaching the database, portal steps no longer shown done, "Last, First" search, new Log kinds.
- **Not seen working in a browser:** the other fixes; they have typecheck, lint and unit tests only. Component tests do not run on this machine.
- **Test run (final):** 4,752 passed, 15 skipped, 6 failed. The six are clock, time-zone or Windows-path tests in files this branch does not touch (weather-now, garden planner x2, business rules, repair-duplicate-assignments, migrate-planning); they pass with `TZ=UTC` except the path one. Component tests now run on this machine (vitest workspace plus a clean React link). Typecheck and lint pass. Under heavy load a full run can show many false jsdom failures; rerun.
- **Fixed since:** sale delete restores the animal (and Trash restore redoes it), expiry warning on the Log treatment step, low-stock threshold (migration `0062`), add feed from inside a plan, death and fertility links on the cow page, "Open the animal" beside "Mark settled", duplicate warning on requests add-by-hand, service on group Add owner, reasons beside disabled buttons, hydration mismatch (#418) on five screens.
- **Not done, needs a decision or a bigger build:** automatic customer messages, portal invoices and straws, bale screen, eggs with no flocks, storage-due queue. Sign-up approval is not wanted (spec entry 60: no approval gate).
- **Known gaps in the fixes:** sales deleted before this change cannot be restored from Trash (it says she has changed); "Picked up, no draft yet" covers the last 60 days only; the group Add owner form lacks the "they pull the CIDR too" checkbox; migration `0062` and the hydration gating are not yet seen in a browser; the five gated screens send no server HTML for their body.

## Worst first

| # | Finding | Case | Confidence |
|---|---|---|---|
| 1 | **Every new calving is refused by the server.** The screen still says it saved. | B8 | Reproduced locally; production column confirmed `NOT NULL`. Fix written, not released |
| 2 | **The housesitter page crashes during a valid visit window.** The sitter sees "Application error". | C5, C14 | Reproduced locally; cause inferred from code. Production has no sitter accounts today |
| 3 | **Once UTC passes midnight (6 PM CST, 7 PM CDT), date fields default to tomorrow.** Today's eggs read "0 today", today's sale drops out of Reports. | B8, B11, B14, C9, C10, C11, D1, D2 | Reproduced; cause read in code |
| 4 | **Restore in Trash never leaves the device.** | C12 | Reproduced, confirmed from a second fresh device |
| 5 | **A sale does not change the animal.** It stays "In our herd" and can be sold again. | B11 | Reproduced |
| 6 | **Counts can go wrong with no warning:** 25 deaths from a 10-bird flock; supplies drawn to -5. | D2, C10 | Reproduced |
| 7 | **"Bred her" on the group screen saves with no bull and no straw.** | A9 | Reproduced |
| 8 | **The gestation setting saves but the breeding log ignores it** (still 283). | C13 | Reproduced; cause read in code |
| 9 | Customers see no invoices, forms or stored straws. | A16 | Reproduced |
| 10 | Eli's Today never shows a new customer request. | A1, C1 | Reproduced |
| 11 | After a normal pickup, cows read "Went home for good" with the drop-off date. | A4 | Reproduced on `3890ced` |

## Changes made (in the working tree, not committed)

**1. Calving migration** `0061_calving_vigour_nullable.sql`: drops `NOT NULL` on `vigour`. Applied to the local database, then "Try the set-aside ones again": the calving saved and the sync panel cleared. It reaches production when it lands on `main` (CI applies migrations there). Devices holding set-aside calvings then need "Try the set-aside ones again".

**2. Addresses use ids only** (Eli, 2026-12-05). Cattle, horse, pet and flock links are built from the record id. Old name or tag addresses still open and move to the id. Checked in the running app for a cow, a flock, a horse and a pet. Typecheck passes and the address unit tests pass; the component tests (including the updated flock page test) do not run on this machine, so CI needs to run them. The breed catalog link that carries a search term (`?text=`) was left, as it is a search and not a record address.

## Recheck after the push (`3890ced`)

| Change | Result |
|---|---|
| Customers → "Add a customer" opens the form with Customer ticked | Works. A same-name duplicate still saves silently and you stay on People. New: `?add=1` stays in the address, so a reload reopens the form |
| Customer page counts the whole herd, departed included | Works |
| Breeding history and steps per cow, on the customer page | Works for logged breedings; no invoice history locally, so invoice-read steps were not tested |
| Semen tab | Works. An empty (0 straw) line still counts toward "Semen 1" |
| Cow page shows the breeding record | Works |
| Back from a cow returns to the customer, then to Customers | Works, no loop |
| Merge picker ordered by last name | Opens and lists people; the local names are too alike to prove the order |
| Tests | Typecheck passes; `customer-profile` tests pass. The suite does not run cleanly on this machine (129 of 314 files fail). `nav-up.test.ts` fails to load an import that was there before this push. Check CI |
| Invoice A.I. matched to logged breedings | Read in code, not tested: `dayKey` in `customer-profile.ts` compares UTC days, so an evening breeding may show twice |

---

# PART A. Business

### A1 Customer signs up and Eli approves — MISSING
Width: phone. Role: customer, Eli
What I did: signed up "Pat ZZ Test" in a private window, signed in, checked Eli's Today, Requests, Customers and Business; signed up again with the same email.
What happened: the account works at once. There is no waiting-for-approval state and no approve step. The contact appears on Customers immediately and a "Breeding, about 5 head" request is created. Duplicate email is refused with a clear message. Customer is redirected away from `/admin`, `/breeder` and `/kiosk`.
Pain point: Eli's Today showed nothing about the new request; it only counts on Business and Requests. No farm-name field on sign-up. Name shows "Pat ZZ Test", never "ZZ Test, Pat". The list says "1 customers".
Fix: put new requests in Today's "Needs you"; fix the plural. Approval is not wanted (spec entry 60).

### A2 Add a customer by hand — BROKEN (duplicates)
Width: phone. Role: Eli
What I did: added "Sam ZZ Test" and duplicate "Pat ZZ Test" entries, before and after the push.
What happened: on `3890ced`, "Add a customer" now opens the form with Customer ticked (fixed). A duplicate still saves with no warning, and Eli stays on People, not the new customer's page.
Pain point: identical rows in every owner picker. The address keeps `?add=1`, so a reload reopens the form. The Requests screen does later spot a match and offer a merge.
Fix: warn on same name or phone, open the new page, drop `?add=1` once read. [needs decision]

### A3 Customers list — PAIN
Width: phone. Role: Eli
What I did: searched "pat", "ZZ Test, Pat", "555-0199", "5550199", "zzz"; opened a customer.
What happened: "ZZ Test, Pat" (QuickBooks order) finds nobody. A phone number without the dash finds nobody. Count and empty state are fine. Tag search not tested.
Pain point: the "Install the app" banner sits over the bottom rows and swallows taps until dismissed.
Fix: match "Last, First"; compare phone digits only; move the install banner out of the content. [needs decision]
*(dev, live data)*: 98 customers, "3 on the farm now", 95 "No cattle yet"; page is about 8,300 px tall at phone width with no letter jumps.

### A4 Customer page — PAIN (retested on `3890ced`)
Width: phone. Role: Eli
What happened: now fixed: Semen tab, whole herd including departed, breedings per cow, and Back from a cow returns here. Still there: after a normal pickup cows read "**Went home for good**" and "last seen Nov 26" (the drop-off day) although pickup was Dec 5; the calf has no date at all.
Pain point: no way to start a drop-off or request from here, no link to the group. The Semen tab counts an empty 0-straw line.
Fix: word pickup as "went home Dec 5" using the pickup date; add actions; leave empty lines out of the count. [needs decision]

### A5 Settle "To check" items — PASS with PAIN
Width: phone. Role: Eli
What I did: inserted one test review item in the local database, opened the customer's To check tab, tapped Mark settled.
What happened: it saves and the tab disappears.
Pain points: one tap settles with no choice of outcome and no way to correct the record from there. No queue across customers: production has 223 open items over 74 customers.
Fix: a global queue with a count on Customers; offer the correction beside "settled". [needs decision]

### A6 Customer asks for breeding — PAIN
Width: phone, laptop. Role: customer, Eli
What I did: customer added cow ZZ9 and sent a second request; Eli merged the duplicate contact, marked contacted with a note, added one request to a group, turned the other away.
What happened: the core path works well: merge suggestion, contact log, Add to group with service type, dates, cows, sire and semen source, and the customer sees "Added to a group" with the reply.
Pain points:
- The customer's request form has no bull field.
- A second open breeding request is accepted with no warning.
- Merge confirmation is worded "Delete owner … (new sign-up)?" with a **Delete** button.
- Turn away opens a second dialog "**Delete ask** Pat ZZ Test's ask?" with a **Delete** button; until it is pressed the request is not declined.
- One unlabeled button on each request card.
- **Customer home shows "CIDR in, done" and "CIDR out and Lutalyse, done" for a cow due to drop off Dec 9** (she was placed in the back-dated test group). No step was logged for her.
Fix: relabel both confirms; drop the second dialog on Turn away; mark a step done only from that cow's log; add a bull field. [needs decision]

### A7 Create a breeding group — PASS
Width: phone. Role: Eli
What I did: created two groups (one with defaults, one back-dated to Nov 26).
What happened: name and CIDR date are pre-filled; timeline for days 0, 7, 8, 9 to 11 is correct; two open groups switch with a picker. Closing a group not tested.

### A8 Drop-off — PAIN
Width: phone. Role: Eli
What I did: added Sam with 5 head; added ZZ1 with a calf, ZZ2, a second ZZ1, and an untagged cow.
What happened: an identical duplicate is refused ("ZZ75 is already in this herd with the same tag, color and marks"). The second ZZ1 saved only because the cow color differed (Red, Roan), but the two then look the same on Today, Heats and the breeder screen. The new calf ZZ1C is also offered under "**Back again: their cows from before**".
Pain points: "Add owner" has no service type (full, own CIDR, on site), which only exists on request → Add to group. The add-cow form has no tag color picker (Edit has one). Dropped off is set automatically with no separate step.
Fix: show cow color or marks wherever two tags match; exclude calves at side from "Back again"; add tag color and service to these forms. [needs decision]

### A9 Run the protocol — BROKEN (breeding without a bull)
Width: phone. Role: Eli, Dad's screen
What I did: ticked one CIDR in, then All done for CIDR in and CIDR out; logged heats; used "Bred her" on the group screen and on `/breeder`.
What happened:
- **Group screen "Bred her" saves immediately with no bull and no straw question.** The record had no sire and no semen row, and the cow still showed "Standing".
- `/breeder` does it right: bull picker (hers, ours, count left), straw drawn, the AM/PM breed time shown, and an empty bull disappears from the list.
- Late ticks are stamped now; no way to say they were done on the scheduled day.
Pain points: a bull can be planned only on the breeder screens. No Cystorelin step is shown (it only appears on the invoice). The empty straw just vanishes with no reason given.
Fix: use the same bull picker on the group screen; offer a date on late ticks. [needs decision]
Not tested: copy heats text, offline queue, two devices ticking at once.

### A10 Semen — PASS with gaps
Width: laptop. Role: Eli
What I did: recorded a Genesource order (1 straw for Sam at $40, 6 ours at $25, $100 shipping), then used Sam's straw.
What happened: tank rows are created with the right owner; shipping splits $14.29 + $85.71 = $100.00; count went 1 → 0.
Pain points: the order form asks no tank, canister or cane; no ordered-versus-received step; the owner picker lists identical duplicate names.
Not tested: storage billing and half-year boundaries, transfers.
*(dev, live data)*: Tank page is about 16,400 px tall at phone width; most rows read "Name only, cannot be pedigreed".

### A11 Pickup — PAIN
Width: phone. Role: Eli
What I did: tapped "Picked up" on the owner card.
What happened: one tap records today and moves all head (calf included) to departed, with Undo.
Pain point: no date choice and no way to pick up some cows. "5 head" expected but 4 identified is not questioned.
Fix: small sheet with date and a cow checklist. [needs decision]

### A12 Invoice draft — PASS with one PAIN
Width: laptop. Role: Eli
What I did: built the draft, marked it Entered without a number, copied as text, added number ZZ-1001, returned to the group and customer page.
What happened: $586.29, math correct (yardage 10 days inclusive for 3 singles and 1 pair, CIDR 4, Cystorelin 6, Lutalyse 4, A.I. 2, semen $40 plus $14.29 shipping, blank discount). The missing sire is flagged. The group card changes to "Open invoice draft", so no second draft. Customer Invoices tab shows it.
Pain points: **"Entered in QuickBooks" saves with no QuickBooks number** and with unresolved check flags. Draft stays frozen after more events (rebuild not tested).
Fix: require the number for Entered; warn on open flags. [needs decision]
Not tested: custom line, own-CIDR and on-site pricing, storage-only invoice (no button for it was seen anywhere).

### A13 Billing queue — MISSING
Width: laptop. Role: Eli
What happened: Invoice drafts is a flat list. No totals, no status filter, no "picked up but no draft" list, no storage due.
Fix: add those two queues and a total. [needs decision]

### A14 GLXY halter breaking and show prep — PASS with gaps
Width: phone, tablet. Role: Eli, barn kiosk
What I did: enrolled a calf, ticked routine steps on the barn-day kiosk, added a note and a show entry.
What happened: enrollment works. The kiosk grid works and shares its 13 steps with the calf page. A note sets the milestone and requires "What was worked on". The show entry saved. Our own calf reads "nothing to bill".
Pain point: in the calf picker a departed or expected customer calf gives "Nothing on file matches that", and "Add a new calf first" is not a link.
Fix: link it; say why a calf is not offered. [needs decision]
Not tested: client-calf per-day billing, photos, the owner's view of shows. No GLXY invoice builder was seen.

### A15 Dad's breeder view and office tablet — PAIN
Width: tablet 1024x768. Role: Dad
What I did: used `/breeder` (heat log, bull picker, Bred her) and `/kiosk/office` (whiteboard note, Find a bull, Hay chip).
What happened: the heat log shows "Breed at 5:45 AM tomorrow"; the bull picker with Hers and Ours counts is good. The office screen fits, shows no money, and notes and bull search work.
Pain points: cows still read "Standing" after being bred. "Put it up" is disabled with no reason. React hydration errors on `/breeder`, office and kiosk screens (local).
Fix: clear Standing once bred; say why the button is disabled; fix the hydration mismatch. [needs decision]
Later pass: the breeder link opens `/breeder`, and after "Stop link" both the open session and the old link are refused. Office hay delivery works (see C8).
Not tested: two tablets, offline.

### A16 Customer portal — MISSING
Width: phone. Role: customer
What happened: `/account/invoices` and `/account/forms` say "Not built yet, Planned for Phase 5". Home does show group dates, planned sire and semen source with "Change sire". No stored-straw count. Edit profile and password forms exist (not submitted).
Fix: build the Invoices page; show stored straws. [needs decision]

---

# PART B. Animals

### B1 Find any animal — PAIN
Width: phone. Role: Eli
What I did: searched the cattle herd for "75", "tag 75", "andro", "ANDRÓMEDA", "Test", "baldie", nonsense.
What happened: "75" and "andro" work; the empty result says what search looks at. "tag 75", the accented spelling, the owner name and the color find nothing. Departed customer cattle were not found by search (the herd was on its default view).
Fix: ignore "tag" and accents; search owner and color; include departed cattle in search. [needs decision]
Not tested: registration number, filters.

### B2 Add an animal — PASS with one PAIN
Width: phone. Role: Eli
What happened: own cows save, and an identical duplicate in a herd is refused with a reason.
Pain point: the form says "Tag or name is enough" but also requires pen and color.
Fix: make them optional or change the wording. [needs decision]
Not tested: photo, "tag later", species memory.

### B3 Animal page — NOT TESTED (partial look)
An own cow and a customer cow were opened. Herd, notes, coming up, history and (on `3890ced`) services and calvings show. Tabs, edit form, photos and pedigree were not walked.

### B4 Log anything — MISSING (sale, death, fertility test)
Width: phone. Role: Eli
What happened: the wizard offers Treatment, Weight, Feeding, Calving, Heat or breeding, Move, Eggs, Feed or supplies in, and Note or photo. No sale, death or fertility test.
Fix: add those kinds. [needs decision]
Not tested: three cows at once, boarding customer cow, offline logging.

### B5 Pens and moves — PASS with one PAIN
Width: tablet, phone. Role: Eli
What happened: a move on the kiosk Pen Board (Andromeda to Pen A) shows on the admin Pens page.
Pain point: the one feed plan for three head is then listed under both pens as "3 head".
Fix: show each pen its own head from the plan. [needs decision]
Not tested: moves from the herd screen and from Log.

### B6 Health and medicine fridge — PAIN
Width: phone. Role: Eli
What happened: an overdose is refused clearly ("Only 5 ml on hand — correct the count first"). The withdrawal date copies to the record and shows on the cow.
Pain points: no lot number or low-stock threshold on a product; only Delete was seen, no edit; an expired bottle can be used with no warning.
Fix: add lot, threshold and edit; warn on expired stock. [needs decision]

### B7 Weights — PAIN
Width: phone. Role: Eli
What happened: 800 lb then 300 lb on the same day both saved with no confirmation.
Fix: confirm a large drop. [needs decision]
Not tested: bulk entry for a pen, growth chart, weaning watch.

### B8 Calving — BROKEN
Width: phone. Role: Eli
What I did: recorded a birth for cow ZZ75 with calf ZZ76, then edited it.
What happened: the screen showed "1 calving · 1 live", but the server has **0 calving records**. Sync panel: `null value in column "vigour" of relation "calving_records" violates not-null constraint`, and the edit fails on `dam_id` (most likely a knock-on of the refused insert; not verified separately). Both are "Set aside" and the header reads "2 not sent". The calf animal did save, with no color and sex unknown.
Cause: migration `0056_american_spelling.sql` adds `vigor` but leaves the old `vigour` column NOT NULL. The app writes only `vigor`. The change (#95) is on `main`, so production refuses calvings too. **Confirmed on production** by a read-only query: `vigour` is `NOT NULL`, `vigor` is nullable, and the newest of 3 calving rows is from Nov 25.
Also: calving was accepted on a cow that had already been sold.
Pain point: the only sign of failure is the sync count.
Fix: migration `0061`, written and verified locally. [not committed; needs release]

### B9 Preg checks — PASS (own cow)
Width: phone. Role: Eli
What happened: recorded an AI breeding dated Oct 20 with our straw (count 6 → 5, due Jul 30, 2027), then a preg check. State moved from "Preg check due" to "Confirmed bred".
Pain point: the check opens already set to Bred and Ultrasound, and is always recorded as today.
Fix: no preselected result; allow a date. [needs decision]
Not tested: open or recheck results, customer cows.

### B10 Our own breeding decisions — PASS (partial)
The breeding log leaves out customer cows. Plan matings, pedigrees, breed registry, candidates, risks and roadmap all load. Planning a mating, registry search and the block rules were not exercised.

### B11 Sell, process, buy — BROKEN
Width: phone. Role: Eli
What I did: sold cow ZZ75 for $2,500 while under withdrawal, then sold it again.
What happened: the withdrawal override ("Sell it anyway" with a required reason) is good. But the cow stays `active` and "In our herd", no ownership change is written, the form stays open, and the second sale saved too (2 sale records). After 6 PM the sale date defaulted to Dec 6, so Reports (ending Dec 5) showed Herd net $0.
Pain points: no buyer field; customer cattle appear in the picker without owner names.
Fix: one action writes sale, status and ownership; add a buyer; block or ask for customer cattle; use the farm's local date. [needs decision]
Not tested: processing, acquisition, partial payment.

### B12 Cattle feeding plans — PASS with PAIN
Width: phone, tablet. Role: Eli
What I did: added feed "ZZ Hay" in the shed, then a plan for three head, and ticked it on the kiosk.
What happened: the plan appears on Feed, Today and the feed-room kiosk with correct totals (3 bales), and the kiosk tick shows on Feed as "Done by you".
Pain points: the plan card reads "1 round_bale". With no feed on file, "Add one in the shed" leaves the half-typed plan. The default is "twice daily", per animal, even for round bales.
Fix: print the unit in words; add a feed from inside the plan form. [needs decision]
Not tested: show mixes, editing, run-out dates, sitter view.

### B13 Horses — MISSING
Width: phone. Role: Eli
What happened: a horse page offers only Move, Note, Photo and Edit. No health, farrier, dental, vet visit or weight.
Fix: add those entries. [needs decision]

### B14 Pets — PASS with PAIN
Width: phone. Role: Eli
What happened: added a dog and a vaccination; it shows in History.
Pain points: the date defaulted to tomorrow. On the dev deploy a cat's page has the up link "Dogs" *(dev, live data)*.
Fix: farm-local date; name the up link for the species. [needs decision]
Not tested: care guide pages, medicine schedule, sitter view of pets (see C5).

---

# PART C. Farm room and daily operations

### C1 Today — PAIN
What happened: a new customer request never appears (see A1). Finished chores show correctly. Not every card was opened.
Fix: add requests to "Needs you". [needs decision]

### C2 Chores — PASS
Width: phone, tablet. What happened: added a chore, ticked it on the kiosk, and Today showed it "Done by You".
Not tested: repeating, pause, templates, Hive ticks.

### C3 Feed-room kiosk — PASS
Width: tablet. What happened: shows the morning ration and "scoop in all" total; one tap ticks it and the admin Feed screen agrees.
Not tested: plan edited mid-day, PIN lock.

### C4 Pair and manage kiosks — PASS
Width: laptop, tablet. What happened: Settings → Kiosk devices → Add screen gives a 6-character code (15 minutes). A second window paired and reached the board picker; `/admin` redirects to `/kiosk`; an unpaired window goes to sign-in.
Not tested: board lock, revoke, expired code, PIN.

### C5 Sitter — BROKEN
Width: phone. Role: Eli, sitter
What I did: added a housesitter for Dec 1 to 20, set the password from the invite link, signed in on Dec 5; also started a guide and opened its preview as Eli.
What happened: the guide and preview work. **The sitter's own page shows "Application error".** Server log: `date.toLocaleDateString is not a function` at `sitter-screen.tsx`, in the "This visit is over" branch, although the visit is current.
Likely cause (inferred, not stepped through): `auth()` returns the session as JSON, so `accessWindow.from` and `to` arrive as strings; the window check then fails and the closed screen cannot format them.
Fix: turn the window back into dates in `currentActor()`, with a test that signs a sitter in. [needs decision]
Not tested: ticking chores, expired window, trips.

### C6 Calendar — PASS (partial)
Group, pickup and chore entries appear without typing. Manual events, source links and the kiosk copy were not tested.

### C7 Pastures, water, map — NOT TESTED (partial look)
The zone list, tank warnings and add form load. The map says the property needs coordinates first. Nothing was saved.

### C8 Hay and feed purchases — PAIN
Width: tablet, phone. Role: Dad, Eli
What happened: "Put in 10 round bales" on the office screen creates a purchase and the shed shows 10 bales.
Pain points: no cost is asked then or flagged afterwards (saved with no unit cost). "Brought by" lists customers, duplicates included. No hay field or bale screen (MISSING, as the script expects).
Fix: show purchases missing a cost; build the bale screen. [needs decision]

### C9 Equipment — PASS with PAIN
Width: phone. Role: Eli
What happened: added a tractor, two meter readings and a 100-hour rule.
Pain points: a reading of 100 hours saved after 500 with no question. A new rule on a 500-hour machine reads "Overdue, next at 100 hrs" because it asks no last-done reading. Readings entered in the evening are dated tomorrow.
Fix: confirm a lower reading; ask when the job was last done. [needs decision]
Not tested: fuel, service log, cost per hour, removal.

### C10 Supplies — BROKEN
Width: phone. Role: Eli
What happened: added "ZZ Shavings" with nothing on hand, recorded 5 used: accepted, and the shelf reads "-5 each". The date defaulted to tomorrow.
Fix: warn or refuse below zero; farm-local date. [needs decision]
Not tested: purchases, durables, reorder alert.

### C11 Reports — BROKEN (evening entries)
Entries made after 6 PM are dated tomorrow and fall outside the range ending today (see B11). Other totals and CSV export were not checked.

### C12 Log history and trash — BROKEN
Width: phone. Role: Eli
What I did: deleted two chores, restored each from Trash, watched the sync request, and read the database.
What happened: delete confirms "restore for 30 days" and syncs. Restore shows the record again on this device, but **no sync request is sent** and the server row keeps `deleted_at`. A second, fresh device did not show either chore.
Cause: `restore()` in `trash-screen.tsx` saves straight to the local repository, skipping `lib/local/commit.ts`, which queues the change. `purge()` uses the same pattern (read in code, not exercised).
Pain points: Trash opens on Animals and lists raw names such as `pastureCareLogs`, `animalNotes`, `careGuides`. `/admin/log` is the Log wizard; no who-changed-what view was seen.
Fix: send restore and purge through the commit queue; label every kind in plain words. [needs decision]
Status 2026-12-13: restore now goes through `commitRecord` and syncs, and every kind has a plain label. Purge ("Delete for good") still removes the record on this device only: sync has no purge operation, so the server and other devices keep it in their Trash. Open, for Eli: make purge a synced hard delete, or take the button away.

### C13 Settings — BROKEN
Width: phone. Role: Eli
What happened: the growing zone saves. An empty property name is refused by the browser's required check. Gestation changed to 290 is stored, but the breeding log still reads "283-day gestation" and its blank value means 283.
Cause: `breeding-screen.tsx` uses `DEFAULT_GESTATION_DAYS`, not the setting. Other screens were not checked.
Fix: read the property's gestation everywhere a projection is made. [needs decision]
Not tested: branding, notifications, connected apps.

### C14 Roles and sign-in — BROKEN (sitter)
A customer opening `/admin`, `/breeder` or `/kiosk` lands on `/account`. A paired kiosk is confined. A breeder link shows no admin page and stops working when stopped. **The housesitter cannot use the app** (see C5).
Not tested: member sign-in, expired invite, Hive sign-in.

---

# PART D. Poultry, garden, household

### D1 Eggs — BROKEN (evening entries)
What happened: 12 eggs logged at 18:06 saved to Dec 6. The eggs screen read "0 today · 0 in 7 days · 0 in the basket" beside "6 already logged that day".
Pain point: the kiosk says "No flocks are set up yet" and blocks entry, while the admin screen accepts a total with no flocks.
Cause: the egg, headcount, sales, calving and equipment forms default to `new Date().toISOString().slice(0, 10)`, the UTC date, so this starts at 6 PM CST (7 PM CDT). The breeding log gets it right with `todayInput()` from `lib/date-input`; copy that.
Fix: use the farm's local date everywhere a date defaults; make the two screens agree. [needs decision]
Not tested: dispositions, trends, Hive entry.

### D2 Flocks and coop — BROKEN
Width: phone. Role: Eli
What I did: added "ZZ Layers" with 10 birds, recorded 25 died, then 1 died.
What happened: both saved (confirmed in the database) and the flock still reads **10 birds**. The date defaulted to tomorrow, and nothing refused a loss larger than the flock.
Fix: refuse a loss above the count; use the farm's local date. [needs decision]
Not tested: what the count shows once the date passes, additions, meat batches, coop reads (Hive off).

### D3 Garden — PASS (partial)
Added a bed in a zone; it lists under Plantings → Beds. The layout cannot draw until the zone is traced on the map or the property has coordinates, and says so.
Not tested: plantings, seeds, care, harvest.

### D4 Hive and connected apps — NOT TESTED
Hive was off.

---

# PART E. Cross-cutting

- **Offline — PASS:** a chore added offline queued and synced. The sync panel explains set-aside items clearly.
- **Roles — PASS** for customer and kiosk (C14).
- **Disabled buttons — PAIN:** "Put it up", settings Save buttons and the tank "−" give no reason *(partly dev)*.
- **Layout — PAIN** *(dev, live data)*: no sideways scroll at 390 px, but very tall phone pages (Reports about 37,000 px, Tank 16,400, Customers 8,300, Ancestors 7,600, Seeds 6,600). Install banner and Notifications strip cover content. Small targets: farm-name link 24 px, species switcher 35 px, Trash tab 36 px.
- **Dev deploy:** `/admin/pets/dogs` and `/reptiles` showed "Application error" in a tab holding an older build (a layout chunk returned 404). Seen right after a redeploy; not retested after a clean reload.
- **Icons:** the code uses Phosphor; the test script says Lucide. One of them needs correcting.
- **Errors:** React hydration mismatches on several screens, local and *(dev)*.
- **Not tested:** speed, two-device conflicts, push and ntfy, global search, a full navigation sweep.

---

# PART F. Data integrity on production — PASS with 2 notes

Read-only queries on `empty-pine-88028893`.

| Check | Result |
|---|---|
| 1. Owners and orphan events | 0 of 345 customer animals without an owner; 0 orphan breeding, heat, protocol, health, weight, calving or history rows. 584 of 599 breedings have no group |
| 2. Drop-off animals owned by the drop-off owner and boarding | 0 mismatches across 11 drop-offs |
| 3. Semen rows with an owner | **26 of 87 have none** (not marked, so "ours" cannot be told apart from "unknown") |
| 4. A straw billed once | Nothing to check: 1 semen order, 0 invoice drafts |
| 5. Duplicate contacts, QuickBooks links | 101 contacts, 97 links, 0 duplicate names, 0 broken links |
| 6. Accepted requests have a group and drop-off | Nothing to check: 1 request, declined |
| 7. Open review items | **223, across 74 customers** |
| 8. Sold or died animals | Nothing to check: no sold or dead status, 0 sales (331 departed) |


---

# Fix order (re-ranked)

1. Release migration `0061`; retry set-aside calvings on any device holding them.
2. Housesitter page crash.
3. `todayInput()` (`lib/date-input`) for every date default.
4. Trash restore and purge through the sync queue.
5. Sale, death and status as one action, with a buyer; Log kinds for sale, death, fertility test.
6. Refuse flock and supply counts below zero.
7. Group-screen "Bred her" uses the breeder screen's bull and straw picker.
8. Gestation setting honored.
9. New requests on Today; pickup wording and date; owner on every tank row.
10. Portal Invoices page and stored straws.
11. "Needs an invoice", "storage due" and "To check" queues; require the QuickBooks number.
12. Duplicate-contact warning; "Last, First", digits-only and tag/accent-tolerant search.
13. Relabel the request "Delete" confirms; stop showing protocol steps as done for cows with no log.
14. Horse and flock health entry; medicine lot, threshold and expiry warning; lower-reading and weight-drop confirms.

**Question for Eli:** should GalaxyFarm send customers automatic "your cows are bred to X" and "ready for pickup" messages, or leave customer messaging by hand?
