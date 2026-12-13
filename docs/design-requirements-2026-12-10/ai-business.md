# Artificial insemination service: processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: the business runs most of the year; the old hand taps Bred and the bull comes later from his sheet; nitrogen is checked quarterly; his filled sheets are photographed and loaded; his link can set up a group and add its owners.

Scope: an AI service for other people's cattle, run from the same place as the farm's own herd. Read-only review. Repo facts cite a file path. Outside facts cite a URL or are marked "expert judgment, unverified". "Not checked" means I did not look.

Personas used throughout:
- **Persona A, the twenty-something.** Lives on a phone, wants sync, search, bulk edits, charts and reminders. Knows less of the craft than the old hand.
- **Persona B, the old hand.** In his 50s or older, has done AI for decades, works from a notebook and a phone. Reads the cows by eye. Resents an app that tells him how to farm.

---

## 1. The work itself

### The service in one line
A customer's cows come to the farm for a short program: sync, heat checks, breeding to a straw the customer picked (or the farm stocked), a pregnancy check, and home. The farm charges yardage, drugs, the technician's time, straws and storage. The customer wants a calf and a paper trail.

### The yearly cycle
| Season | What happens | Who | Written down why |
|---|---|---|---|
| Late autumn to winter | Book the group. Owners confirm head counts and which straw. Order semen. Check tank level and straw count. | Owner (business), the breeder (tank), the farm (orders) | Straw counts and orders are the cost of goods. A short tank means a wrong sire at the chute. |
| Winter | Intake: health papers, tags, which cow is whose, calf at side, weaned or not. | Farm (intake), owner (papers) | Ownership and tag decide who pays and who gets the calf. Liability form is a signed record. |
| Spring | Repeat groups, own-herd breeding, pregnancy checks 30 to 40 days out. | Breeder, technician | Pregnancy status decides who is picked up and who is re-bred. |
| Summer | Heat season for own herd; fewer customer groups. Tank service and nitrogen fill. | Breeder, tank service | Tank failure costs straws that cannot be replaced. |
| Fall | Calving windows for spring-bred cows; pickups; invoices. | Breeder, owner | Calving date and calf registration depend on the service record. |

### The protocol-based group (the core process)
Source of truth: the code's protocol and the business flow note (`packages/modules/cattle/src/domain/breeding-group.ts` lines 27 to 33, 350 to 395; `docs/galaxyfarm-test-script.md` lines 34 to 45).

| Day | Step | Trigger | Who | Where they stand | Written down |
|---|---|---|---|---|---|
| Before day 0 | Owner drop-off, head count, service choice, liability form signed | Booking approved | Owner, farm | Gate or trailer | Drop-off record, each cow identified at the trailer, liability signature |
| Day 0 | CIDR in (and GnRH, per billing) | Group start | Technician or breeder | Chute | Protocol step per cow (`ProtocolStepLog`) |
| Day 7 | CIDR out plus Lutalyse (PGF2a) | Protocol | Breeder | Chute | Step per cow |
| Day 9 morning on | Heat check begins (two days after shot) | Shot marked given | Breeder | Pasture, at least twice a day | Heat record per sighting |
| Days 9 to 11 | Breed on heat (about 12 hours after first standing heat, see section 2) | Heat seen | Technician | Chute | Breeding record with straw, technician, group |
| Day 30 to 40 | Pregnancy check | Breeding date | Technician or vet | Chute | Preg check record: result open, bred or recheck, method |
| About day 283 | Calving | Projected due date | Owner, breeder | Calving pen | Calving record, calf as an animal |
| Last week of the drop-off | Pickup, invoice | Owner call | Breeder, owner | Trailer | Pickup per cow; invoice |

The farm does a different job for owners who do some steps at home: `OWNER_STEPS` in `breeding-group.ts` lines 84 to 103 removes steps from the farm's catch list (for example, "They do CIDRs" removes `cidr_in`). Owners who breed on their own farm (`on_site`) are removed from the catch list for all three steps.

### Daily and event jobs
- **Morning and evening heat checks** (from day 9): walk the group, note standing and non-standing heats, tail paint or mount detectors if used. Written down per sighting; the 12-hour clock starts at the first sighting. Where: pasture or pen. Source for the code: `breeding-group.ts` `liveHeat`, `breedingBatches`.
- **Breeding session**: the technician breeds on the batch time. Writes straw, technician, sire, date per cow. Straw drawn from the tank.
- **Heat misses and rebreeds**: a cow back open is bred again, often to a different bull. Writes a new service in the same attempt (`spec 5.2`, "Services are grouped into attempts").
- **Clean-up bull**: some owners want a bull with the cows after the AI window. Written as a field on the breeding history (`spec 5.2`, Papers card lists clean-up bull).
- **Tank check**: level, straws by sire, canister and cane location. Weekly or every few days (section 2). Refill order. Written on a log sheet today.
- **Calving** (for cows bred here): calf tag, birth weight, ease, who to call. A customer's calf follows a calving flow (`spec 5.2`, "Customers' calves").
- **Event: an animal is sick or hurt during the group.** Vet call, withdrawal start, the cow is pulled from the protocol. Not checked how the app handles a pulled cow inside a group.
- **Event: a tank leaks or loses level.** Straws must be moved to a working tank at once (section 2).

### Records that someone can ask for
| Who asks | What they ask for | Why it matters |
|---|---|---|
| Registry (breed association) | Sire identity of each calf (straw or bull), technician, AI date | Calf papers. A missing sire or date blocks registration. |
| Customer | Each breeding, straw, bull, date; pregnancy result; calf | Their bill and their decisions on re-breeding. |
| Vet | Drugs given and when, withdrawal dates | Drug residue and the owner's cattle sold for beef. |
| Insurer or lender | Herd, tank inventory value, straw count | Asset value. |
| State or USDA | Official eartag on cattle moving interstate (section 2) | Legal movement. |
| Tax | Straw purchases, technician fees, drug cost, storage | Deductions and P&L. |

