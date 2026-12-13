# Showing beef cattle: processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: no scale, so no weigh-in day; new show cattle will likely not be quarantined; customers' show cattle follow the owner's rule (bulls ringed by 8 months and gone by 10, heifers and steers gone by 12); shows are mostly entered by hand.

Scope: the show-calf program the farm runs for its own calves and for customers' calves. In the app this is the "show string" (route `/admin/glxy`, spec §7), the calf page (`/admin/glxy/[id]`), the owner page (`/account/shows`) and the barn day board (`/kiosk/program-day`). Sources read: spec §4.4, §5.7, §7, §12; README; UX audit 2026-12-09; the decisions note; `apps/web/lib/glxy.ts`; `apps/web/lib/glxy-portal-store.ts`; `apps/web/app/(admin)/admin/glxy/`; `packages/modules/business/src/domain/` (entities, billing, barn-day, schedule). Where a claim about the app is not backed by a file read here, it says "not checked".

Note on the farm's own name: the report says "the farm" and "the show program". Route paths are quoted because the spec and the code use them.

---

## 1. The work itself

The show year for a beef calf runs about 270 days on feed. The cycle below is the general one for a show steer or heifer; the farm's breed and show circuit set the exact dates. Show dates, entry deadlines, fees and class lists are expert judgment, unverified, and differ by show and by breed association.

### 1.1 Yearly cycle

| Stage | Timing (expert judgment, unverified) | What happens | Who does it, where | What has to be written down | Why it matters later |
|---|---|---|---|---|---|
| Choosing prospects | Fall to late winter, a few months before the show run | Look at calves at a sale, a breeder's barn or a pen. Check pedigree, frame, muscle, feet, disposition and the seller's health history. | Owner or buyer, in a sale barn, truck or pen | Prospect, price, seller, pedigree, registration status, what the seller says about vaccines and worming | The purchase price is the first cost of the show. Pedigree decides whether the animal can be registered in her class. The app has candidate records (`/admin/cattle/candidates`, not read here). |
| Arrival and quarantine | Day 0 to about day 14 | New calf is isolated, given a health check, vaccines and worming on a plan the vet sets. | Owner, barn | Arrival date, vaccines with lot and date, dewormer, any treatment and its withdrawal end | Withdrawal and vaccine dates are the legal record. A show or buyer can ask for them. |
| Identification | Early, and again before any interstate move | Ear tags (visual and, for interstate moves of covered cattle, electronic). Registration tattoo or DNA sample if the association needs it. | Vet or owner, chute | Tag numbers and colors, registration number and association, DNA sample ID and date | Interstate travel rule; registration transfers; show check-in. See §2. |
| Halter breaking | Starts on arrival or about two weeks after weaning; first days drag a halter; then short ties, then leading | Calf learns to lead, set up and stand. | Owner, barn or pen | Date the halter first went on, date she first led, date she first set up | The show judge sees the calf's manners first. A calf that cannot lead is the most common early failure. |
| Daily care | Every day, two or three times | Feed, water, wash or rinse, brush, walk, check feet and manure. | Owner or hired hand, pen and washrack | Feed fed, rinse done, weight, unusual behavior | Ration and gain drive show weight. Washing and hair care drive how the coat looks on show day. |
| Weigh-ins | Weekly or every two weeks | Weigh on the same scale, at the same time of day, with the same fasting rule. | Owner, scale | Weight, date, time of day, fasted or not | Average daily gain (ADG) shows whether the ration works. The weight class at show is set from the scale. |
| Hair program | Starts early enough to grow a coat for show; ends with clipping or blow-out | Feed for coat, wash with mild soap and conditioner, brush forward, blow dry, clip. | Owner, washrack, barn | Wash dates, products used, clipping dates | Coat quality is judged by eye on show day. |
| Exercise and training | Daily to weekly | Walk, trot, set up, stand, show stick work. | Owner, alley, ring | Training log by skill | Shows are won on set-up and handling, not only weight. |
| Entries | Show-specific deadlines, often 1 to 3 months before | Choose classes, pay fees, file registration or ownership papers, pay late fees if missed. | Owner or the farm, office or phone | Entry form copy, fee, confirmation, class number, deadline | A missed deadline is a lost show. Entry fees are a cost line. |
| Health papers for travel | 1 to 30 days before the trip, depending on state and show rules | Vet inspection and interstate health certificate (CVI or ICVI), vaccines the show requires, any test results. | Vet, office, phone | Certificate number, issue date, vet name, vaccines and dates, test results, state of origin and destination | Without the paper the animal may not enter the show. See §2. |
| Show box and packing | 1 week before | Halter, show stick, combs, brushes, clippers, fitting products, blankets, feed and water supplies, paperwork, folding chair, etc. | Owner, barn, truck | Checklist in the box; supply count | Forgetting one item on show day is the most common expensive mistake. |
| Hauling | Show day minus one to two days | Trailer loaded, calf haltered, bedding, hay, water. | Owner, truck, trailer | Departure time, arrival time, any stop | Shrink and stress change weight. |
| Show day | Day of show | Check in, wash or blow out, set up, walk ring, judge, results, sale or exit. | Owner, show barn, ring | Class entered, placing, premium, judge's comments, weight at check-in | Results go into the calf's record and into an owner's bill. |
| Sale or exit | After the show, or at the end of the program | Calf sold through a sale or private sale, or sent home to the owner. | Owner, buyer, packer | Sale price, buyer, date, final weight, withdrawal status | Sale price is income. Buyer and packer need the health and withdrawal record. |

