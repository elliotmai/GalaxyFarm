# Cattle ranching: processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: three pregnancy-check methods (blood test, ultrasound, palpation); a packer delivery takes no withdrawal override; the barn tablet has no PIN; the farm has no scale.

Scope: a small beef cow-calf herd, one family, a few dozen head, with customer cattle on the same place. Read-only review. Repo facts cite a file path (and line where it matters) or a spec section. Anything not checked says "not checked". Outside numbers cite a URL or say "expert judgment, unverified".

## 1. The work itself

### What the app says this farm does

- Spec 5.2 describes a breeding business (customer cows on synch protocols in "breeding groups") and the farm's own herd, plus a show-calf side. Sources: `docs/galaxy-farm-spec.md` 5.2; `docs/herd-records-mapping.md` (old herd sheets: Cow Info, Breeding Info, Calf Info).
- The breeding business is not a small add-on. A breeding group runs one synch round for several owners' cows: CIDR in on day 0, CIDR out and Lutalyse on day 7, breeding on heat over days 9 to 11 (spec 5.2, BreedingGroup).
- Cattle surfaces: `apps/web/app/(admin)/admin/cattle/` holds breeding, calving, group, health, pens, weights, feed, sales, supplies, invoices, risks, catalog, candidates, ancestors, roadmap, and the animal page `[id]`. Route list: spec section 7 (lines 476 to 492).
- Other surfaces that carry cattle work: `/admin/pastures` (rest status, zone care), `/admin/map`, `/admin/feed`, `/admin/chores`, `/admin/log`, `/kiosk` pen board and feed room, `/breeder` (a breeder's link for mark bred, needs bred, heat, feed), `/account/animals` (customer portal). Spec section 7.
- Scale and breeds: not checked against real herd counts. The audit gives "24 cattle" in its tap-test and "333 head" in a group count (A3). Breed mix is in the data model (`breedComposition`, spec 5.2). Maine-Anjou, Chianina, Shorthorn, Angus registries are modeled (spec 5.2).

### The yearly cycle (for a cow-calf herd in a temperate US climate)

Timing below is typical, not this farm's calendar. The farm's climate and calendar are not checked.

| Process | Trigger | Who, where | What gets written down and why | Paper today |
|---|---|---|---|---|
| Breeding season setup | Bulls out or synch day 0 | Owner, at the tank and the pen | Start date, sire or straw ID, cows in, bull ID, any protocol steps | Wall calendar, pocket book, the protocol card |
| Heat detection and AI | Standing heat seen, then breeding about 12 hours later | Owner or technician, in the lot, twice a day | Heat date and time, who bred her, straw, technician. Sire must be known for the calf's papers | Pocket book, later copied to the cow's card |
| Semen tank check | Monthly or before a breeding | Owner, at the tank | Straws on hand, tank level. Feeds the cost of a calf and a fresh order | Tank tag, a note on the fridge |
| Pregnancy check | About 30 to 60 days after breeding, or about 45 days after bull out | Vet or owner, in the chute | Result (bred or open), method, date. An open cow is culled or rebred. Rebred cows start a new attempt. | Vet slip, sometimes a note on the cow's card |
| Calving | Projected due date, with a 2-week watch window | Owner, at night, in the calving barn or pasture | Calving date, dam, calf tag, sex, birth weight, calving ease (1 to 5), assistance, calf alive or dead, colostrum given. Feeds the next calf's papers, the cow's calving interval and the calving ease EPD | Calving book (spiral), tag sheet, phone photo |
| Calf tagging and ID | Within the first days of life | Owner, in the pen | Ear tag number, color, any vaccination tag or tattoo, brand if the state requires one | Tag order sheet, the calving book |
| Calfhood brucellosis vaccination | Heifer calves between 4 and 12 months (federal range; some states narrower) | Vet or accredited vaccinator | Official vaccination tag and tattoo, the form (VS 4-26), date, lot. Required record for a heifer that moves or sells | Vet form, usually in a folder |
| Vaccination and deworming | Spring and fall, and at weaning | Owner, in the chute or the alley | Product, lot, dose, route, date, booster due, withdrawal end (if any). Feeds the vet's protocol and the buyer's health sheet | Notebook, the product box, a note on the tub |
| Weaning | At 120 to 210 days of age, usually in a window (spec 5.2 and the app's watch use 120 to 150 days) | Owner, at the chute, with a scale | Weaning weight and date. Weight plus birth weight gives the 205-day weight used by buyers and the association | Scale ticket, notebook |
| Grazing rotation | Each move between paddocks | Owner, on the four-wheeler or the truck | Date in, date out, pasture. Rest period before the next grazing | Pocket book, or nothing |
| Hay feeding and hay inventory | Each bale or each week | Owner, at the hay shed | Bales used, bales left, hay test results. Projects how long the hay lasts | Chalkboard, the feed-store whiteboard |
| Culling | Open after the pregnancy check, bad udder, poor temperament, age, a bad calf record | Owner, at the chute | Date, reason, sale or cull, destination. Feeds the herd's genetic record and the tax treatment of a sale | Notebook, sale-barn ticket |
| Sale | Sale barn date, private sale, or a truck to a buyer | Owner, at the barn and the truck | Buyer, price, weight, date, health papers, CVI if the animal leaves the state, ID tag numbers. Holding period for taxes (see Section 2) | Sale barn ticket, the CVI form, a receipt |
| Feed and water checks | Every day | Owner, from the pickup or the four-wheeler | Water checked, cattle counted, any animal off feed or lame. Missing an animal is the first sign of a problem | Usually nothing written; the owner counts in his head |
| Death | When found | Owner, in the pasture | Date, tag number, cause if known, vet visit, carcass disposal, sale or insurance claim. Feeds the herd count and any insurance or tax record | Notebook, the vet bill |

### Daily, weekly and seasonal jobs

- Daily: count the cows, check water and feed, check the calving pen or the cows near due, look for a lame or off-feed animal, check fences where the cattle are.
- Weekly: heat checks during the breeding season (usually twice a day for AI), hay count, a look at the tank level.
- Seasonal: breeding (spring or summer), pregnancy checks (late summer or fall), calving (late winter or spring, depending on the herd's program), weaning (fall), sale (fall), vaccination (spring and fall), hay (winter).

### Events

- A birth: at night, in the calving pen or the pasture. Written after the calf is up and sucking. Needs the calving record, the calf tag, a birth weight if there is a scale. Sometimes a second calf (twins). The app allows only one calf per calving (spec 5.2: "The calving flow makes one calf per calving, so twins are not yet supported"; `docs/herd-records-mapping.md`, "Twins, DOA" missing).
- A sale: a buyer asks for ID numbers, age, weight, vaccinations, the CVI if across a state line, and papers.
- A breakdown: not a cattle process; the fence, the truck or the squeeze chute is equipment (not checked in this report).
- A show: entry forms and deadlines, health papers, registration papers, a clip and feed program. Show calves are covered by spec 7 `/account/shows` and the GLXY program in spec 5.7. Not checked in depth.
- A sick animal: a treatment record, a withdrawal end date if the product has one, a call to the vet, a sale or cull decision. The treatment record is also the FDA's residue record.

### Records that a law, a buyer, a vet, a show or an insurer can ask for

| Who asks | What they ask for | Source |
|---|---|---|
| Federal animal disease traceability (APHIS) | Official eartag on sexually intact cattle 18 months and older moving interstate, and on dairy cattle and show or rodeo cattle; the ID number; movement records | APHIS final rule and FAQ (see Section 2) |
| Interstate movement (state animal health) | A certificate of veterinary inspection (CVI), usually issued within 30 days before movement, with the ID; a separate entry permit in some states | CDFA entry requirements; APHIS NVAP interstate movement guide |
| FDA and the slaughter plant | Treatment records that show product, dose, date, route, and the withdrawal end date. Slaughter before the withdrawal ends is illegal | FDA records guidance; FDA extra-label guidance |
| The vet | Treatment history, vaccination dates, breeding and calving dates, a pregnancy check result, a herd list | Vet practice requirements, not checked |
| A buyer or a sale barn | Age (birth date), birth weight and weaning weight, sire and dam, registration papers, vaccination history, ID tag, CVI, the cow's breeding record | Sale barn practice; not checked against a specific barn |
| A registry (AMAA, ACA and others) | Registration numbers for the calf and both parents, the calf's birth date, the breeder's record, and any DNA or parentage proof | Spec 5.2 (registrations[]) |
| The IRS | For cattle raised and held for breeding: the holding period (raised animals count from birth), the sale price, the basis, and Form 4797 treatment | IRS Pub 225 (see Section 2) |
| An insurer or lender | The herd list with ID numbers, deaths with a date and cause, a vet record, the herd's value | Not checked |

## 2. Numbers and rules the app must know

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| Gestation length, planning value | 283 days default, breed-configurable | Projected due date and calving window (spec 5.2; `packages/modules/cattle/src/domain/breeding-record.ts`, `describeGestation`) | Spec 5.2; recent averages run 278.6 days (large Angus AI dataset) and 280.2 days (retrospective Bos taurus set): https://www.k-state.edu/news/beef-tips/articles/2026/07/when-is-she-due-understanding-gestation-length-in-modern-beef-cattle.html and https://pmc.ncbi.nlm.nih.gov/articles/PMC10908381/ |
| Calving window opens | Two weeks before projected due date | `calvingWindow` (breeding-record.ts 184) and spec 5.2 | Spec 5.2; expert judgment, unverified |
| Ultrasound pregnancy check, earliest reliable day | 35 days in the app (`PREG_CHECK_EARLIEST_DAYS.ultrasound`, breeding-record.ts 231; the app counts from the breeding date) | Breeding watch and pregnancy check row (calendar.ts 152) | Missouri G2042 gives about 30 days after conception by ultrasound, with the count from conception (https://extension.missouri.edu/publications/g2042). The app's 35 counts from breeding, so the two are not the same count. A decision is needed (Section 9). (checked) |
| Palpation, earliest reliable day | 45 days (breeding-record.ts 233) | Same | Missouri G2042 (current text): skilled palpation from about 40 days after conception (https://extension.missouri.edu/publications/g2042); the same guide's earlier version said 35 days. Idaho: accuracy at 30 days or less is reduced (https://www.uidaho.edu/-/media/UIdaho-Responsive/Files/Extension/publications/bul/bul913.pdf?la=en). University of Florida AN394: before 45 days, rectal palpation by a licensed vet only (https://ask.ifas.ufl.edu/en/publication/AN394). The app's 45 is inside the range. (checked) |
| Blood test, earliest day | 30 days (breeding-record.ts 229) | Same | Expert judgment, unverified |
| "Visual" check, earliest day | 150 days (breeding-record.ts 233) | Same | Expert judgment, unverified. A visual check is not a pregnancy test. The value reads as a placeholder |
| Estrous cycle | 18 to 24 days, 21 as the middle | Heat predictions (`heat-record.ts` line 21) | Expert judgment, unverified (not searched) |
| Breed after standing heat | About 12 hours after standing heat is first seen; a heat counts for a day (AM/PM rule) | Breeding group (spec 5.2) | Spec 5.2 states the rule; the source was not checked |
| Weaning window | Eligible from 120 days, must be off by 150 days (app default) | `DEFAULT_WEANING_EARLIEST_DAYS` 120 and `DEFAULT_WEANING_LATEST_DAYS` 150 in `packages/core/src/weather/watch-settings.ts` lines 49 and 50; spec 5.2 | Expert judgment, unverified. Typical weaning in many programs is 150 to 210 days; not checked |
| 205-day weight, unadjusted | (weaning weight minus birth weight) divided by age in days, times 205, plus birth weight | `unadjusted205DayWeight` in `packages/modules/cattle/src/domain/weight-record.ts` lines 80 to 89 | Same formula as the BIF method: https://www.canr.msu.edu/news/calculating_calf_adjusted_weaning_weights_and_herd_indexes |
| Adjusted 205-day weight, valid age range | Weights valid for ages 160 to 250 days | Not in the app (the app computes for any age over zero) | https://www.canr.msu.edu/news/calculating_calf_adjusted_weaning_weights_and_herd_indexes |
| Age-of-dam weaning adjustment (BIF) | Dam age 2: +60 lb male, +54 lb female; age 3: +40/+36; age 4: +20/+18; ages 5 to 10: 0; 11 and older: +20/+18 | Not in the app (no age-of-dam code found; spec 5.2 lists it as future) | https://www.canr.msu.edu/news/calculating_calf_adjusted_weaning_weights_and_herd_indexes and https://www.beefresearch.ca/topics/animal-health-performance-record-keeping-level-3/ |
| Calving ease score | 1 to 5 (1 no help, 2 minor help, 3 major help or mechanical, 4 C-section, 5 abnormal presentation) | `calvingEase` in `packages/modules/cattle/src/domain/calving-record.ts` line 67 | NDSU Beef Tips: https://www.ag.ndsu.edu/dickinsonrec/archive/documents/grassland/beeftalk-articles/bt348.pdf. Definitions of 3 to 5 differ by source. The Beef Improvement Federation has 4 as C-section or surgery. The Angus Association excludes 5 from its calculations (https://aimsdata.angus.org/Nce/Documents/CedCemEpd.pdf). BREEDPLAN uses 1 to 6 and groups 3 and 4 (https://breedplan.une.edu.au/recording-performance/recording-calving-difficulty-scores-with-video/). The app should store which scale it used. (checked) |
| Dry matter intake, planning rate | 2.5 percent of body weight for excellent forage or lactating cows; about 1.5 to 2.0 percent for low-quality or mature hay | Hay projection (spec 5.3, decision 76; `herdDemand`) | UF/IFAS AN244: https://edis.ifas.ufl.edu/publication/AN244/pdf; Nebraska: https://beef.unl.edu/cattleproduction/forageconsumed-day |
| Hay as fed | Dry matter need divided by the hay's dry matter fraction, plus waste | Hay projection (not checked whether waste is counted) | Nebraska Extension (same URL as above) |
| Official ID for interstate movement | Sexually intact cattle and bison 18 months and older, all dairy cattle, and cattle of any age used for rodeo or shows; official eartag readable visually and electronically | No ID-standard field in the cattle module (not found by search of `packages/modules/cattle/src` and the cattle screens) | APHIS final rule: https://www.aphis.usda.gov/sites/default/files/traceability-final-rule.pdf; FAQ: https://www.aphis.usda.gov/sites/default/files/traceability-faq.pdf; eCFR 9 CFR Part 86: https://www.ecfr.gov/current/title-9/chapter-I/subchapter-C/part-86 |
| Calfhood brucellosis vaccination window | Heifers 4 to 12 months per the APHIS reference guide (checked). States vary: Montana 4 to 12 months by an accredited vet (checked); California has not required beef heifers since 1 Oct 2021 and requires dairy heifers (checked) | Not in the app | APHIS NVAP: https://www.aphis.usda.gov/brucellosis (checked); Montana: https://liv.mt.gov/_docs/Animal-Health/diseases/Brucellosis/Official-Vaccination-Protocols.pdf (checked); California: https://www.cdfa.ca.gov/ahfss/Animal_Health/Brucellosis_Info.html (checked). The exact age wording of 9 CFR 78.1 was not read (unverified). The earlier Oregon example and the 14-month claim are not used (unverified) |
| Interstate CVI timing | Often within 30 days before movement; state rules vary | Not in the app | CDFA entry requirements: https://www.cdfa.ca.gov/ahfss/Animal_Health/pdfs/BeefCattleEntryRequirements.pdf; NVAP: https://direct.aphis.usda.gov/nvap/reference-guide/animal-movement/interstate |
| Withdrawal end date | Treatment date plus the product's withdrawal days. No slaughter until it passes. The app shows the end date and flags the animal | `withdrawalEndDate` and `isUnderWithdrawal` in `packages/modules/cattle/src/domain/health-record.ts` lines 111 to 123; medicine default in `packages/modules/cattle/src/domain/med-inventory.ts` (spec 5.2) | FDA: adequate treatment records: https://www.fda.gov/animal-veterinary/animal-health-literacy/adequate-drug-treatment-records-help-ensure-food-safety |
| Extra-label withdrawal | The vet sets a longer withdrawal, with support; label times do not carry over | Not in the app (the app takes days from the product or the entry) | FDA extralabel guidance: https://www.fda.gov/animal-veterinary/antimicrobial-resistance/extralabel-use-and-antimicrobials |
| Sale under withdrawal | Blocked unless the owner overrides and gives a reason | `apps/web/lib/cattle-sale.ts` lines 120 to 140 | Farm rule in code; the law is the FDA line above |
| Booster due | A date field on each health record; a reminder projects it | `boosterDueOn` in `health-record.ts` line 79; `calendar.ts` line 284 | Vaccine label (not checked per product) |
| Holding period for cattle held for breeding | Unverified. The 24-month figure and the birth-date start were not confirmed in the IRS text, which was not read. Not stated as a rule anywhere in this report or the app | Not in the app | IRS Pub 225: https://www.irs.gov/publications/p225 (URL only; text not read) (checked) |
| Body condition score | 1 to 9 scale | Not in the app | Expert judgment, unverified (not searched) |
| Water need, lactating cow | Expert judgment, unverified | Not in the app | Not searched |

Other rules the app already carries: the risk checks in `packages/modules/cattle/src/domain/risks.ts` (not calved recently, rebreeds, premature calves, early calf deaths, impossible colors, frequent treatment, assisted births, missing vaccinations at line 358).

## 3. Persona A at work (the twenty-something)

Goals: stop writing the same fact three times; find any cow in three taps; see what is due this week without reading a calendar; get a clean record that a buyer or the vet can read without a phone call.

### A normal day

- Opens the app on the phone in the truck. First screen shows the day's jobs: the pregnancy check due, the calving watch, two withdrawals ending, a heat check. Taps one and marks it done. The app logs the time and the person.
- Logs a vaccination for a pen of heifers in one form: multi-select the animals, product from the medicine box, dose, booster date (the app projects it on the calendar, spec 5.2 `boosterDueOn`).
- Checks the hay projection on the Farm room. It shows the run-out date.
- Searches "Bess 214" and finds the cow, her calving record, and her next due date.

### A peak-season day (calving or breeding)

- Breeding: heat checks logged from the phone in the pen, twice a day. Breeding group screen shows the catch list ("cows to breed now"), with the protocol steps done and due. Spec 5.2; `apps/web/app/(admin)/admin/cattle/group/`.
- Calving: a night call. She opens the calving form, picks the dam from a short list of cows near due, enters date, calf tag, sex, ease score and birth weight. The calving record links to the breeding that answers it (spec 5.2). She can photograph the calf and the tag.
- Needs the sire on the calf's papers. If the sire is unknown, she expects a flag, not a blocked save (spec 5.2 "sire unknown").

### What is on her first screen

- The jobs due today and overdue, in plain words, one per row. No overview block to scroll past (standing rule: short screen tops).
- Calving watch: cows within the window, with days carried.
- Withdrawals ending this week, with the animal and product.
- A single search box, which finds cows, customers and pens.

### How she enters data

- One form per event, from wherever she is. Defaults: today's date, last-used product, the last pen.
- Bulk edits: pick several animals and log one treatment or weight for all of them. The app has a multi-select (spec 7 `/admin/log`, "select several to log one thing for all of them").
- Expects an Undo after every write (standing rule).
- Expects a CSV export of the herd and of the breeding and calving records. The herd list has a Papers table with CSV export (spec 5.2).

### What she expects the app to do for her

- Project due dates, calving windows, booster dates, withdrawal ends and weaning windows without being asked (spec 5.2, "derive, don't duplicate").
- Warn about: an open cow past a date, a cow with no vaccination record, an animal under withdrawal sent to sale, a calf with no tag, a sire that is unknown. The risk page covers this (`risks.ts`; `apps/web/app/(admin)/admin/cattle/risks/`).
- Know the craft: a sensible default for the preg check method, a 21-day heat cycle, a weaning window, and a clear text warning when a value is off (the app's 150-day "visual" check is an example of a value she would question).
- Produce a buyer packet from a page: ID, birth date, weights, sire and dam, vaccinations, the 205-day weight with the label "unadjusted" or "adjusted" (not checked: a printable buyer sheet exists).

### What would make her distrust it

- A projected due date that moves when she edits an old record without a note of why.
- A 205-day weight called "adjusted" when it is not. Quoting an unadjusted weight as adjusted is a real problem (`weight-record.ts` lines 76 to 79 already say so; the label must show).
- A withdrawal that clears on the wrong day, or a screen that says "cleared" when the record has no withdrawal at all. The app already separates "no withdrawal" from "cleared today" (`health-record.ts` lines 107 to 110).
- Data in one place and a different number in another. The audit's A3 ("333 head" for a 13-head group) is the kind of error that ends trust in a day.
- A cow's name and tag that change between screens (spec 5.2 and decision 71 fix this with "Name Tag").
- An app that asks her to pick a status for things that should be derived (a bred cow who is marked "open" on one screen and "bred" on another).

## 4. Persona B at work (the old hand)

### How he does it today

- A pocket notebook for the day's work, a spiral calving book in the barn, a wall calendar for the breeding season, the feed-store whiteboard for hay and feed counts, a tag sheet, and the vet's paperwork in a folder in the truck.
- He knows the cows by sight and by tag. He counts them from the truck. He calls the vet and the sale barn.
- He keeps a sire list in his head and on the back of a seed-company calendar.
- When he wants a number, he goes to the calving book or he asks his wife or his son.

### The few moments where a screen could beat his notebook

1. The calving night: he needs to write four things (date, tag, sex, calf alive) and he is in the dark with wet gloves. A voice or a single big button beats a notebook that is wet.
2. The chute day: he needs to know which cows got which shot, and the last time, without digging through a book. A list on a phone or a printed sheet by the chute does this.
3. The sale: a buyer asks for the birth date, the weaning weight and the vaccinations. He has them in three places. One printed sheet per animal, or a list on the barn wall, beats three places.
4. The withdrawal: he will not sell an animal that is under a withdrawal. He does not want an app to decide it, but a red line on the barn board would stop a truck from leaving with a cow that is not clear.
5. The hay count: the feed-store whiteboard already does this. A projection that reads the hay he has left and says how long it lasts beats a chalk count only if it is right the first time.

### What he will accept, and what makes him quit

- He will accept: a printed sheet, a whiteboard he can see from the gate, a phone call to the person who enters things, a text that says "Bess 214 calved, bull calf, alive", a big button on a barn tablet.
- He will quit on: a login, a password reset, a menu he has to find, a page that asks him to choose a status, small type, a screen that shows him a tip about how to farm, a number that looks different from the number he wrote down, any app that loses his entry.
- He will not explore. He will use one screen for one job, and only if it saves time on the first try.

### His constraints

- Hands: thick and wet or gloved in cold weather. Targets must be large (the standing rule says at least 44 px; for him, aim for 56 px or more and no two targets next to each other).
- Eyes: reading glasses in the barn and none in the truck. Type should be large (the app's type scale is not checked for a large mode).
- Sun: a phone screen is unreadable in bright sun. A printed sheet or a wall screen is better.
- Signal: patchy in the back pasture. The app is local-first (standing rule). No signal must still mean a saved entry, which the app already supports (spec 4.2 sync engine).
- Shared devices: a barn tablet (kiosk) that his wife or son also uses. The kiosk has a PIN unlock for destructive actions (spec 5.1 elevated tier).
- Logins: none. He will not type a password on the phone in the barn.

### What he needs said in his words

- "Calved," "bred," "open," "bull calf," "heifer," "tagged," "shot," "pulled," "sold," "dead," "hay left." Not "parturition," "gestation status," "synchronization protocol step 2." The app already speaks "bred," "open," "calved" (spec 5.2 and the herd records mapping).
- "Ready to sell" and "under withdrawal, not clear for the packer" in those words.
- Dates as "Tuesday the 14th," not ISO.

### Non-screen options

- Print: a chute sheet for the day (cows, last shot, what is due), and a sale sheet per animal. Printing from the app is partly there (the Papers table has CSV export; a print layout was not checked).
- Wall screen: the barn board showing the pens and the calving watch, read from the gate. The kiosk exists (spec 4.4, `apps/web/app/(kiosk)/`). It is already a wall or tablet screen.
- Text message: a two-line text to the person who enters the data. The app does not text (spec 7 and decision 78: drafts only; the farm sends them).
- Phone call: he calls the person in the house, who enters it. This is the main path for him, and the app must make it easy for that person (see Section 7).

## 5. Requirements

Priorities: Must, Should, Could. Status: Have, Partly, Missing. Persona: A, B or both.

| ID | Requirement | For | Priority | How to test | In the app today |
|---|---|---|---|---|---|
| CATTLE-R1 | Every breeding, calving, treatment, weight and sale record can be created, read, edited and deleted, with a confirmation and an Undo. | both | Must | Create each in the phone's log, edit it, delete it, undo | Have: spec 4.5; `apps/web/app/(admin)/admin/cattle/calving/_components/calving-screen.tsx` (audit A22 says calving had only Delete; marked fixed 2026-12-10 at `docs/ux-audit-2026-12-09.md` line 129 (checked)) |
| CATTLE-R2 | A calving saves with the breeding it answers, the dam, the date, the calf, the sex and the ease score, and the calf inherits the sire. | both | Must | Log a calving from a due cow; check the calf's sire and the breeding's "answered" state | Have: spec 5.2 CalvingRecord; `packages/modules/cattle/src/domain/calving-record.ts` |
| CATTLE-R3 | A calving can record twins, one service with two calves. | both | Should | Log twins; both calves are listed with their dam and sire | Missing: spec 5.2 ("twins are not yet supported"); `docs/herd-records-mapping.md` |
| CATTLE-R4 | Each cow shows her projected due date and calving window from her breeding, with the gestation length used. | both | Must | Breed a cow; check the projected date equals breeding plus gestation (283 by default) | Have: `breeding-record.ts` `projectedDueDate`, `calvingWindow` |
| CATTLE-R5 | A pregnancy check uses a method-specific earliest day, and a check before that day is refused or flagged. | both | Must | Log an ultrasound check at day 33; expect a warning | Partly: earliest days exist (`breeding-record.ts` 229 to 233). `pregCheckDue` returns a due date and never refuses or warns (checked, breeding-record.ts about 236 to 244). The 150-day "visual" value needs a decision (Section 9) |
| CATTLE-R6 | Every treatment with a withdrawal period shows the end date, flags the animal until it passes, and blocks a sale or a slaughter-bound move until it passes, with an owner override and a reason. | both | Must | Log a treatment with 28 days; check the flag, the sale block and the override | Have for sale: `apps/web/lib/cattle-sale.ts` 120 to 140; flag: `health-record.ts` 111 to 123; slaughter or packer move not checked |
| CATTLE-R7 | A treatment record keeps product, lot, dose with a unit, route, date, the person who gave it, and the withdrawal. A blank record is refused. | both | Must | Save a treatment with no product; expect a per-field error | Partly: audit A16 says a blank treatment saved; A16 status not shown as fixed |
| CATTLE-R8 | Each animal carries an official ID record: the official eartag number, the calfhood vaccination tag and tattoo, and whether the tag is official. | both | Must (for any animal that moves interstate or sells) | Enter an official tag; show it on the cow page and the sale sheet | Missing: no official ID field found in `packages/modules/cattle/src` or the cattle screens |
| CATTLE-R9 | The app lists, for each animal that will move interstate, whether a CVI is needed and whether it is within its 30-day window. | both | Should | Pick a buyer in another state; the list names the animals that need a CVI | Missing |
| CATTLE-R10 | A weight is labeled as unadjusted or adjusted, and the adjusted 205-day weight applies the BIF age-of-dam adjustment and is only computed for ages 160 to 250 days. | both | Must (before any weight leaves the farm) | Enter a weaning weight at 220 days with a 4-year-old dam; expect 592 lb per the BIF example (unadjusted 574 lb) | Partly: unadjusted only (`weight-record.ts` 80 to 89); no age-of-dam code; no age window |
| CATTLE-R11 | The app shows a weaning watch: calves eligible from a set age and the batch by window. | A | Should | A calf at 125 days shows as eligible | Have: `packages/modules/cattle/src/domain/weaning-watch.ts`; `packages/core/src/weather/watch-settings.ts` |
| CATTLE-R12 | A heat is logged in two taps from the pen, with the time of day, and the breeding is due 12 hours after the first sign of standing heat. | both | Must (breeding season) | Log a heat at 7 am; expect breed-by time at 7 pm | Have: spec 5.2 BreedingGroup and HeatRecord; `apps/web/app/(admin)/admin/cattle/group/_components/heats-panel.tsx` (audit A1 is a tap issue) |
| CATTLE-R13 | Every semen straw, tank and sire used in a breeding is recorded with its straw ID and its tank position. | both | Must | Use a straw; the straw count drops and the calf's sire is linked | Have: spec 5.2 SemenInventory |
| CATTLE-R14 | An open cow after a pregnancy check goes on a cull or rebreed list with one tap, and the record of the decision is kept. | both | Must | Mark open; the cow appears on the cull list; the decision is kept | Partly: risks page (`risks.ts`); a one-tap cull or rebreed decision not checked |
| CATTLE-R15 | A death records the date, the tag, the cause (free text or from a list), the vet visit and the carcass disposal. | both | Must | Log a death; check the herd count drops; the record shows in the death list with its cause | Have in part: spec 7 `/admin/log` Death; audit A15 (a pet death saves at once; cattle can be put back from the list) |
| CATTLE-R16 | A sale records buyer, price, weight, date, type (private, sale barn, auction, breeding stock), and the health papers handed over. | both | Must | Record a barn sale; the sale shows price per cow and per pound | Have: spec 5.2 SaleRecord; `apps/web/app/(admin)/admin/cattle/sales/` |
| CATTLE-R17 | A sale packet (one page per animal or one page per lot) prints with ID, birth date, weights, sire and dam, vaccinations and withdrawal status. | both | Should | Print the packet for a three-head lot; check the page count and the content | Missing or not checked: a print packet was not found; the papers table exports CSV (spec 5.2) |
| CATTLE-R18 | A chute sheet prints for the day: animals to handle, last vaccination, due shots and boosters, withdrawals. | B (A may also use) | Must | Print for a 30-head chute day; check that every due item appears | Partly: calendar and today's chores exist (spec 7 `/admin`); a print layout not checked |
| CATTLE-R19 | Hay projection uses all animals the plans feed, the bale stock and the feeding rate, and shows the run-out date. | both | Must | Change a bale count; the run-out date moves | Have: spec 5.3; decision 76 |
| CATTLE-R20 | The owner can see a list of cattle that are not on the farm (sold, dead, customer's cows gone home) without deleting them. | both | Should | Filter the herd to "on farm" and to "departed" | Have: spec 5.2; `apps/web/app/(admin)/admin/cattle/_components/herd-screen.tsx` |
| CATTLE-R21 | Any screen can be used with no signal, and entries wait in the phone or the kiosk and then send when signal returns. | both | Must | Turn off the network; log a treatment; turn it on; check the server has the record | Have: spec 4.2 and 1 principles; standing rule. Kiosk offline not checked |
| CATTLE-R22 | A customer's cow is transferred, not sold, and the owner sees her history on her own page. | both (owner and staff) | Must | Transfer a cow to a customer; check the original herd and the customer's herd | Have: decision 78; spec 5.2 OwnershipChange |
| CATTLE-R23 | A customer message (a pick-up note, a calving note) is a draft that the farm sends. The app never sends it by itself. | both | Must | Trigger a calving; confirm a draft and no sent message | Have: decision 78 (spec 7 and 5.2 "Calf born") |
| CATTLE-R24 | The app keeps an animal's pedigree back to the grandsire on paper, with external ancestors. | A | Should | Open the pedigree of a show heifer; check three generations | Have: spec 5.2 Pedigree; `apps/web/app/(admin)/admin/cattle/ancestors/` |
| CATTLE-R25 | A first-time user with a paper herd book can enter the herd in one list, from a sheet or a photo, and the app says what was not understood. | both | Should | Enter five cows from a sheet; check the errors per field | Partly: parsers in `packages/modules/cattle/src/domain/parsers/` (digital beef file); no paper import flow was checked. Sheets were not imported (`docs/herd-records-mapping.md`) |
| CATTLE-R26 | A buyer's or vet's record export includes the withdrawal end, the treatment and the date for each animal. | both | Should | Export a treatment history; check the columns | Partly: CSV exports exist for papers; treatment export not checked |
| CATTLE-R27 | Records that the law or a buyer may ask for are kept for at least the length the farm chooses, and deleted records are kept in Trash for 30 days. | both | Must | Delete a treatment; find it in Trash; restore | Have: spec 4.5 clause 4; `packages/core/src/entities/record.ts` line 73 |
| CATTLE-R28 | The owner can see the cost of each cow (feed, medicine, breeding) per year. | A | Could | Open a cow's P&L; check the totals against the purchase records | Have: spec 5.2 per-animal P&L (read model) |
| CATTLE-R29 | The app never asks the old hand to choose from more than five options at once on a phone. | B | Must | Test each form on a phone with thick gloves; count the choices | Not checked as a rule; audit items A17 and C12 show long lists and switches that do not fit a phone |
| CATTLE-R30 | Each list and form for cattle works at 56 px touch targets and 20 px minimum body text in a barn mode. | B | Should | Measure in the browser at 390 px | Not checked; the standing rule sets 44 px. The 56 and 20 px values are expert judgment, unverified (checked: this now matches section 6.3) |
| CATTLE-R31 | Tests a destination state or buyer requires (for example TB or brucellosis test results, or trichomoniasis where a state asks) are recorded per animal with date, lab or vet, and result. | both | Should | Enter a test result; show it on the cow page and the sale sheet | Missing for the test types named: a grep for "official", "calfhood", "cvi" and "brucell" in the cattle module and screens found nothing (checked). TB and trich fields were not searched (not checked) |

## 6. Design

### 6.1 What both personas share

Both personas use the same records underneath. Nothing about the data should differ between them:

- Animal (identity: tag, name, color, sex, birth date, owner), CattleProfile (breed, registrations, sire, dam, horns) (spec 5.2).
- BreedingRecord, CalvingRecord, HeatRecord, PregnancyCheck (a field on BreedingRecord, `pregCheck`).
- HealthRecord with the withdrawal end, MedInventory, WeightRecord, SaleRecord, ProcessingRecord.
- ZoneAssignment (pen or pasture) and the feeding plan.
- The derived lists: due dates, calving watch, weaning watch, withdrawal board, risks, breeding group catch list.

The two views read the same records. They differ in what is on the first screen, how many taps a write takes, how big the targets are, and what is printed.

### 6.2 The view for Persona A

Screens:

1. Today (the jobs due, one per row, with the calving watch and the withdrawals).
2. Animal search (one box for cows, customers, pens).
3. Cow page (tabs: overview, pedigree, breeding, health, weights, feeding, finance, photos) as spec 7 lists.
4. Log (one form per event, multi-select for a group).
5. Breeding (the season's workspace at a desk: heat, protocol, breedings, preg checks).
6. Herd list with a Papers table and CSV export (spec 5.2).
7. Calendar (spec 7).

First screen (Today): one row per due item, in this order: calving watch (days carried), preg checks due, withdrawals ending this week, boosters due, weights due, heat checks in breeding season, and the hay run-out date. Each row has one action on the right. No overview block above it.

Three most frequent flows, with taps:

| Flow | Steps | Taps |
|---|---|---|
| Log a heat | Today > "Heat check" row > pick cow (search by tag) > pick time (default now) > Save | 3 to 4 |
| Log a vaccination for a pen | Log > Treatment > select pen (all cows in it) > product (last used) > dose (default last) > booster date (default projected) > Save | 5 to 6 |
| Record a calving | Today > calving watch row > Calved > calf tag (type) > sex > ease score > birth weight (optional) > Save | 6 to 8 (not counted in the audit; estimate, not measured) |

Tap counts are estimates from the form structure, not measured on a phone. Measured counts for Weight and Treatment are in the audit (lines 79 to 98 of `docs/ux-audit-2026-12-09.md`).

### 6.3 The view for Persona B

Screens (as few as possible):

1. The barn board (kiosk or a phone in landscape): the day's chute list, the pens, the calving watch. Big type. Two colors only: due, and under withdrawal.
2. Calving button (one screen): Calved, with a big field for tag and two big buttons for sex and "alive".
3. Chute sheet (printed, one page).
4. Sale sheet (printed, one page per lot).

First screen (the barn board): the calving watch first, then the day's shots due, then withdrawals with the date, then the hay count. Nothing else. No menu on the first screen. A single "Log" button at the bottom edge with a voice entry if the phone allows.

Three most frequent flows, with taps (estimates, not measured):

| Flow | Steps | Taps |
|---|---|---|
| Record a calving at night | Barn board > calving watch row > Calved > tag (type 3 to 4 digits) > bull or heifer (two big buttons) > alive (one button) > Done | 5 to 6 |
| Give the day's shots | Chute sheet printed; he ticks by hand. The person at the house enters the list later (or the barn board shows the list and he taps each animal once) | 1 per animal on the barn board |
| Check the hay | Barn board > hay row shows bales left and run-out date, read-only | 0 |

Type and targets:

- Body text at least 20 px on a phone in barn mode (not checked; a guess for a 56-year-old reader).
- Touch targets at least 56 px with 12 px between them.
- Number entry by a large keypad, not the phone's small keyboard.

What is hidden from him: the menu, the reports, the customer pages, the feed projection detail, the breeding protocol steps, the pedigree, the risks page, the settings, the invoices, the drafts. He can see them through the calling person, not on his screen.

What is printed or shown on the wall: the chute sheet each morning; the calving watch and the withdrawal board on the barn wall (kiosk); the sale sheet per lot. Each printed sheet has the date printed at the top, as the old calendar does.

### 6.4 Verdict

Two views are needed, but they are two modes on the same records, not two apps.

- A single view with a simple mode and a full mode does not work for him. A "simple" switch still shows menus, and he will not find the switch. The phone's own layout is the problem, not the content.
- Two views with separate logins do not work either. The farm has to keep one record. A separate app for him splits the data.

Decision: one data set, two entry points.

- Persona A: the full app on her phone and the office laptop.
- Persona B: the barn board (kiosk or a tablet on the barn wall), a printed sheet set, and a phone that opens a short page (the breeder link pattern, `/breeder`, is the model: a link that opens one page, no login, spec 5.2 and spec 7).

What decides which view a person gets: the link he opens, not a setting. The barn tablet and the breeder-style link show the barn board and the calving button. The full app keeps a login. Role decides what can be written. A device setting that switches a phone to the barn view is a second choice; it can be left out of the first build.

The verdict is one line: two views for the barn and the office, one record.

### 6.5 Wireframes

Persona A, first screen, phone width (390 px):

```
+--------------------------------------+
| Today                      [search]  |
+--------------------------------------+
| CALVING WATCH                        |
| Bess 214   day 279   [Log calf]      |
| Dolly 6   day 276   [Log calf]       |
+--------------------------------------+
| PREG CHECK DUE                       |
| 7 cows, ultrasound day 35   [Open]   |
+--------------------------------------+
| WITHDRAWALS ENDING THIS WEEK         |
| Ruby 31  Dec 14   [Open]             |
+--------------------------------------+
| BOOSTERS DUE                         |
| Heifer pen 2, 9 head   [Log]         |
+--------------------------------------+
| HAY: 41 bales, runs out Jan 9        |
+--------------------------------------+
| [Today] [Animals] [Farm] [Business]  |
+--------------------------------------+
```

Persona B, barn board, phone in landscape or the barn tablet (kiosk), large type:

```
+---------------------------------------------------+
|  TUESDAY, DEC 14                        [print]   |
+---------------------------------------------------+
|  CALVING NOW                                      |
|  [ BESS 214 ]   due today   [ CALVED ]            |
+---------------------------------------------------+
|  SHOTS TODAY                                      |
|  Pen 2 heifers 9 head   [ DONE ]                  |
+---------------------------------------------------+
|  UNDER WITHDRAWAL (DO NOT SELL)                   |
|  RUBY 31   clears Dec 14                          |
+---------------------------------------------------+
|  HAY LEFT   41 bales   about 22 days              |
+---------------------------------------------------+
```

## 7. Running it

### Who enters what, and when

| Who | What | When |
|---|---|---|
| Owner (in the field) | Calving (on the barn board, or the phone), heat checks (phone or barn board), shots (barn board ticks, or the chute sheet) | Day and night, as it happens |
| The person at the house (the one who enters) | Enters the chute sheet, the sale details, the bills, the hay count, the customer's notes | Evening, from the sheet and the phone call |
| Vet | Pregnancy check results, vaccinations, treatment records (on a vet slip or a form), and the CVI | At each visit; the owner or the house person enters them the same day |
| Customer (portal) | Her cows' calves, requests, paperwork (spec 7 `/account`) | As needed; cannot write the farm's records |
| Sitter (house sitter) | Feeding and water checks, a counted list of cattle (spec 4 and 7 sitter pages, not checked here) | While away |

### Set-up and defaults

- Gestation 283 days by default, editable (spec 5.2).
- Pregnancy check method default: ultrasound (`breeding-record.ts` 228 and calendar.ts 80). The earliest days should be set by the vet, not by the app's default (Section 9).
- Weaning window 120 to 150 days (app default). The owner or the vet should set it per herd (`watch-settings.ts` 49 and 50).
- Hay: the rate is 2.5 percent of body weight for good forage; a lower rate for low-quality hay is set on the feed plan (Section 2).
- Withdrawal default: from the product in the medicine box (`med-inventory.ts`, `defaultWithdrawalDays`, spec 5.2).
- Official ID: not in the app (Section 8).

### What the app does by itself

- Projects due dates, calving windows, preg check days, booster dates, withdrawal end dates, weaning windows, run-out dates (spec 2 "derive, don't duplicate"; `calendar.ts`).
- Shows the risk checks (`risks.ts`).
- Creates the calf as a new animal when a calving is recorded, with the dam and the sire pre-wired (spec 5.2).
- Puts a calving watch on the calendar, with notification (spec 5.2).
- Does not send anything to anyone (decision 78).

### What the app should do and does not

- Carry a protocol. The synch protocols are named templates with day offsets (spec 5.2 SyncProtocol). The vet's protocol is the source; the app projects it.
- Copy the vet's vaccination schedule to every new heifer. Not checked.
- Remind about the CVI 30-day window before a sale across a state line (Missing).

### With no signal

- Every write is local first and sent when the signal returns (spec 4.2 and the standing rule). The barn board must work with no signal. Not checked on the kiosk.
- The printed chute sheet and sale sheet are the fallback. They print from the last synced copy. The print must show the time it was made.

### First five minutes

Persona A: sign-up is not needed for the owner's own account. She opens the app, sees Today with the due items, and logs one heat. The app shows the next due item. Standing rule: every screen has an empty state that says what to do next.

Persona B: the barn tablet is already set up by the person at the house. He sees the barn board with the calving watch, the shots for today, and the withdrawals. He taps one animal to see her record. He does not sign in. He is told what to do in one line: "Tap the cow, then Calved." He is shown a printed sheet by the chute. He does not need to know that a second view exists.

### What the two personas hand to each other

- He phones it in; she logs it. The barn board is the place where he sees what to do. She enters the calving and the shots the same day, and her entry is the record.
- She prints the list (chute sheet, sale sheet, withdrawal list) each morning or each evening; he works from paper and ticks it. She enters the ticks at night.
- He calls the calving in with the tag and the sex. She types it, and the app asks for the one thing missing (birth weight, or the calf's sire if unknown).
- For a sale, she prints the packet; he takes it to the barn or the buyer.
- He marks the bred cows on the barn board with one tap; she sees the breeding record on her phone.

## 8. Gaps against the app today

Ranked, the biggest first.

1. **No official ID record for animals (CATTLE-R8).** The app has `Animal.tagNumber` and `tagColor` (`docs/herd-records-mapping.md`, Herd ID row) but no official eartag, no calfhood vaccination tag or tattoo, and no CVI. A sale across a state line or a sexually intact heifer's move needs these. Hurts: both (the buyer and the vet). Evidence: no official ID field found in `packages/modules/cattle/src` or the cattle screens (search not exhaustive). Smallest change: add an optional `officialTag` and `officialTagVerified` on the cow and a calfhood vaccination field on the health record. Flag any animal over 18 months with no official tag in Today.

2. **Weights are unadjusted only (CATTLE-R10).** `unadjusted205DayWeight` (`weight-record.ts` 80 to 89) is correct as a formula, but the app has no age-of-dam adjustment and no age window of 160 to 250 days (MSU source). A buyer or a registry needs the adjusted weight. Hurts: both. Evidence: `weight-record.ts` 80 to 89, spec 5.2 ("future enhancement"). Smallest change: add the BIF age-of-dam table as a pure function next to `unadjusted205DayWeight`, return undefined outside 160 to 250 days, label the output "adjusted" only when it applies.

3. **Pregnancy check days disagree with extension sources (CATTLE-R5).** Ultrasound 35 days (`breeding-record.ts` 231) is later than the 30 days in an extension guide. The "visual" 150-day value (line 233) is a placeholder. Hurts: A (she will trust a number that is wrong) and B (a cow read open who is bred is sold or rebred). Evidence: `breeding-record.ts` 228 to 234; https://extension.missouri.edu/publications/g2042. Smallest change: have the vet confirm the three values for this herd and put the source in a comment; remove or relabel the "visual" option.

4. **Treatment and log entries can be blank or mis-targeted (audit A16, A17, A5).** Audit A16: a treatment saved with no product and "No withdrawal" printed partly, and no dose unit (`docs/ux-audit-2026-12-09.md` line 573 to 587). Audit A17: Treatment and Weight list only two cattle, not the herd. Audit A5: the log cannot find a customer's cattle. Hurts: B most (he cannot find the cow and gets a blank record), A also. Evidence: audit items A5, A16, A17, all marked fixed 2026-12-10 (`docs/ux-audit-2026-12-09.md` lines 112, 123, 124); the code fix was not checked (checked). Smallest change: refuse a treatment with no product or dose unit (the per-field error the spec requires, spec 4.5 clause 2), and make the cow picker search the whole herd plus customers' cattle.

5. **The packer gate is in the screen, not the record.** The app blocks a sale under withdrawal (`cattle-sale.ts` 120 to 140). The Processing tab on the sales screen (`sales-screen.tsx`, ProcessingTab, about lines 780 to 800) blocks a packer delivery under withdrawal, but any non-empty override reason lets it through; `processing-record.ts` has no withdrawal check of its own (grep, checked). FDA says the slaughter before the end is illegal. Hurts: both (legal). Evidence: `apps/web/lib/cattle-sale.ts`; `packages/modules/cattle/src/domain/processing-record.ts` (not checked for the withdrawal check). Smallest change: the processing record refuses a packer date earlier than the last withdrawal end, with the same override and reason.

6. **Twins and calving data loss.** One calf per calving (spec 5.2; `docs/herd-records-mapping.md`). Twins and a dead calf with no record lose the calf's birth data. Hurts: both. Evidence: spec 5.2 CalvingRecord; herd-records-mapping "Twins, DOA" missing. Smallest change: allow a second calf row on the same calving with its own tag and sex.

7. **Flush and embryo transfer have no record (herd-records-mapping).** "Flush" and "embryo" live in free-text notes. A flush, the embryo count and the frozen embryo are a cost and a calf's pedigree. Hurts: A (cost tracking) and B (the breeder's own list). Evidence: `docs/herd-records-mapping.md` ("Flush" missing; "Embryo" modeled as a fallback field). Smallest change: a flush record with date, donor, count frozen, and a link to the calves it made.

8. **Chute and sale printing not found.** No chute sheet and no sale packet were found. The Papers table exports CSV (spec 5.2), which is for A, not B. He will not read a CSV. Hurts: B most. Evidence: spec 5.2 (CSV only); no print layout found in `apps/web/app/(admin)/admin/cattle/` (a print match exists in `calving-screen.tsx` and `health-screen.tsx`, not checked). Smallest change: one printable page per day (chute sheet) and one per animal (sale packet), generated from the same records, with the print date at the top.

9. **Barn board and the person who enters it (spec 4.4, `apps/web/app/(kiosk)`).** The kiosk is a barn tablet with big-button boards, but the kiosk's calving and treatment entry was not checked. Audit E6: hay and eggs logged on the kiosk had no way to fix a mistake (fixed 2026-12-10, per the audit). Hurts: B. Evidence: spec 4.4; audit E6. Smallest change: put a calving button and a "shot done" tick on the kiosk's pen board, each with Undo (standing rule).

10. **Phone layout for a gloved hand (audit C12, B8, B10).** Switches with four or five parts do not fit a phone (audit C12). The cattle list's first animal sits at 571 px (audit B8). Weight entry takes eight taps (audit section "What a day looks like", line 87). Hurts: B most, A too. Evidence: `docs/ux-audit-2026-12-09.md` C12, B8, and the tap table at lines 79 to 98. Smallest change: a barn mode with 56 px targets and two-option switches, and a shortcut from Today to the calving and shots lists.

Ranking note: items 1, 2 and 5 are legal or buyer risks and should come first. Items 3 and 4 are trust problems. Items 8 and 9 are the two barn-day problems for Persona B.

## 9. Questions for the owner

1. Which official ID rule applies to this herd: does the herd sell or move interstate, and which animals are sexually intact and 18 months or older? Recommended default: store the official eartag for every animal now, and flag any sexually intact animal over 18 months with no official tag on Today.
2. Which pregnancy-check method does the vet use, and at what day? Recommended default: ultrasound from about 30 days and palpation from about 40 to 45 days after breeding, per Missouri G2042 and Florida AN394 (checked). The count start (conception or breeding) is a few days' difference and should be stated in the app. The vet's day is the final word. Remove the 150-day "visual" option or label it "not a pregnancy test".
3. Should weights for sale or for the registry be shown as adjusted? Recommended default: show both, label each, and show the adjusted weight only for calves between 160 and 250 days.
4. The packer already blocks a delivery under withdrawal, with the sale's override. Should a packer delivery keep an override? Recommended default: no override at the packer; slaughter inside withdrawal is illegal (FDA, per report).
5. Which buyers and sale barns need a CVI, and in what state? Recommended default: record the destination state on each sale and show a CVI reminder when it differs from the home state.
6. Does the herd need a printed chute sheet and sale packet? Recommended default: yes, one page each, printed from the last synced copy.
7. Does the owner want a barn-tablet mode for the calving night and the chute day? Recommended default: yes, on the barn tablet, with no login, and the full app keeps the login.
8. Does the farm keep twins and flush records now or later? Recommended default: later, after the barn board and the printed sheets.
9. Who may write a treatment, and who may see withdrawal details? Recommended default: anyone at the farm writes a treatment; the vet's record is kept by the house person; the customer sees only her own animals' withdrawal.
10. Should the holding period for raised cattle be tracked for tax? Recommended default: store the birth date (already stored) and the sale date; leave the tax treatment to the accountant, and do not state a rule in the app until the IRS text is checked.

Sources used (outside the repo):
- https://www.aphis.usda.gov/sites/default/files/traceability-final-rule.pdf
- https://www.aphis.usda.gov/sites/default/files/traceability-faq.pdf
- https://www.ecfr.gov/current/title-9/chapter-I/subchapter-C/part-86
- https://www.aphis.usda.gov/brucellosis
- https://direct.aphis.usda.gov/nvap/reference-guide/animal-movement/interstate
- https://www.cdfa.ca.gov/ahfss/Animal_Health/pdfs/BeefCattleEntryRequirements.pdf
- https://www.k-state.edu/news/beef-tips/articles/2026/07/when-is-she-due-understanding-gestation-length-in-modern-beef-cattle.html
- https://pmc.ncbi.nlm.nih.gov/articles/PMC10908381/
- https://www.canr.msu.edu/news/calculating_calf_adjusted_weaning_weights_and_herd_indexes
- https://www.beefresearch.ca/topics/animal-health-performance-record-keeping-level-3/
- https://www.ag.ndsu.edu/dickinsonrec/archive/documents/grassland/beeftalk-articles/bt348.pdf
- https://extension.missouri.edu/publications/g2042
- https://www.uidaho.edu/-/media/UIdaho-Responsive/Files/Extension/publications/bul/bul913.pdf?la=en
- https://ask.ifas.ufl.edu/en/publication/AN394
- https://edis.ifas.ufl.edu/publication/AN244/pdf
- https://beef.unl.edu/cattleproduction/forageconsumed-day
- https://www.fda.gov/animal-veterinary/animal-health-literacy/adequate-drug-treatment-records-help-ensure-food-safety
- https://www.fda.gov/animal-veterinary/antimicrobial-resistance/extralabel-use-and-antimicrobials
- https://www.irs.gov/publications/p225
- https://www.oregon.gov/oda/animal-health-feeds-livestock-id/animal-diseases/brucellosis/pages/vaccination-calfhood.aspx

Repo files cited: `docs/galaxy-farm-spec.md` (5.2, 5.3, 4.2, 4.4, 4.5, 7, decision log 71, 76, 78); `docs/herd-records-mapping.md`; `docs/ux-audit-2026-12-09.md` (A1, A3, A5, A15, A16, A17, A22, B8, B10, B13, C12, E6, lines 79 to 98); `packages/modules/cattle/src/domain/breeding-record.ts` (184, 228 to 234, 236 to 270); `calendar.ts` (80, 152, 270 to 291); `health-record.ts` (79, 107 to 123); `weight-record.ts` (76 to 89); `calving-record.ts` (33, 47, 67); `risks.ts`; `heat-record.ts` (21); `weaning-watch.ts`; `packages/core/src/weather/watch-settings.ts` (49, 50, 53, 61); `packages/core/src/entities/record.ts` (73); `apps/web/lib/cattle-sale.ts` (120 to 140); `apps/web/app/(admin)/admin/cattle/` (directory listing); `apps/web/app/(kiosk)/`.

Not checked: the processing record's withdrawal check; the kiosk's calving and treatment entry; any print layout; the sitter pages; the vaccine label for any specific product; the IRS Pub 225 text.

## Summary for the combiner

- Two personas need one record and two entry points: the full app for the twenty-something and a barn board plus printed sheets for the old hand.
- The biggest gaps are legal and buyer gaps: no official ID record, no adjusted 205-day weight, and an override that lets a packer delivery go ahead under withdrawal.
- Several numbers in the app (the 35-day ultrasound, the 150-day visual check, the 120 to 150-day weaning window) need the vet's confirmation.
- Overlaps for the combiner (checked): (1) the animal's official ID and its CVI are the same record the AI report needs for straws and the show report needs for registration papers; one official-ID field on the animal serves all three. (2) The withdrawal end and the sale block also apply to a show calf sold or a customer's cow leaving; one withdrawal board, not one per module. (3) The calving record feeds the AI report's attempt count and the customer's calf list; one record, three readers. (4) The chute sheet is also the AI service's day sheet; one printed list, not two. (5) Conflict (checked): the show report's section 6.4 proposes one view with a per-person "Simple" setting; this report's 6.4 and the AI report's 6.4 reject a setting and choose the link. The show report's section 9, question 8, is open for the owner. (checked)