### What is done on paper today
Expert judgment, unverified: a protocol card taped inside the barn door or a dry-erase board; a day book for heats and breedings; a tank log with the nitrogen reading; a list of straws by sire on a clipboard or in a notebook; a calendar with pregnancy checks; an invoice typed after the pickup. The app covers most of these; the tank level is the clear exception (section 8).

---

## 2. Numbers and rules the app must know

Where the app already encodes a number, the code path is given. Where it does not, the row says "not in app".

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| CIDR in (day 0) | Day 0 | Protocol start | `breeding-group.ts` line 371 (`STEP_DAYS`) |
| CIDR out and Lutalyse | Day 7 | Protocol | `breeding-group.ts` line 372 to 373 |
| 7-day CO-Synch: GnRH at CIDR in, PGF at CIDR removal, timed AI 54 to 66 hours after PGF | Heifers 54 h, cows about 66 h (unverified: the cited PDFs were not opened) | Timed AI variant (the farm breeds on heat instead; a variant to confirm) | Missouri Extension G02025 https://extension.missouri.edu/media/wysiwyg/Extensiondata/Pub/pdf/agguides/ansci/g02025.pdf ; Carrington REC https://www.ag.ndsu.edu/greenhouse/carringtonrec/center-points/2017/synchronizing-protocols-for-breeding-cows-and-heifers ; Purdue AS-575-W https://www.extension.purdue.edu/extmedia/as/as_575_w.pdf |
| Keeping CIDRs 8 days instead of 7 | Lower pregnancy per AI in one trial (39.5 vs 45.6 percent, P = 0.078); keep to schedule | Protocol timing | Missouri Extension G02085 https://extension.missouri.edu/publications/g2085 |
| Heat checks start | Two days after shot (day 9 morning) | `breeding-group.ts` line 387 (`HEAT_CHECK_DAYS_AFTER_SHOT`) | Farm decision, Eli 2026-12-09 (code comment), not an external source |
| Breeding window on heat | Days 9 to 11 | `breeding-group.ts` line 390 | Farm protocol |
| Breed about 12 hours after first standing heat (AM/PM rule) | 12 h; window 6 to 18 h in code | `breeding-group.ts` lines 394 to 395, 740 | Traditional rule. Extension: "Producers ... traditionally waited about 12 hours" and newer research found no clear advantage over morning-only breeding; Fricke (dairy) argues the rule is too late. https://www.dairyherd.com/node/13337 ; https://extension.missouri.edu/publications/g2021 . Unverified for beef. |
| Standing heat counts for | One day (24 h) | `breeding-group.ts` line 393 | Farm rule. Not verified against a source. |
| Gestation, default | 283 days | `breeding-record.ts` line 40 | UF/IFAS AN113 (full term about 283 days) https://ask.ifas.ufl.edu/publication/AN113 |
| Gestation, accepted range | 240 to 320 days | `breeding-record.ts` lines 53 to 54 | Farm choice, expert judgment, unverified |
| Pregnancy check, ultrasound | About 30 days after conception (Missouri G2042, count from conception; checked). The "from 28 days" and "accuracy drops after 45" parts are not confirmed (the UF AN113 page was not opened; unverified). The app's 30 to 40 day window is not in code (see AI-R10) | Preg check record | Missouri G02042 https://extension.missouri.edu/publications/g2042 (checked); UF/IFAS AN113 https://ask.ifas.ufl.edu/publication/AN113 (not opened) |
| Calves: sexing | About 60 to 90 days | Not in app | Missouri G02042 (same) |
| Turn-out of natural-service bulls after AI | About 14 days after AI; preg exams before 90 days | Not in app | Extension guidance on AI versus natural-service calves (cited in search summary; not verified against a page) |
| Lutalyse meat withdrawal | UK: cattle meat and offal 2 days (checked, VMD label https://www.vmd.defra.gov.uk/productinformationdatabase/files/QRD_Documents/QRD-Auth_2887019.PDF). Australia 3 days (Zoetis AU, not re-checked). US: a drugs.com copy of the US label says no preslaughter withdrawal for labeled use (secondary source, checked: https://www.drugs.com/vet/lutalyse-highcon-injection.html). The FDA SPL pages were found but their withdrawal sections were not read. **Confirm on DailyMed before the app acts on any US number.** | `health-screen.tsx` line 393 (product fridge fills withdrawal days, checked) |
| Cystorelin (GnRH) withdrawal | Not checked | Billed in group billing (`group-billing.ts` lines 194 to 198) | Not checked |
| CIDR withdrawal | Not checked | Not in app | Not checked. Expert judgment: confirm on the device label. |
| Liquid nitrogen, minimum level | Varies: about 6 in (K-State), about 10 in (Idaho), above 10 cm (Semex); use the tank maker's spec | Not in app | K-State https://www.k-state.edu/news/beef-tips/articles/2022/04/proper-semen-handling-maximizes-fertility.html ; Semex tank care https://www.semex.com/downloads/sitefiles/en/KC-SemenTankManagement1219.pdf ; Penn State https://extension.psu.edu/semen-tank-101 |
| Liquid nitrogen, check frequency | Weekly (Semex) to every few days (Idaho, via Hoard's) | Not in app | Semex as above; https://www.hoards.com/print-article-32542-permanent.html |
| Tank warning signs | Faster drop = leak; frost on outside = vacuum seal failed; move semen to a working tank at once | Not in app | Drovers https://www.drovers.com/news/protecting-your-ai-investment-10-rules-proper-semen-handling |
| Straw count cannot go negative; refuse a draw over the count | Refuses | `semen-inventory.ts` lines 90 to 107 (`drawStraw`) | App rule, the file's own comment |
| Low straw alert | At or below reorder threshold; none if no threshold | `semen-inventory.ts` lines 120 to 124 | App rule |
| Straw storage billing | 1.50 per straw per half-year (default) | `group-billing.ts` lines 33, 45, 252 to 257, 275 | App default rate, owner's choice |
| Official eartag, interstate | Sexually intact cattle 18 months and older, all dairy, and cattle at shows, rodeos or recreation events of any age. Beef feeder cattle under 18 months are not covered. Electronic eartags must be readable visually and electronically. Tags applied before 5 Nov 2024 stay official for life (checked) | APHIS final rule, Federal Register 9 May 2024, effective 5 Nov 2024: https://www.govinfo.gov/content/pkg/FR-2024-05-09/html/2024-09717.htm (checked); APHIS fact sheet: https://www.aphis.usda.gov/sites/default/files/traceability-final-rule.pdf (checked); 9 CFR 86.4: https://www.law.cornell.edu/cfr/text/9/86.4 | In force since 5 Nov 2024. The earlier draft of this row called the rule a pending proposal; that was wrong (checked) |
| Yardage, cow per day | 8.00 default | `group-billing.ts` line 39 | Farm rate |
| Yardage, pair per day | 9.00 default | `group-billing.ts` line 40 | Farm rate |
| CIDR charge | 15.00 default | `group-billing.ts` line 42 | Farm rate |
| Lutalyse charge | 7.50 default | `group-billing.ts` line 44 | Farm rate |
| Cystorelin charge | 7.00 default; billed per CIDR in and per AI | `group-billing.ts` lines 43, 191 to 198 | Farm rate, and the billed use is not a protocol step (gap G2) |
| Carrier status (TH, PHA, DS) | Track; forbidden in own herd; customers may do as they choose | Eli, decisions note (`project-eli-decisions-2026-12-07.md`) | Farm decision. The meaning of each code is not checked. |

Two items the app acts on that have no verified source: the 12-hour rule for beef, and the 9-day window for breeding on heat in this farm's protocol. Both are farm practice; the app should label them that way.

---

## 3. Persona A at work (the twenty-something)

**Goals.** Know, from the phone, which cows need a shot, which are in heat, which straws are left and what the customer owes. Never type the same thing twice. See the whole season in one chart.

**Normal day.** Phone in the morning on the way to the barn. Opens the app on the first screen: today's catch list, a count of cows to breed, straws left for each sire. Ticks "Seen standing" from a tag on the phone. Breeds on the batch time. Takes a photo of the tank label to attach to the straw record. Afternoon: a short look at the customer's page to see if the invoice is ready.

**Peak day (heat season).** Ten to fifteen cows in heat in one morning. Needs the batch time before the technician asks. Needs one tap per cow to log a breed, undo on a wrong tag, and a warning if a sire is low. Wants the list to reshuffle as heats come in. Wants an alert, not a page to scroll, when a cow's window is closing.

**First screen.** Today's catch: steps due, cows to breed (with the batch time), pickups due, straws low. The first screen the code draws today is Business (`business-screen.tsx`), with "Need bred now" and "No group running" (the "Need bred now" label is at line 387, checked; the earlier line numbers 146, 161 and 375 were not checked and are removed). A group's catch list is in `breeding-group.ts` `catchList`. **Persona A needs the catch list first, not the four rooms.**

**How they enter data.** Tag tile tap for heat; "Bred" then bull then Undo; straw draw from a bull picker with search. Bulk: select several cows, record one heat time or one breed batch.

**What they expect the app to do.**
- Compute the breeding batch time from heat times (the app does this, `breedingBatches`).
- Hold the protocol and remind them. The app projects steps (`spec 5.2`, `SyncProtocol`).
- Warn on a sire with few straws and on a straw drawn twice.
- Export the breeding log and papers to CSV (spec section 6, Reports, and spec 5.2, Papers table).
- Show the customer their own page (portal).

**What would make them distrust it.**
- A wrong batch time that the technician then has to rework.
- A tank count that does not match the physical canisters, with no way to see what changed.
- A number that comes from a stale device after a sync.
- A calf whose sire is "unknown" with no reason shown.
- Any customer message sent by the app. The decision (Eli, 2026-12-07) says no message is ever sent automatically, so a draft is the most the app can do.

---

## 4. Persona B at work (the old hand)

**How he does it today.** A notebook in the shirt pocket. A pencil on a string. A list of cows by tag, with dates for heats and breedings written in a column. A tank book with a page per canister. He knows the cow by her walk and her bag. He reads a heat in the morning light from the gate. He knows which bull is best on which cow without a screen. He does not need a screen to tell him to breed a cow he can see is standing.

**The few moments where a screen could beat his notebook.**
1. When he has to find which straws are left for a bull, across canisters. A tank screen that shows straws left by sire in two lines is faster than counting in the dark.
2. When the customer calls and asks "did she take?" and he does not want to dig through the book. A tag search that returns the breeding and the preg check date in one line.
3. When the tank is low and he forgets to call for a fill. A reminder that comes to his phone as a text, not an app notice.
4. When the pickup and invoice need the day count. A printout of the days per cow.

**What he will accept.**
- One screen with big tag tiles and two taps to mark a heat.
- A link he opens from a text message that goes straight to his page, with no login. (The breeder link already does this: `apps/web/app/(breeder)/breeder/link/page.tsx`.)
- Print-outs: the catch list, the breeding batch times, the straw count by sire. Paper on the barn wall.
- The wall screen (kiosk) with the day's list.

**What makes him quit.**
- A login prompt, a password reset or an update in the middle of breeding.
- Small type or a menu he has to dig through.
- A screen that says "Nothing on today's list" while the page is loading (fixed in audit E3, per the audit).
- Having to type a whole cow record to log a heat.
- A tap that goes somewhere he did not mean, with no way back.
- Being told how to farm: a protocol that overrides what he knows, with no way to change it.

**His constraints.**
- **Hands**: wet, gloved, cold. Touch targets 44 px at least. Tiles, not text rows.
- **Eyes**: reading glasses. Type at least 16 px on the phone. Numbers large.
- **Sun**: screen must read at arm's length in bright light; a high-contrast theme for outdoors (the app's dark theme is not for sun, not checked).
- **Signal**: patchy at the back pen. Every screen must paint from what is on the phone already (the rule "nothing waits on the network", `feedback-no-network-waits-on-screens.md`).
- **Shared devices**: the barn tablet is shared with the owner and the hands. No individual logins on it.
- **Logins**: none. The breeder link is the model. It already does this (audit G1 to G3, fixed per the audit).

**What he needs said in his words.** "Seen standing." "Bred." "Straws left." "Pick up." "Did she take?" Not "ovulation event," "AI record," "preg-positive," or "service."

**Non-screen options.**
- **Print**: a daily sheet with the catch list, the batch time per cow and the straw count by sire, printed from the office at night. Source: nothing in the app prints this today (not checked for a print route; the spec's Reports list is CSV, spec section 6).
- **Wall screen**: the kiosk. Today it shows the group and heat watch (`apps/web/app/(kiosk)`, not checked in detail).
- **Text message**: the app drafts a text for Persona A to send, or the breeder's link sends a daily summary. The app cannot send a text (decision: no automatic messages to customers; farm alerts go to members only, spec section 6). A text from the farm's own number to the breeder is a different question and is not decided.
- **Phone call**: Persona B calls the office; Persona A types the heat and the bred into the app. This is the common case in the family and it must work without the app's friction.

---

## 5. Requirements

Priority: Must, Should, Could. "For": A, B or both. "In app today" uses Have, Partly, Missing with a file path. Requirements stay in the app's own language where it exists.

| ID | Requirement | For | Priority | How to test | In app today |
|---|---|---|---|---|---|
| AI-R1 | The group's catch list shows, at a glance, the protocol steps due, the cows to breed with the batch time, and the pickups due. | both | Must | Open the group on a phone with no signal; the list shows the same counts as the run sheet. | Have: `breeding-group.ts` `catchList`, `breedingBatches`; Partly on the first screen (`business-screen.tsx`). |
| AI-R2 | A heat sighting or a breeding is saved in two taps or fewer, from the tag, with Undo for 10 seconds. | both | Must | Time the tap sequence on a phone; Undo restores the prior state. | Partly: audit B25 "Bred to" flow fixed; Undo for straws (`ux-audit` line 712); check Undo on heat not checked. |
| AI-R3 | A cow bred with a straw draws one straw from that sire; refuses a draw over the count. | both | Must | Draw the last straw twice; second draw refused with a reason. | Have: `semen-inventory.ts` `drawStraw`. |
| AI-R4 | The tank screen shows, per sire, straws left by canister and cane in no more than two lines per row at 390 px. | B | Must | Load 88 sires at 390 px; no row over two lines. | Missing: audit B11 says six lines per sire, no search (`cattle-supplies-screen.tsx`). |
| AI-R5 | Liquid nitrogen level is recorded per tank with a date and a reading, and a reminder fires when the last reading is older than the tank's set interval. | both | Must | Enter a reading; wait past the interval (test clock); reminder appears in Today and as a notification. | Missing. Search of `apps/web/app/(admin)/admin/cattle` and `docs` found no nitrogen field. Only the straw count alert exists (`semen-inventory.ts` lines 120 to 124). |
| AI-R6 | A low nitrogen reading (below the set minimum) raises a red alert that names the tank and the straws in it. | both | Must | Enter 3 inches; alert names tank and straw count. | Missing (see AI-R5). |
| AI-R7 | A tank with a falling level or frost on the outside shows a "move the straws" task with the list of canisters. | both | Must | Enter two readings with a drop over the threshold; task lists the canisters. | Missing. |
| AI-R8 | The protocol steps include GnRH (Cystorelin) as a step for each cow, the same as CIDR and Lutalyse, so the catch list and the billing agree. | both | Must | Billing count of Cystorelin equals the count of GnRH steps logged. | Missing: billed at CIDR in and per AI (`group-billing.ts` lines 191 to 198) but not in `PROTOCOL_STEPS` (`breeding-group.ts` lines 350 to 351; checked: `PROTOCOL_STEPS` is `cidr_in`, `cidr_out`, `lutalyse` only). (checked) |
| AI-R9 | A breeding records the technician (a contact), the straw, the sire, the date and the group; a missing technician is allowed. | both | Must | Create a breeding with and without a technician; both save. | Have: `breeding-record.ts` `technicianId` (optional). |
| AI-R10 | A pregnancy check is due and shown 30 to 40 days after each breeding; the check records result open, bred or recheck and the method. | both | Must | Create a breeding; the check is due on day 30 and not before day 28 (warn). | Partly: `breeding-record.ts` lines 56 to 60 (fields); calendar preg check event (spec section 6); the 30 to 40 day window is not in code (not checked). |
| AI-R11 | A cow who comes back open starts a new attempt with its own due date; the old service leaves the calving watch. | both | Must | Preg check "open" then rebreed; one due date for the new service only. | Have: `breeding-record.ts` (attempts in spec 5.2); `breeding-group.ts` `currentBreeding`. |
| AI-R12 | The due date is 283 days from breeding by default, editable per breeding within 240 to 320 days. | both | Should | Breed; due date is +283; edit gestation to 290; due date moves. | Have: `breeding-record.ts` lines 40, 53 to 54, 172 to 175. |
| AI-R13 | A group's breeding batch time is the same on the phone, the run sheet and the kiosk. | both | Must | Compare three screens with one set of heat times. | Have: `breeding-group.ts` (one source); audit A3 fixed the count. |
| AI-R14 | The protocol's timing (CIDR, Lutalyse, heat watch start, breed days) can be changed per group by the farm, with the default kept. | both | Should | Change the heat watch start; catch list and calendar follow. | Partly: constants are fixed in `breeding-group.ts` lines 371 to 395; no per-group override. |
| AI-R15 | A customer sees their own breedings, straw, bull, date and preg check on their page without calling. | A (customer side) | Must | Log in as the customer; breedings list matches the farm's. | Have: customer page Breeding tab (decisions note; spec 5.2); portal, `apps/web/app/(account)`, not checked in detail. |
| AI-R16 | A draft note to the customer is produced for a pickup, a calf or an invoice, and sent only by the farm. | both | Must | Create a pickup; a draft appears; nothing is sent without a tap in the mail app. | Have: `lib/customer-draft.ts` (decisions note; spec section 6). |
| AI-R17 | A printed daily sheet for the group (catch list, batch times, straws by sire) can be printed from the office. | B | Should | Print from a laptop; one page; readable at arm's length. | Missing: no print route found (not checked fully). Spec section 6 lists CSV export only. |
| AI-R18 | The breeder's link works with no login, shows the group and the heat watch, and has no menu he must learn. | B | Must | Open from a text with no signal; catch list shows from the device's copy. | Have: `apps/web/app/(breeder)/breeder/link/page.tsx` and `apps/web/app/(breeder)/breeder/_components/breeder-screen.tsx` (both exist, checked). Partly: audit G4 (his office page is not linked from anywhere) is still open, not fixed (`docs/ux-audit-2026-12-09.md` line 210, checked); the earlier claim that G4 was fixed was wrong. |
| AI-R19 | Pickups are recorded per cow; a partial pickup keeps the drop-off open; invoice builds only when the last cow goes. | both | Must | Pick up two of five; invoice blocked; pick up the rest; invoice unblocked. | Have: `breeding-group.ts` `markCowsPickedUp`; spec 5.2. |
| AI-R20 | An invoice line for every billable item (yardage, CIDR, GnRH, Lutalyse, straws, shipping, storage) with a quantity field that can be typed. | both | Must | Build an invoice for a 3-cow group; each line matches the log; quantity typed. | Partly: `group-billing.ts`; audit B20 fixed. GnRH line exists but not as a logged step (AI-R8). |
| AI-R21 | Straws sold to a customer and stored in the farm's tank are billed as storage per half-year with the sire's name and the owner. | both | Should | Store 10 straws for an owner; storage line matches the tank. | Have: `group-billing.ts` lines 252 to 257, 275 to 278; `semen-inventory.ts` `ownerContactId`. |
| AI-R22 | Withdrawal days for each drug come from the product fridge, and the cow is flagged until the withdrawal ends. | both | Must | Give a drug with 2 withdrawal days; flag shows; flag clears on day 3. | Have: `health-screen.tsx` line 393; withdrawal flag per spec 5.2 (`HealthRecord`). US Lutalyse withdrawal to confirm (section 2). |
| AI-R23 | Interstate movement of sexually intact cattle 18 months and older, and of any dairy, show or rodeo animal, records an official eartag before the trailer leaves. | both | Must (the rule is in force since 5 Nov 2024; was "Should") | Mark an animal for interstate move without official ID; the app warns. | Missing in the cattle module and cattle screens (grep for official, calfhood, cvi, brucell found nothing, checked). Customer and contact intake forms not checked. |
| AI-R24 | A signed liability form and a boarding agreement are required before drop-off, and are visible to the customer as a sentence they can agree to. | both | Must | Drop off without a signature; the drop-off is blocked and says why. | Have: spec 5.7, `LiabilityForm`; audit H4 (agreement lines are fragments; "Ask Eli" open). |
| AI-R25 | Every disabled button says why it is disabled. | both | Must | Find a disabled button; hover or read the reason. | Partly: audit B24, C13. |
| AI-R26 | Every screen has empty, loading and error states, and a failed load never prints an empty-state sentence. | both | Must | Turn off the network; a failed load shows "Couldn't load. Try again". | Have: audit A13 and A19 fixed per the audit; Business draws from local store (`business-screen.tsx`). |
| AI-R27 | The app shows "sire unknown" with the reason and lets the sire be picked later; the calf follows. | both | Must | Save a breeding with no sire; list shows "sire unknown"; pick sire; calf pedigree updates. | Have: spec 5.2; decisions note. |
| AI-R28 | Everything the app writes can be exported to CSV: breedings, straws, tank readings, invoices. | A | Should | Export from the office; open in a spreadsheet; columns match the screen. | Partly: spec section 6 (CSV for all reports); tank readings missing (AI-R5). |
| AI-R29 | Onboarding: a new customer signs up and sees a usable home screen without choosing options; defaults hold. | A (customer) | Should | Sign up with defaults; sign-up succeeds. | Have: audit I1 fixed per the audit. |
| AI-R30 | Undo for every one-tap write, for at least 10 seconds, including a heat, a breeding, a pickup and a straw draw. | both | Must | For each write type, tap Undo within 10 s; record restored. | Partly: audit A23 ("partly fixed"); straws Undo (`ux-audit` line 712). |

---

## 6. Design

### 6.1 What both personas share
Both views read the same records underneath. There is no second data model.
- **Breeding group** (`BreedingGroup`, `GroupDropOff`, `GroupCowPlan`): name, start day, cows and their drop-off, plan per cow.
- **Protocol step** (`ProtocolStepLog`): cow, group, step, time.
- **Heat** (`HeatRecord`): cow, time, intensity.
- **Breeding** (`BreedingRecord`): cow, sire or straw, method, technician, date, group, preg check.
- **Calving** (`CalvingRecord`) and the calf (`Animal`).
- **Semen inventory** (`SemenInventory`): sire, straws, tank, canister, cane, owner.
- **Invoice** lines from `group-billing.ts`.

Persona A and Persona B see the same catch list and the same batch times. Only the layout, the type size and the tap count differ.

### 6.2 The view for Persona A
Screens:
1. **Today** (`/admin`): the catch list for the group first (steps due, cows to breed, pickups, low straws), then the rest of the farm.
2. **Group** (`/admin/cattle/group`): tabs for Owners, Heats, Feeding; the heat tab is the working view.
3. **Breeding log** (`/admin/cattle/breeding`): own herd only (decisions note).
4. **Semen tank** (`/admin/cattle/supplies`): sire list with search and straws left.
5. **Customer** (`/admin/customers/[id]`): breedings, calves, invoices, Call button.
6. **Reports**: CSV exports.

**First screen.** Catch list on top with three counts (steps due, cows in heat, pickups due); the batch time under the breed count; straws low, if any, below that. Nothing above the fold but the list.

**Three most frequent flows (tap counts are targets).**
1. **Log a heat.** Today → tag tile → "Seen standing". 2 taps. Undo appears for 10 s.
2. **Breed a cow on heat.** Today → "Breed" job → tag → "Bred" → sire from picker (search) → confirm. 4 taps, one search. Straw drawn automatically.
3. **Find a customer's cow and the bill.** Search → type the tag or the owner → customer page → Invoices tab. 3 taps plus a type.

### 6.3 The view for Persona B
Screens (as few as possible):
1. **Breeder link** (`/breeder`): one page, no login by link. Top: "Need bred now" tiles with the batch time. Below: the heat watch list and the feed line for the group.
2. **Tank** (a sheet within the breeder page): sire list with straws left, two lines per row.
3. **Office** (`/breeder/office`): the whiteboard and the day sheet. Only if Eli says yes (audit G4 "Ask Eli").

**First screen (phone).** Top: the day's date and the group name in one line. Then tiles, one per cow to breed, each tile the tag in large type and the batch time under it. Under the tiles: "Seen standing" and "Bred" buttons in the tile. No menu on the first screen; a single "Tank" button and a single "Print today" button at the bottom.

**Three most frequent flows.**
1. **Mark a cow seen standing.** Breeder page → tag tile → "Seen standing". 2 taps. A confirmation sits where his thumb is, with Undo.
2. **Breed a cow.** Breeder page → tag tile → "Bred" → bull tile (his own list, sorted by straws left) → "Bred to <bull>" → yes. 3 taps, no scroll.
3. **Check a straw count before the trailer.** Breeder page → "Tank" → sire tile shows "3 straws" in large type. 2 taps.

**Type size and target size.**
- Body text 16 px minimum on phone (the app's 14 px rule in the audit is too small for him; the rule says 14 px minimum content text, audit line 46).
- Tile targets 56 px or more, tag text 22 px or more.
- Buttons 44 px minimum; prefer 56 px.
- Numbers in tabular type at 28 px or more on the tank line.

**What is hidden from him.**
- Customer names beyond the owner's surname and the tag (the rule: customers' cattle show the owner's surname and tag; `feedback-customer-cattle-show-owner.md`).
- Money, invoices, deposits, QuickBooks.
- Protocol settings and gestation overrides.
- The customer list and requests.
- The whole calendar.

**What is printed or shown on the wall.**
- Printed: the day's catch list with batch times and the straw count by sire. One side of one page.
- Wall (kiosk): the group's heat watch and breeding batch times, big type, no tap needed.

### 6.4 Verdict: one view, two views, or a mode?
**Two views of one data model.** Persona B's screens are a different shape from Persona A's: he needs tiles, a short first screen and no menus; she needs search, a catch list with counts and the customer page. A single view with a "simple mode" setting would make the first screen serve neither well, and the audit's history shows the admin's dense screens already hurt him (audit B25, B11, B12, G1 to G5).

**What decides which view a person gets.** The link they open, not a setting. The breeder link (`/breeder`) is the view for Persona B; the admin app is the view for Persona A. Role decides what is visible inside each (the breeder role sees the group and the tank; the owner sees everything). A person can switch with a visible button ("Office") but the default is set by the link. A setting would be forgotten and would leave him on the phone's full app at the back pen.

Use a device check only for the kiosk (it is a tablet in the barn; Persona B may use it with the wall screen).

### 6.5 Wireframes (phone width, 390 px, plain text)

**Persona A, first screen (admin /admin, Today)**
```
+--------------------------------------+
| GalaxyFarm           Today   Search  |
+--------------------------------------+
| Group: December            Day 8     |
| [ 3 steps due ] [ 5 to breed ] [ 2 pick ]
+--------------------------------------+
| BREED BATCH 9:40 am                  |
|  Cow 14 (Smith)  Cow 22 (Smith)  ...  |
|  [ Breed ]                           |
+--------------------------------------+
| STEPS DUE                            |
|  CIDR out + Lutalyse   2 cows   [Do] |
+--------------------------------------+
| LOW STRAWS                           |
|  Bull A  2 left   [Find]             |
+--------------------------------------+
| Calendar  Animals  Farm  Business    |
+--------------------------------------+
```

**Persona B, first screen (breeder link /breeder)**
```
+--------------------------------------+
| December group          Fri Dec 11   |
+--------------------------------------+
|  BREED NOW                           |
|  +--------+  +--------+  +--------+  |
|  |  14    |  |  22    |  |  31    |  |
|  | 9:40a  |  | 9:40a  |  | 9:40a  |  |
|  |[Bred]  |  |[Bred]  |  |[Bred]  |  |
|  +--------+  +--------+  +--------+  |
+--------------------------------------+
|  WATCH FOR HEAT                      |
|  +--------+  +--------+              |
|  |  7     |  |  19    |              |
|  |[Seen]  |  |[Seen]  |              |
|  +--------+  +--------+              |
+--------------------------------------+
|  [ Tank ]              [ Print day ] |
+--------------------------------------+
```
Tiles are at least 56 px, tag numbers in large type.

---

## 7. Running it

**Who enters what and when.**
- The owner or office person: booking, drop-off, service choice, papers, invoices, pickups.
- The breeder (Persona B): heats seen, cows bred, straws drawn, feeding, the tank check (if he does it).
- The technician: breeding records and preg checks, or the breeder writes them as the technician calls them in.
- The farm: orders of semen, tank fills.

**Set-up and defaults.**
- Protocol default: CIDR day 0, Lutalyse day 7, heat watch day 9 morning, breed days 9 to 11 (`breeding-group.ts`).
- Gestation 283 days (`breeding-record.ts` line 40).
- Yardage, CIDR, GnRH, Lutalyse, straw storage default rates (`group-billing.ts` lines 38 to 46).
- No automatic messages to customers (decisions note).

**What the app does by itself.**
- Computes the catch list, batch times and due dates (`breeding-group.ts`).
- Projects due dates, calving windows and preg checks onto the calendar (spec section 6).
- Sends farm alerts to members only (spec section 6).
- Carries straws and charges to the invoice (`group-billing.ts`).
- Nothing today for nitrogen, nor for the GnRH step (gaps).

**With no signal.** Breeder page and catch list paint from the device's copy (audit A13, B1; `feedback-no-network-waits-on-screens.md`). Writes queue and sync later (spec section 3, local-first). Not checked how a queued breeding shows to the other person before sync.

**First five minutes.**
- **Persona B**: a text message with a link from the owner. He opens it on the phone. The breeder page shows the group with the batch times; he taps "Bred" once to learn it. No login, no install. One sentence from the owner: "Tap the tag, then Bred."
- **Persona A**: sign in, open Today, see the catch list. One tap on a tag to log a heat. Undo appears. A tour of the four rooms is not needed.

**What the two personas hand to each other.**
- Persona B phones the office with heats and breedings; Persona A types them in the same day. The app should accept one entry and show "entered by phone" so no one logs it twice.
- Persona A prints the catch list and the straw count each night; Persona B works from paper and enters from the breeder page at the end of the day.
- Persona B tells the office when the tank is low; Persona A orders semen and records the order. Today the order and the stock are in the app (`semen-order.ts`), the call is not.

---

## 8. Gaps against the app today

Ranked by harm to the service, not by effort.

1. **No liquid nitrogen record, no tank-level reminder, no "move the straws" alert.** Hurts: both (and the owners' straws). Evidence: no nitrogen field found in `apps/web/app/(admin)/admin/cattle` or `docs`; `semen-inventory.ts` has only straws and reorder threshold (lines 21 to 37, 120 to 124); spec section 6 lists "low semen inventory" only. Smallest change: a `TankReading` (tank, date, inches, by) and a Today card that fires when the last reading is older than the set interval or below the minimum set by the tank maker.

2. **GnRH is billed but not a protocol step.** Hurts: both (billing and the catch list disagree). Evidence: `group-billing.ts` lines 191 to 198 bill Cystorelin per CIDR in and per AI; `breeding-group.ts` lines 350 to 351 list only cidr_in, cidr_out, lutalyse. Smallest change: add `gnrh` to `PROTOCOL_STEPS` with its day, or a per-group flag; the billing count then reads the step log.

3. **The tank screen is a six-line-per-sire list with no search.** Hurts: B (and A in peak season). Evidence: audit B11; `cattle-supplies-screen.tsx`. Smallest change: sire name and "N straws" on line one, canister and cane on line two; search at the top; detail in a sheet. The bull picker already has search (audit B12 fixed).

4. **Withdrawal for Lutalyse is not verified for the US label.** Hurts: both (residue risk; a cow sold for beef). Evidence: only UK and Australian labels found (section 2); `health-screen.tsx` line 393 fills withdrawal from the product fridge. Smallest change: confirm the US label withdrawal (FDA SPL for Lutalyse, DailyMed) and set the default; say "check the label" on the product card.

5. **The breeder page has no print and no daily sheet.** Hurts: B. Evidence: `apps/web/app/(breeder)/breeder/*` (no print route found; not fully checked); spec section 6 (CSV only). Smallest change: a "Print day" button that prints the catch list, batch times and straws by sire, one page.

6. **Batch times are fixed to the 6 to 18 hour window and the 12-hour rule, with no way to say the farm's own practice.** Hurts: A (and B's judgment). Evidence: `breeding-group.ts` lines 394 to 395 and 740. The research on the AM/PM rule for beef is unclear (section 2). Smallest change: a per-group setting "breed at the batch time, or as soon as seen" and a note that the rule is the farm's choice.

7. **Pregnancy check due date is not shown as a 30-to-40-day window.** Hurts: both. Evidence: `breeding-record.ts` lines 56 to 60 (fields only); calendar event per spec section 6. Smallest change: a due range (day 30 to 40) on the calendar and the customer page, and a warning under day 28.

8. **Interstate official eartag is not checked at intake or at a move.** Hurts: both (legal). The rule is in force (section 2, checked). Evidence: no official-ID field in the cattle module or cattle screens (grep, checked); the customer and contact intake forms not checked. Smallest change: one intake question, "Official eartag? yes, no, not needed (under 18 months, beef)", and a warning on any interstate move.

9. **The breeder link and the admin app show the same catch list in different shapes, and the breeder's office page is unlinked.** Hurts: B. Evidence: audit G4; audit G5 (partly fixed). Smallest change: a two-item bar on the breeder page: Heat watch and Office, as the audit proposes, once Eli answers.

10. **No audit of who entered a heat or a breeding when entries come by phone.** Hurts: both (the handoff). Evidence: entries carry `createdAt` and `updatedAt` (`baseRecordSchema`, not checked in detail); no "entered by phone" marker in the breeding or heat schema (`breeding-record.ts` lines 143 to 160; `heat-record.ts` not checked). Smallest change: a "by" field on heat and breeding records, filled from the device's name.

---

## 9. Questions for the owner

1. **Which protocol does the farm run?** The code and the business note show CIDR and Lutalyse with heat-detection breeding and no GnRH step, but billing charges Cystorelin at CIDR in and at AI. Recommended default: the protocol is CIDR in day 0 with GnRH at CIDR in (as billed), CIDR out and Lutalyse day 7, breed on heat days 9 to 11 with timed AI as a fallback. Add GnRH as a step.
2. **Breed on the 12-hour rule, or as soon as seen?** Recommended default: keep the batch time as the default (it is what the farm does) and add "as soon as seen" as an option per group.
3. **Liquid nitrogen minimum and check interval.** Recommended default: check every 3 days in heat season and weekly otherwise; alert below 6 inches or at the tank maker's minimum, whichever is higher. Confirm with the tank maker.
4. **US Lutalyse meat withdrawal.** Recommended default: use the number on the US label; until confirmed, show "check the label" with no number.
5. **Does Dad see the office page?** Recommended default: yes for Heat watch, no for money. This is already the audit's "Ask Eli" (G4).
6. **Which carrier codes (TH, PHA, DS) are on the intake form, and does the app need to block them in the farm's own herd?** Recommended default: a yes/no per code on the animal record; warn at intake; a carrier of ours on either side of a pairing, or entering our breeding, is blocked (decision 74, spec line 831). Whether intake also blocks in our herd is open. Meaning of each code not checked.
7. **Are customers' cows ever moved interstate?** Recommended default: ask at intake; warn on a move across a state line. Relevant to the official-ID rule.
8. **Do owners want the app's storage charge per half-year on their straws?** Recommended default: keep the current rate and show it on the owner's page before they buy.
9. **Is a text message from the farm's number to the breeder wanted?** Recommended default: no automatic texts; a draft note only, consistent with the decision that the app never messages a customer on its own.

---

Overlaps for the combiner (checked): (1) the official eartag and CVI are one animal record shared with the cattle report and the show report; one field, three readers. (2) The customer's calves and the breeding-group cows are the same animals as the herd list; one animal record, not a group copy. (3) The withdrawal flag (Lutalyse here, any treatment in the herd) is one withdrawal board. (4) The catch list and the morning sheet are the same printed list as the cattle chute sheet; print once. (5) Straw storage and yardage billing sit in the same invoice as the show program's fees; one invoice builder. (6) Conflict (checked): the show report's section 6.4 proposes a per-person "Simple" setting for the view; this report's 6.4 says the link decides the view, and the cattle report's 6.4 agrees. The show report's section 9, question 8, is open.

Sources used (all reached through search results; the page itself was not always opened):
- Missouri Extension G02025, https://extension.missouri.edu/media/wysiwyg/Extensiondata/Pub/pdf/agguides/ansci/g02025.pdf
- Missouri Extension G02085, https://extension.missouri.edu/publications/g2085
- Missouri Extension G02042, https://extension.missouri.edu/publications/g2042
- Missouri Extension G02021, https://extension.missouri.edu/publications/g2021
- Carrington REC, https://www.ag.ndsu.edu/greenhouse/carringtonrec/center-points/2017/synchronizing-protocols-for-breeding-cows-and-heifers
- Purdue AS-575-W, https://www.extension.purdue.edu/extmedia/as/as_575_w.pdf
- UF/IFAS AN113, https://ask.ifas.ufl.edu/publication/AN113
- Dairy Herd, https://www.dairyherd.com/node/13337
- K-State Beef Tips, https://www.k-state.edu/news/beef-tips/articles/2022/04/proper-semen-handling-maximizes-fertility.html
- Semex tank management, https://www.semex.com/downloads/sitefiles/en/KC-SemenTankManagement1219.pdf
- Penn State Extension, https://extension.psu.edu/semen-tank-101
- Hoard's, https://www.hoards.com/print-article-32542-permanent.html
- Drovers, https://www.drovers.com/news/protecting-your-ai-investment-10-rules-proper-semen-handling
- UK VMD Lutalyse label, https://www.vmd.defra.gov.uk/productinformationdatabase/files/QRD_Documents/QRD-Auth_2887019.PDF
- Zoetis Australia, https://zoetis.com.au/all-products/portal-site/beef-dairy-sheep/beef-lutalyse.aspx
- 9 CFR 86.4, https://www.law.cornell.edu/cfr/text/9/86.4 ; Federal Register 2024-09717, https://public-inspection.federalregister.gov/2024-09717.pdf

Repo files read: `docs/galaxy-farm-spec.md` (sections 5.2, 5.7, 6, 7); `docs/ux-audit-2026-12-09.md` (A3, A5, A11, A13, B11, B12, B20, B25, G4, G5, H4, I1, I5, J1 and the legend); `docs/galaxyfarm-test-script.md` (business flow, lines 30 to 56); `packages/modules/cattle/src/domain/breeding-group.ts`; `semen-inventory.ts`; `breeding-record.ts` (grep and key lines); `group-billing.ts` (lines 26 to 46, 100 to 160, 163 to 278 in part); `apps/web/app/(admin)/admin/business/_components/business-screen.tsx` (grep); `memory/project-eli-decisions-2026-12-07.md`. Not checked: the kiosk, the portal pages in detail, the heat-record schema, the print routes, the calendar code, the sync queue.