### 1.2 Weekly and daily jobs (program, as the app's barn day models them)

The barn day in the app is a fixed routine written once for one barn (spec §8 v1.8 item 66; `packages/modules/business/src/domain/barn-day.ts`, `barnStepsFor`, lines 70–135). The routine is: in to the barn for breakfast, fans on; a washrack rinse at midday (a calf that cannot lead is rinsed tied in the chute); hair brushed forward, dried or tied wet under fans in summer; in the evening tied in the barn, Revive brushed in, walked to the outside pen, dinner. Weekends add a full soap wash, set-up with the show stick and halter, trailer loading, and ring walking. Summer adds a spray on the way in.

This is one barn's routine. Other barns run two rinses a day, weigh weekly, or use a different feed schedule. The app does not model a per-farm template; the spec's `ProgramSchedule` (spec §5.7) is a template with per-calf overrides, and the domain file exists (`packages/modules/business/src/domain/schedule.ts`). Whether the schedule UI is built is not checked.

### 1.3 Events

| Event | Trigger | Who | Where they stand | What must be written | Later need |
|---|---|---|---|---|---|
| A birth or a new calf | A cow calves or a calf is bought | Owner | Pen, chute | Calf's ID, sire, dam, DOB, color, sex | Registration, herd record, any future show |
| A sale | A buyer or a packer comes | Owner | Barn, office | Price, buyer, date, weight, withdrawal end | Bill, tax, packer's record |
| A breakdown | A calf goes lame, colicky or off feed | Owner, vet | Pen | Time seen, what was done, vet called | Vet record, withdrawal, sale decision |
| A show | Entry accepted | Owner, office | Truck, show barn | Entry, check-in time, class, placing, premium | Results, owner's bill, next year's entries |
| A sick calf | Fever, scours, pinkeye, ringworm, lice | Owner | Pen | Symptoms, temperature, treatment, withdrawal | Legal record; show eligibility (a calf on a show-day treatment may be scratched) |
| A treatment | Any drug | Owner, vet | Chute | Product, dose, route, date, withdrawal days, withdrawal end date | Food-safety record. FDA says records of treatment dates, drug, and when the withdrawal period ends must be kept. |

### 1.4 Records a buyer, vet, show, insurer or the law can ask for

- Animal identity: tag numbers, registration number, DNA sample ID, date of birth.
- Health: vaccine dates and lots, dewormer dates, any treatment, the vet's name, any test results.
- Interstate paper: health certificate (CVI or ICVI), the official ID numbers listed on it, the date issued. See §2.
- Withdrawal: product, dose, date, withdrawal days, end date. FDA advice (source in §2).
- Feed and rations: what was fed and when, mainly for the owner's own bill and for a buyer who wants to know what the calf ate.
- Weights and ADG: a scale record that a show can check against the class.
- Shows: entry, class, placing, premium, judge's remarks.
- Money: purchase price, feed and service charges per day, fees, sale price.

---

## 2. Numbers and rules the app must know

Rows that cite a source "(not opened)" or "search excerpt" come from search results only. Treat them as unverified until the page is read. The halter, feeding, gain and weight rows (70 to 74) are unverified for that reason (checked).

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| Interstate ID for cattle | Covered: sexually intact cattle and bison 18 months and older; all dairy cattle; and cattle of any age used for shows, exhibitions, rodeos or recreation events. A show calf is therefore covered at any age when it moves interstate to a show. The official eartag must be readable visually and electronically. Tags applied before 5 Nov 2024 stay official (checked). The earlier draft said show calves under 18 months were exempt; that was wrong (checked) | Any interstate move to a show, a sale or a bull or heifer over 18 months | APHIS final rule, Federal Register 9 May 2024, effective 5 Nov 2024: https://www.govinfo.gov/content/pkg/FR-2024-05-09/html/2024-09717.htm (checked); APHIS FAQ https://www.aphis.usda.gov/sites/default/files/traceability-faq.pdf (not opened) |
| Interstate health certificate and entry rules | A certificate of veterinary inspection (CVI) is required by the destination or origin state for most interstate moves; the 30-day validity window is common (Texas, West Virginia, California, Nebraska). Some states add a permit (California: an Interstate Livestock Entry Permit, valid 15 days). Some states add a TB or brucellosis test window (Michigan: TB test within 60 days for sexually intact cattle 2 months and older; Missouri: test within 30 days, with an exemption for certified herds). Tennessee requires an official CVI for every animal entering a fair, show or exhibition. Rules change by state and by disease status (checked, search excerpts only) | Interstate travel to a show, and any show that takes out-of-state cattle | Texas TAHC: https://www.tahc.texas.gov/news/brochures/TAHCBrochure_FAQ_ExhibitionEvents.pdf ; Tennessee: https://tn.gov/content/dam/tn/agriculture/documents/animalhealth/2024/Cattle%20Shows%20Guidance.pdf ; California CDFA: https://www.cdfa.ca.gov/ahfss/Animal_Health/pdfs/RodeoExhibitionRecreationalCattleEntryRqmts.pdf ; Missouri: https://agriculture.mo.gov/animals/pdf/exhib-req-cattle.pdf ; Michigan and Missouri TB windows as stated in the search excerpts (not opened) |
| Withdrawal period | Label withdrawal time for label use. For extra-label use the vet sets a longer withdrawal, often based on FARAD estimates (FARAD may be conservative). Never send an animal to slaughter inside its withdrawal. | Any drug given to a calf that may go to meat, which includes most show calves | FARAD: https://vetext.vetmed.ucdavis.edu/sites/g/files/dgvnsk5616/files/local_resources/pdfs/pdfs_beef/cca0901-FARAD.pdf (search excerpt, not opened in full); FDA records: https://www.fda.gov/animal-veterinary/animal-health-literacy/adequate-records-help-prevent-illegal-drug-residues-and-ensure-food-safety |
| Records of treatment | Date, drug, dose, and the date the withdrawal ends | Every treatment | FDA page above |
| Halter breaking start | Start on arrival, or about two weeks after weaning | Every new calf | Oklahoma State beef showmanship: https://extension.okstate.edu/fact-sheets/beef-showmanship |
| Halter first days | Let the halter drag 2 to 3 days, then tie for progressively longer periods | Every new calf | Mississippi State P2210: https://extension.msstate.edu/sites/default/files/publications/P2210_web.pdf |
| Feeding length | Show steers about 270 days on feed | Calves for a January to March show | Texas A&M beef skillathon: https://beefskillathon.tamu.edu/managing-for-show |
| Daily gain | 2.0 to 3.0 lb/day (skillathon page); 2.0 to 3.5 lb/day (Texas 4-H publication) | Planning a weight | Skillathon page above; Texas 4-H beef project: https://texas4-h.tamu.edu/project_page_beef-2 |
| January target weight | 1,100 to 1,300 lb, allowing for loss to training, fitting and hauling | Show-steer planning | Skillathon page above |
| Wash frequency and soap | Mild soap and conditioner; wash from arrival to show; washing helps stimulate hair growth | Hair program | AgriLife newsletter, January 2026: https://agrilifeextension.tamu.edu/wp-content/uploads/2026/01/January-2026.pdf; NC State youth guide: https://northampton.ces.ncsu.edu/wp-content/uploads/2014/12/A_Guide_For_Youth_Beef_Cattle_Exhibitors.pdf?fwd=no |
| Show-day weight class | Set by each show's rule book (age, weight, breed class) | Every entry | Expert judgment, unverified. Look up each show's rule book. |
| Entry deadline and late fee | Set by each show | Every entry | Expert judgment, unverified |
| Ring and breed-association registration | Set by each association; transfers, DNA and tattoo rules differ by breed (the farm's breeds are Maine-Anjou, Chianina and Shorthorn; see spec §1) | Registration and transfer | Expert judgment, unverified. Confirm each association's rule book before the app encodes any date. |
| Daily rinse | Once a day is common; some barns rinse twice | Hair program | The app's barn day uses one midday rinse (`barn-day.ts`). Expert judgment, unverified. |
| Bill: days counted | Day she came included; stops on the day she went home | Owner's bill | `packages/modules/business/src/domain/billing.ts` lines 20–60 |
| Own-herd departure rules | Bulls ringed by 8 months, bulls depart by 10 months, heifers and steers depart by 12 months | Client enrollments only | spec §5.7 rule table (farm rule, not a show rule). Note: spec says "your own calves bypass eligibility gates." |
| Customer's calf: under 6 months at drop-off, weaned, tagged | Hard validation at booking | Client enrollments | spec §5.7 rule table; enforcement in code not checked |

Gaps in this table: there is no verified source for show entry fees, deadlines, weight classes, premium amounts or the registration transfer timing. Those must come from each show and association before the app acts on them.

---

## 3. Persona A at work (the twenty-something)

### 3.1 Goals

- Know, at any time, which calves are on the program, what each has been fed, what weight she is at, and what the bill stands at.
- Never miss an entry deadline, a health certificate, or a withdrawal end.
- Get numbers out: ADG charts, weight by week, what the calves cost per day, what each show returned.
- Keep the animal record clean enough that a buyer, a show, or the owner can pull it without a phone call.

### 3.2 A normal day with the app

- Morning: opens the phone, lands on the show string card for today. Sees which calves have ticks left (the barn day ticks, from `/kiosk/program-day` or the calf's page). Taps the done steps in a row.
- Midday: takes a weight on a new calf, enters it on the calf page (the weight field opens the decimal keypad; audit item "Weight" fixed 2026-12-10). Expects the weight to show on a chart next to last week's.
- Evening: writes one note for the owner ("walked well, first time in the chute"), marks it visible to the owner. Expects the owner's page to update.

### 3.3 A peak-season day (January show run)

- Checks the entry list for next week's show. Expects a deadline countdown that asks for the fee and the health papers.
- Pulls the health certificate from the vet's email. Wants it attached to the show entry, not in a folder.
- Packs the show box from a checklist that already knows what the show needs, and sees what is low.
- Runs a bulk edit: sets the same wash step for six calves, or moves all calves to a new feed plan.
- At check-in, enters the class and weight, and at results enters placing, premium and judge's comments as structured fields.

### 3.4 What they want on the first screen

- The show string as a list with live status per calf: ticks left today, days to next show, last weight, bill so far.
- A single line for each upcoming deadline across all calves.
- A search box that finds a calf by tag, name or owner.

### 3.5 How they enter data

- Tap-first on the phone, keyboard-first on the laptop. Wants Enter to save and the next calf to open.
- Wants weights typed once and carried to the chart, the bill and the show entry.
- Wants a CSV export of weights and rations for the spreadsheet. Export: not checked in the app.

### 3.6 What they expect the app to do for them

- Remind them about deadlines, withdrawal ends and weigh-in days.
- Compute ADG and show which calves are behind their planned gain.
- Carry a ration from one calf to the next when the feed plan is the same.
- Show a withdrawal end on the calf and block sale to a packer while it runs.
- Make the owner's view public-safe with one toggle per note, which the app already does for notes (`progressNotes`, `glxy.ts` lines 142–156; `visibleToOwner`).

### 3.7 What would make them distrust it

- A bill that does not match the days on the program. The bill counts days inclusive and stops on the end date (`billing.ts`). A miscount is noticed at once by an owner.
- A weight on the chart that is not on the calf page, or the reverse. Two screens that disagree.
- Results typed as free text and then used for a premium total.
- An export that is missing the fields the owner sees.
- A calf whose owner is wrong on the barn board. Spec §8 v1.8 items 65 and 68 say customers' cattle show their owner's last name. A calf with no owner name shows "Their owner" (`glxy.ts` line 125), which is a fallback, not a name.

---

## 4. Persona B at work (the old hand)

### 4.1 How he does it today

- A wall calendar in the barn office with show dates, the entry deadline circled, and the vet's visit written on the day.
- A pocket notebook per calf, or a page per calf in a binder. Weights and days written by hand; the scale ticket stuck in the back.
- A feed-store whiteboard by the barn door for the day: who is rinsed, who is walked, who is on the trailer.
- Phone calls to the vet, the show secretary, the buyer, the trucker. He knows numbers by heart.
- He knows the calf by her look, her frame, how she moves in the alley. A number on a screen is a second opinion, not the first.

### 4.2 Moments where a screen could beat his notebook

- The barn day tick board: the same grid as the whiteboard, but it does not get wiped by the wind or lost when someone erases it by accident. Only if it is faster to tick than to write.
- The weigh-in: one number, one tap, and the calf's line on the chart. Not a form with seven fields.
- The show-day list: a single printed page with the calf's halter, class, check-in time and the box checklist.
- A deadline that comes to his phone as a text message 14 days out, with the amount and the place to send it.
- The bill: the owner asks what the bill is. He wants one number that matches what the owner has written down.

### 4.3 What he will accept, and what makes him quit

Accept:
- A wall screen in the barn, large type, that shows the barn day and does not need a login. The kiosk already does this (`/kiosk/program-day`, `barn-day-screen.tsx`; spec §4.4).
- A printed sheet, once a day or once a week, that lists the calves and what is due.
- A text message from the office, or a phone call to whoever enters the data.
- A tap that writes to the same place as the barn board and says "Undo" if he hits the wrong calf (spec §4.5 rules; UX audit toast items).

Quit:
- Any login, password or two-step code in the barn.
- Small type, menus inside menus, or a list he has to scroll past a summary to reach.
- An app that asks him for the same fact twice. The audit records a case where the sitter's dates were asked twice (F4, fixed 2026-12-10); the same thing on the show side would be fatal to his trust.
- A form that will not let him save a calf without a rate or a registration number he does not have.
- A bill that says "unpriced" when he knows the rate. (`billing.ts`: `unpriced` shows when neither rate is set.)

### 4.4 His constraints

- Hands: thick, gloved, wet. Targets at least 44 px (standing rule). A wet phone is not a phone he will use; the kiosk is the answer.
- Eyes: reading glasses. Type size at least 16 px on phone; large type on the wall.
- Sun: the barn door is bright. Screens need contrast in sun; the wall screen is the one he sees.
- Signal: patchy in the pens. The app is local-first (spec §4.2; README "PWA shell"), so it does not need signal to paint. He still needs the write to survive a dead spot.
- Shared devices: one tablet in the barn, one phone he carries. A barn kiosk has a PIN for elevated actions (spec §4.4).
- Logins: none in the barn. The kiosk pairs once and stays paired (spec §4.4).

### 4.5 What he needs said in his words

- "Calf" or the calf's name, not "enrollment" or "program".
- "Rinse," "walk," "tie," "set up," "wash," "trailer." These are in the barn day already (`barn-day.ts`).
- "Going home" and "went home," not "endedOn".
- "Bill" and "what she's owed," not "RunningBill".
- "Show" and "class," not "ShowEntry".

### 4.6 Non-screen options

| Option | What it does | Who runs it | Fits |
|---|---|---|---|
| Printed barn-day sheet | One page, the calves and their steps, boxes to tick | Persona A prints it from the calf list each morning | He ticks on paper; A types the ticks in later |
| Wall screen in the barn | The barn day as it already is, large type | Kiosk, no login | He reads it, the crew ticks it |
| Text message to the owner | Deadline reminders, weigh-in day, show-day check-in time | Persona A sets it up once; the app or a phone sends | He never has to open the app |
| Phone call to the enterer | He tells the number; she types it | Persona A | Weights, results, check-in times |
| Voice notes | He records a note; she transcribes | Persona A | Good for notes on the day |

---

## 5. Requirements

Priority: Must, Should, Could. "Have" means the code does this now with the file shown. "Partly" means part is built. "Missing" means no code found. Where the app part is not checked, the status says so.

| ID | Requirement | For | Priority | How to test | In the app today |
|---|---|---|---|---|---|
| SHOW-R1 | A show entry records show name, date, location, class, entry deadline, entry fee and whether the farm or the owner enters it. | both | Must | Create a show entry with a deadline 14 days out; the entry shows the deadline and fee | Partly. `ShowEntry` has `showName`, `showDate`, `location`, `requestUsToShow`, `approved`, `notes`, `result` only (`packages/modules/business/src/domain/entities.ts` lines 250–275). No deadline, fee, class or entrant field. |
| SHOW-R2 | Upcoming entry deadlines, health papers and withdrawal ends appear on the Today screen and as reminders 14, 7 and 1 days out. | both | Must | Set a deadline; confirm reminders on the screen and by text | Missing for show deadlines. Withdrawal ends exist as calendar rows (`packages/modules/cattle/src/domain/calendar.ts` lines 255–277). Show calendar rows not checked. |
| SHOW-R3 | A customer can enter a show, attach the fee and papers, and the farm sees it as a request. | both | Should | Owner submits a show from the portal; farm sees it in the show string | Missing. Spec §5.7 says `ShowEntry` is customer-created (spec line 352). `apps/web/lib/glxy-portal-store.ts` reads show entries; no write path found by search. |
| SHOW-R4 | Each calf has a weight history on the calf page, with ADG computed between weights and a chart. | both | Must | Enter three weights; the page shows the gain per day and a line | Partly. The calf page shows the last weight from the generic weight records (`apps/web/app/(admin)/admin/glxy/[id]/_components/calf-screen.tsx` lines 182–186, 296–298). No ADG, no chart. |
| SHOW-R5 | Weigh-in day is a step on the barn day that reminds when a weight is due. | both | Should | Set weekly weigh-in; barn day shows it on the due day | Missing. The barn-day routine (`barn-day.ts`) has no weigh step. |
| SHOW-R6 | Treatments on a calf record the product, dose, route, date, withdrawal days and the end date, and the calf page shows the end date until it passes. | both | Must | Add a treatment with 14 days withdrawal; the end date shows; the calf is flagged for sale until it passes | Partly. Health records carry `withdrawalDays` (`packages/modules/cattle/src/domain/health-record.ts` line 77). Whether a show calf's health records are visible on the calf page is not checked. |
| SHOW-R7 | A vaccine and health paper record exists for each calf with the certificate number, issue date and vet name, and can be attached to a show entry. | both | Must | Attach a CVI to a show entry; find it from the calf page | Missing for show travel. Spec §5.7 says medical records are "owner-provided records" (spec line 346); no code found for that. Not checked in full. |
| SHOW-R8 | Registration numbers, association and DNA sample dates are on the calf page and can be exported. | both | Must | Open a calf; registration shows; export lists it | Partly. The calf page reads registrations from the cattle profile (`calf-screen.tsx` lines 170–175). No DNA date field found in `packages/modules/cattle/src/domain/cattle-profile.ts` (search). |
| SHOW-R9 | Registration and ownership transfer deadlines per association show as reminders. | both | Should | Set an association's deadline; a reminder shows | Missing. Expert judgment, unverified on the timing. |
| SHOW-R10 | A show box checklist per show entry, built from supply items in the show-and-fitting category, shows what is packed and what is low. | both | Should | Build a checklist for a show; tick items; low items show | Partly. Supply items exist with category `show_and_fitting` (spec §5.11 line 405). No link to show entries found. |
| SHOW-R11 | Results are structured: class, placing, number of entrants, premium amount, judge's remarks. | both | Must | Enter a result; totals show premium by year | Partly. `ShowEntry.result` is one free-text string (`entities.ts` line 268). |
| SHOW-R12 | Sale of a calf records buyer, date, sale price, final weight and withdrawal status, and closes the bill. | both | Must | Sell a calf; the bill and sale record match | Partly. The "went home" action sets `endedOn` and stops the bill (`calf-screen.tsx` lines 240–265; `billing.ts`). No buyer, price or sale record. |
| SHOW-R13 | The feed ration for a calf is visible on her page and carries from one calf to another on the same plan. | both | Should | Assign a feed plan; page shows it; a second calf on the plan shows the same | Partly. `ProgramEnrollment.feedingPlanId` exists (`entities.ts`). Calf page ration display not checked. |
| SHOW-R14 | Daily feed and service rates per calf, with the bill counting days inclusive and stopping on the go-home day. | both | Must | Set rates; a bill of 3 days with rate 6.00 shows 18.00 | Have. `packages/modules/business/src/domain/billing.ts` lines 20–60; rates on `entities.ts`. |
| SHOW-R15 | An owner sees their calves' notes marked for them, milestones with dates, days worked, shows, results, photos and the bill. | both | Must | Log in as the owner; each item shows; a note not marked for owner does not | Have. `apps/web/lib/glxy-portal-store.ts` lines 36–72, 81–110. |
| SHOW-R16 | A barn day board works with no login on a paired kiosk, and each tick writes with a Undo. | both | Must | Pair a tablet; tick a step; undo it | Partly. `apps/web/app/(kiosk)/kiosk/program-day/barn-day-screen.tsx` exists and reads enrollments; Undo for a tick not checked. The README (line 139) still calls Program Day a placeholder; the code is not. |
| SHOW-R17 | The barn day and the show-day list can be printed for a wall or a clipboard. | B | Should | Print the day; each calf and step fits on one page | Missing or not checked. Print route not found by search. |
| SHOW-R18 | A text message or phone reminder goes to the person who enters data, for deadlines and check-in. | B | Could | Set a reminder; a text arrives | Missing for show reminders. Spec §4.4 and README line 327 say a barn kiosk does not subscribe to notifications; whether a person's phone gets push or text reminders is not checked. |
| SHOW-R19 | Every program write (tick, weight, treatment, result, sale) offers Undo for a few seconds. | both | Must | Make each write; a toast with Undo appears | Partly. Undo on "went home" (`calf-screen.tsx` lines 253–266). Undo on other writes not checked. Audit "toasts" items. |
| SHOW-R20 | Owner's bill matches what the farm sees in the calf's bill to the cent. | both | Must | Compare both pages for three calves | Have by construction (same `runningBill`). Verified by code, not by test run. |
| SHOW-R21 | The app shows a clear empty state when a farm has no calves on the program and says where to add one. | both | Must | Empty account; open the show string | Partly. Audit C11 (`docs/ux-audit-2026-12-09.md` line 172 in the table; section at line 1361, checked). The "empty in real data" note line numbers were not checked. |
| SHOW-R22 | The calf's page shows the program's halter color and the calf's name or tag, never only a database id. | both | Must | Open a calf by her page; title shows name | Have. `glxy.ts` lines 47–49, 51–67. |
| SHOW-R23 | For an interstate show, the entry records the destination state's papers: CVI number and issue date, any TB or brucellosis test with its date, and any entry permit. The entry warns when a paper is missing or older than the state window. | both | Must (when the calf travels) | Enter an interstate show with a CVI dated 40 days before; the entry warns about the window | Missing: no CVI, test or entry-permit fields in `packages/modules/cattle/src/domain/health-record.ts` (grep, checked) or in `ShowEntry` (`entities.ts` 250 to 272, checked). Window rules are per state (section 2, checked in search excerpts) |

---

## 6. Design

### 6.1 What both personas share

One set of records underneath, both views read and write the same data:

- Animal (tag, name, color, DOB, registration, owner).
- ProgramEnrollment (halter color, start, end, packages, feed plan, daily rates, `walks`).
- TrainingLog (barn-day ticks with `routineStep`; notes with `visibleToOwner`; milestones).
- WeightRecord (the generic weight history).
- HealthRecord (treatment, withdrawal, vaccine).
- ShowEntry (to be extended per SHOW-R1 and SHOW-R11).
- Attachment (photos, papers).

Nothing is duplicated for either view. The barn day tick, the printed sheet and the phone tick all write the same TrainingLog. This matches the code: the barn day is a tick written as a training log (spec §8 v1.8 item 66; `glxy.ts` `ticksOn`).

### 6.2 The view for Persona A

Screens:
1. Show string (`/admin/glxy`): a list of calves, each row with halter swatch, name or tag, owner, day number, ticks left today, last weight with ADG, next deadline, bill so far.
2. Calf page (`/admin/glxy/[id]`): tabs for Today, Weights, Health, Shows, Papers, Notes, Bill.
3. Show entries (new): a list of upcoming and past shows with deadline countdown.
4. Owner view (`/account/shows`): same as now, plus a request-a-show button.
5. Barn day (`/kiosk/program-day`): unchanged.

First screen: the show string list, with a top strip of the next three deadlines across all calves. No summary block above it (short-screen-top rule).

Three most frequent flows:

Flow A1, tick a calf's barn day from the phone:
1. Open the app (1 tap, the show string is the start page).
2. Tap the calf's row (1 tap).
3. Tap the first undone step (1 tap); repeat for each step, or tap "Tick the rest of midday" (1 tap).
Total: about 3 taps for one step; 4 taps for a whole part of day.

Flow A2, enter a weight and see ADG:
1. Tap calf row (1).
2. Tap Weights (1).
3. Tap Add weight (1); type number (keypad opens with the field focused; 0 taps); tap Save (1).
Total: 4 taps. The chart and ADG update on the same screen.

Flow A3, enter a show result:
1. Open show entry from the list (1).
2. Tap Add result (1).
3. Enter class, placing, entrants (typed; 0 taps), premium (typed), tap Save (1).
Total: 3 taps and typing. Today this is one free-text field (SHOW-R11).

### 6.3 The view for Persona B

Screens (as few as possible):
1. Barn day wall screen (`/kiosk/program-day`): calves in rows, steps in columns or a grid, big type. Already built.
2. Today on the phone: a single list of calves with what is due today and what is due this week. Nothing else above it.
3. Calf page: one screen, the weight, the last treatment, the bill, the halter. Everything else under Show.

First screen (phone): the list of calves, each row showing name or tag, halter swatch, the one thing due today. No overview block.

Three most frequent flows:

Flow B1, tick the barn day from the wall (no login):
1. Walk to the wall screen; it is already on (0 taps).
2. Tap the calf's cell for the step (1 tap). Done.
Total: 1 tap per step. Undo for a wrong tap: 1 tap on the toast.

Flow B2, weigh a calf:
1. Open phone; tap calf row (1).
2. Tap Weight (1).
3. Type weight (keypad opens; typing only).
4. Tap Save (1).
Total: 3 taps and a typed number. Must not ask for context, method or any optional field.

Flow B3, what is due this week (for the phone call to the office):
1. Open the phone to Today (0 taps; it is the first screen).
2. Read the list. Nothing to tap.
Total: 0 taps. The office enters what he reports.

Type size: 18 px body on phone, 24 px for names on the wall. Target size: at least 56 px on phone for the main tick, 44 px minimum everywhere (standing rule).

Hidden from him: ADG, charts, the bill breakdown (feed and service), the rates, the export, the entry form, class fields, photos. One tap away under Show, never on the first screen.

Printed or on the wall: the barn day grid (kiosk). A printed show-day sheet with calf, halter, class, check-in time and the box checklist (SHOW-R17). A weekly printed list of calves and due items, if he asks for one.

### 6.4 Verdict

Two complete views are not needed. One data model and one view with a simple mode is the right answer, plus the wall screen that already exists. (checked: this conflicts with the cattle report's 6.4 and the AI report's 6.4. Both say a simple-mode setting does not work for the old hand, and the AI report says the link, not a setting, decides the view. The conflict is open; see section 9, question 8.)

Why: the same records underneath are what makes the bill, the owner's page and the barn day agree. Two separate apps would drift, and the spec's principle is one Animal model (spec §2). The barn wall screen is already a different view, built for him, and that is enough separation for show work. The phone needs one simple mode: a calf list, a tick, a weight, and nothing else on the first screen. The full mode (ADG charts, shows, papers, bill breakdown) is the second level under each calf.

What decides which view a person gets:
- The device. A paired kiosk gets the barn day. No login.
- A setting per person: "Simple" shows the list, the tick and the weight; "Full" adds the tabs. Default for the old hand is Simple; default for the twenty-something is Full.
- The link they open. The owner's link goes to `/account/shows` only.
- Role: owner sees Full; member sees Simple by default, changeable.

### 6.5 Wireframe sketches (phone width, 390 px)

Persona A, show string:

```
+------------------------------------------+
| Show string                    [search]  |
| Next: Entry Jan 12 (3 calves) · Papers 2 |
+------------------------------------------+
| (swatch) Calf 6001A       Day 84  ADG 2.6|
|   3 steps left · Next weigh Fri · $412   |
+------------------------------------------+
| (swatch) Kessler 52        Day 31  ADG 2.1|
|   Papers missing · Entry Jan 12 · $188   |
+------------------------------------------+
| (swatch) Calf 6003B       Day 9   ADG --  |
|   Halter check today                     |
+------------------------------------------+
| [Cattle] [Barn] [Show] [Calves] [More]   |
+------------------------------------------+
```

Persona B, phone Today:

```
+------------------------------------------+
| Today                                    |
+------------------------------------------+
|                                          |
|  Calf 6001A                              |
|  Halter. Rinse. Tie.                     |
|                                          |
|  [ Weigh her ]        [ Done ]           |
|                                          |
+------------------------------------------+
|  Calf 6003B                              |
|  Halter check                            |
|  [ Done ]                                |
+------------------------------------------+
|  Next: weigh Friday                      |
+------------------------------------------+
```

Persona B, barn wall (tablet landscape, 1366 px):

```
+-------------------------------------------------------------------+
| Barn day                                              Sat, Jan 9  |
+-------------------------------------------------------------------+
| Calf      | In  | Breakfast | Rinse | Hair | Tie | Revive | Out  |
+-----------+-----+-----------+-------+------+-----+--------+------+
| 6001A     | [X] | [X]       | [ ]   | [ ]  | [ ] | [ ]    | [ ]  |
| 6003B     | [X] | [ ]       | [ ]   | [ ]  | [ ] | [ ]    | [ ]  |
| Kessler 52 | [ ] | [ ]       | [ ]   | [ ]  | [ ] | [ ]    | [ ]  |
+-----------+-----+-----------+-------+------+-----+--------+------+
```

---

## 7. Running it

### 7.1 Who enters what, and when

- Owner or hand: daily ticks, daily rinse, weights at the scale, treatments on the day.
- Office or the second person (the persona who enters): show entries, deadlines, health papers, results, sale records, registrations.
- Vet: vaccine and treatment records, health certificate, withdrawal end, sent as a photo or by phone to the office.
- Customer: their own notes marked for them, their request to show, their paperwork (portal).

### 7.2 Set-up and defaults

- Program defaults: one routine (barn day) per barn. Per-calf `walks` flag and rates. Default halter color is black (spec §5.7; `DEFAULT_HALTER_COLOR` in `entities.ts`).
- Set-up that should be a default: the show calendar (deadlines by show), the vaccine list the farm uses, the feed plan for each calf's age. None found as defaults in code; not checked fully.

### 7.3 What the app does by itself

Built: the barn day steps for each calf by date, season and weekend (`barn-day.ts`); the bill runs by days (`billing.ts`); the withdrawal calendar row for a treatment (`calendar.ts`).

Should do: deadline reminders, weigh-in day, ADG alerts, a carry-over of a ration from one calf to the next, a carry-over of last year's show box list.

### 7.4 No signal

The app is local-first (spec §4.2). Ticks, weights and notes write on the device and sync later. The kiosk works with no signal but its pull and write follow the sync cycle (spec §4.4). The risk is the write not reaching the office before the phone is lost. The barn wall keeps the record on its own tablet. Not checked: whether a barn kiosk keeps writes through a reboot.

### 7.5 First five minutes

Persona A: signs in; sees the show string with the example calves; adds one calf from the list; sets a show deadline; gets a reminder. Target: under five minutes, no tutorial.

Persona B: the owner or the office signs him in once, on a phone he carries, in the kitchen (not the barn). Then he sees the Today list and nothing else. He ticks one step with the person who set it up beside him. Target: one tick done, the Undo understood, before he goes back to the pen.

### 7.6 What the two personas hand to each other

- He calls the weight and the rinse times to the person who enters them, or he tells the office by text. She types them.
- She prints the show-day list. He works from paper. She types the results after check-in.
- He ticks on the wall; she checks the ticks at the end of the day.
- She sets the reminders; he gets the text on his phone.

---

## 8. Gaps against the app today

Ranked by how much each one hurts a show calf's record or a show.

1. **Show entries have no deadline, fee, class or entrant fields.** Hurts both. Evidence: `packages/modules/business/src/domain/entities.ts` lines 250–275. Smallest change: add `entryDeadline`, `entryFee`, `classNumber`, `enteredBy` (farm or owner) and a reminder row on the Today list.
2. **No show calendar reminders at all.** Hurts both. Evidence: SHOW-R2; the calendar only has withdrawal rows (`calendar.ts` lines 255–277). Smallest change: one calendar row per `entryDeadline` and per papers-due date, shown with the withdrawal rows.
3. **Customers cannot enter a show.** Hurts A and the owner. Evidence: spec §5.7 line 352 says customer-created; `glxy-portal-store.ts` is read-only; no write path found. Smallest change: a "Request a show" form in `/account/shows` writing `ShowEntry` with `requestUsToShow: true`.
4. **Results are one free-text string.** Hurts A most, and the owner who wants a premium total. Evidence: `entities.ts` line 268. Smallest change: `placing` (number), `entrants` (number), `premium` (money), `result` stays for the judge's remark.
5. **No weigh-in, no ADG.** Hurts both. Evidence: `calf-screen.tsx` lines 182–186 shows only the last weight; the barn day has no weigh step (`barn-day.ts`). Smallest change: a "Weigh" step on the barn day that opens the weight form with the number field focused, and an ADG line under the chart.
6. **No health paper trail for show travel.** Hurts both, and it is a legal exposure. Evidence: spec §5.7 line 346 says owner-provided records; no code found for them (not fully checked); the health record model has `withdrawalDays` but no certificate number or ICVI fields (`packages/modules/cattle/src/domain/health-record.ts`). Smallest change: a "Health paper" attachment type with certificate number, issue date and vet name, shown on the calf page and on the show entry.
7. **Sale is "went home" only.** Hurts both. Evidence: `calf-screen.tsx` lines 240–265 sets `endedOn`; no buyer, price, weight-out or withdrawal status. Smallest change: a "Sold" dialog with buyer name, price, date, final weight and withdrawal-end check, which closes the bill with a final line.
8. **Show box is not connected to shows.** Hurts A and B. Evidence: supply category `show_and_fitting` exists (spec §5.11 line 405); no link to a show entry found. Smallest change: a per-show checklist seeded from the supply items in that category.
9. **Registration and DNA dates are read-only on the calf page.** Hurts both at the show check-in. Evidence: `calf-screen.tsx` lines 170–175; no DNA date field in `cattle-profile.ts` (search only). Smallest change: a DNA sample date and association on the registration row.
10. **The barn day is documented as a placeholder.** Hurts the people who read the docs. Evidence: README line 139 says Program Day Sheet "stays an honest placeholder"; `apps/web/app/(kiosk)/kiosk/program-day/barn-day-screen.tsx` is built. Smallest change: correct the README line. Not a user-facing harm; listed because it misleads whoever reads the map. (checked: README line 139 has the "honest placeholder" text and `barn-day-screen.tsx` exists under `apps/web/app/(kiosk)/kiosk/program-day/`.)
11. **Interstate show paperwork has no fields.** Hurts both, and it is a legal and entry exposure. Evidence: no CVI, ICVI, TB or brucellosis test, or entry-permit field in `packages/modules/cattle/src/domain/health-record.ts` (grep for certificate, icvi and cvi found nothing, checked). Smallest change: a per-show-entry checklist of the destination state's papers (CVI with issue date and number, test, entry permit), filled by the office, with a warning when the CVI is older than the state window.

---

## 9. Questions for the owner

1. Who enters the show entries for customer calves: the farm, or the owner in the portal? Recommended default: the owner requests, the farm enters and pays the fee, and the fee goes onto the bill.
2. Does the farm weigh each calf weekly on a fixed day, and on which scale? Recommended default: weekly, Friday, a barn scale, weight in pounds with one decimal.
3. What are the standard vaccines and tests the farm requires before a calf travels? Recommended default: the vet's list, stored once per farm, applied to each calf's health paper.
4. Does a customer's calf get a sale record when it leaves, and who sees the price? Recommended default: the farm records the sale; the owner sees the sale price and final weight on their page.
5. Should results be stored by show, by class, or by calf? Recommended default: by calf and show together (one ShowEntry per show per calf), so a premium total works per year.
6. Which shows and breed associations does the farm use? Recommended default: the farm lists its circuit once in settings; deadlines and fees come from each show's rule book, entered by hand.
7. Are barn-day ticks used for the owner's bill, or only for the owner's notes? Recommended default: ticks stay internal; the bill counts days only (current behavior in `billing.ts`).
8. Which decides the view a person gets: the link they open, or a per-person setting? The cattle and AI reports say the link, and this report's section 6.4 says a setting. Recommended default: the link (no per-person setting in the first build), with the barn wall as the only device view. (checked)
9. Which states do the farm's show cattle travel to? Recommended default: record the destination state on each show entry, so the CVI window and the TB or brucellosis test rule can be shown per show. (checked)

Overlaps for the combiner (checked): (1) the show calf's registration, DNA date and official eartag are the same animal record the cattle report (CATTLE-R8) and the AI report (AI-R23) need; one field set, three readers. (2) The withdrawal end on a show calf is the same withdrawal board as the cattle and AI reports; one list, not one per module. (3) Show-day papers (CVI) are the same paper the cattle report's sale packet needs; one document store. (4) The barn day wall and the cattle chute sheet are two printed lists for the same barn; decide once whether they merge. (5) The show-box checklist shares the supply shelf with the AI and cattle supply items; one supplies list.
