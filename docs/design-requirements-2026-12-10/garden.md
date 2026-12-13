# Garden: processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: the old hand does not keep the garden; no printed weekly sheet; the owner expects to garden in every season; sprays and manure are both used on food beds.

Scope: read-only review of the repo, the spec, the audit and the decisions note, plus a few web checks. Repo facts cite a file and line. "not checked" marks anything I did not open. Outside numbers cite a URL or are marked "expert judgment, unverified".

## 1. The work itself

The farm's garden is a medium kitchen garden: beds and rows, a seed box, a pantry, and a yearly rhythm. Most of the labor is done by the owner, with the other adult in the house doing preserving and some harvesting. The app already models beds, plantings, care, harvest, preservation and a season plan (spec 5.5, lines 308-326).

| Process | Trigger | Who | Where they stand | What must be written, and why | Paper today |
|---|---|---|---|---|---|
| Plan beds and rotation | Late winter | Owner, or the record keeper | Kitchen table with catalogs | Family planted in each bed and when. Needed to honor a 3 to 4 year rotation and to compare yields | Sketch on a catalog back, notebook |
| Order and inventory seed | Jan to Mar | Owner | Kitchen, phone | Variety, source, year packed, count left. Old seed loses germination, so the box needs its age | Coffee can, list on the lid |
| Start seed indoors | Weeks before last frost, per crop | Owner | Windowsill, shop | Sow date, tray, variety. Sets the harden-off and transplant dates | Wall calendar, tray tape |
| Harden off | 7 to 10 days before planting out | Owner | Porch, shade first | Start date. A skipped or rushed harden kills a tray in one windy afternoon (planting.ts line 26-30 says the same) | Memory |
| Direct sow and transplant | Frost-date windows | Owner | Bed, knees | Bed, date, method, count. Harvest date counts from this day, and the rotation history comes from it (planting.ts 192-205) | Notebook |
| Succession sowing | Every 2 to 3 weeks for radish, lettuce, beans | Owner | Bed | The next sow date. The app holds successionDays (growing.ts 113) | Notebook line |
| Watering | Daily in heat, every few days otherwise | Owner, sitter | Hose, drip line | Only unusual events: drought, a broken line, a missed week. Routine watering is not normally logged | Hose, memory |
| Weeding and mulching | Weekly in season | Owner | Bed | Optional. A care entry if a bed was cleaned, so the next planting knows its state | None |
| Feed the soil | Fall and spring; soil test about every 3 years (expert judgment, unverified) | Owner | Bed, wheelbarrow | Compost or manure dates, test pH and nutrients, what was added. Basis for the next fertilizer decision | Lab sheet in a folder |
| Pests and disease | Weekly scouting | Owner | Bed | Problem, product, rate, date, and the product's pre-harvest interval. Needed if anything is sold or given | Notebook |
| Trellis and prune | Seasonal | Owner | Bed | Rarely needed. Only a note if it changed the crop | None |
| Harvest | Every 1 to 3 days at peak | Owner; other adult | Bed, bucket, then kitchen | Planting, date, amount, and where it went: kitchen, neighbor, sold. Feeds yield per bed, how long a variety kept giving, and any sale disclosure | Bucket, tally on the fridge |
| Preserve | Peak weeks, then fall | Other adult | Kitchen, canner | Method, label, date, jar count, shelf. Low-acid canning is a safety question; the label is the only record of what is in a jar | Marker on lids, ledger |
| Save seed | Late summer to fall | Owner | Bed, kitchen table | Variety, which plant, isolation. Keeps the variety true | Envelopes |
| Fall clean-up and cover crop | Frost | Owner | Bed | Which beds are resting and what went in. Feeds rotation and soil records | None |
| Perennials and fruit | Planting year, then yearly | Owner | Bed | Planting year, first picking, pruning, any spray. Strawberry, asparagus and rhubarb last years | Memory |
| Fall garlic | About 4 weeks before the first fall frost (app value) | Owner | Bed | Plant date and variety. The app's garlic row has a 3-week harvest window that needs checking (growing.ts 163) | Calendar |

Events:

| Event | Trigger | Who | Where | What must be written | Why |
|---|---|---|---|---|---|
| Frost or hard freeze | Forecast low below threshold | Whoever watches the weather | Porch, phone | Whether tender beds were covered or picked | Losses, insurance, next year's timing |
| Hail, flood, drought | Storm | Owner | Garden | Date, what was lost | Insurer or FSA may ask; not checked |
| Sick plant or pest spray | Scouting | Owner | Bed | Product, rate, date, pre-harvest interval | Food safety; label law |
| Sale or gift of produce | Sale or gift | Owner | Truck, table | Buyer or recipient, date, quantity | Texas cottage food rules and the FDA produce rule depend on it (see section 2) |
| Equipment break (tiller, sprayer, hose reel) | Breakdown | Owner | Shed | Entered in the equipment module (5.6) | Repair history; not checked for garden tools |

Records a buyer, inspector, insurer, or show or fair judge can ask for:

- Planting and harvest dates by bed and variety, with quantities.
- Every pesticide, fertilizer and amendment: product, rate, date, and for manure or compost, the application date.
- Soil test results with the date.
- Water source for anything irrigated that is sold as fresh produce. The FDA rule covers this for covered farms; not checked in detail.
- Lot identity for anything preserved, so a bad jar can be traced to its source batch.

## 2. Numbers and rules the app must know

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| Low-acid canning temperature | 240 °F (sterilize at 240 to 250 °F) | Pressure canning of beans, corn, meat, most vegetables | https://nchfp.uga.edu/how/can/general-information/ensuring-safe-canned-foods/ |
| Gauge pressure at sea level | 10 lb weighted gauge or 11 lb dial gauge at 0 to 1,000 ft. Above 1,000 ft a weighted gauge needs 15 lb | Canner setup | https://extension.oregonstate.edu/mfp/pressure-gauge-canner ; Penn State and Oregon State search summaries (checked; the NCHFP table was not opened, so confirm the altitude bands there). The "about 10.5 psi" figure in the first draft was wrong and is removed. |
| Altitude adjustment | Pressure rises or time lengthens with elevation; use the altitude table for your altitude | Any pressure-canned food | https://nchfp.uga.edu/how/can/general-information/ensuring-safe-canned-foods/ |
| Process time | Per food and jar size; not a single number | Every canned recipe | https://extension.umn.edu/preserving-and-preparing/canning-quick-reference-guides; app should link, not store |
| Hardening off | 7 to 10 days before planting out; MSU gives 7 to 14 days for greenhouse-grown transplants; longer in cool or cloudy weather. Do not set out tender plants below 45 °F or on windy days (UMD) | Seedlings before planting out | https://www.canr.msu.edu/news/hardening-off-vegetable-transplants-is-easy ; https://extension.umd.edu/resource/hardening-vegetable-seedlings (checked by search summary; the UMN and PSU links in the first draft were not opened and are dropped) |
| Seed storage | Cool, dry, sealed. Temperature (°F) plus relative humidity (%) under 100 is a short-term rule of thumb | Seed box | https://epakag.ucdavis.edu/vocational_training/factsheets/fs-seed-harvest-storage.pdf (checked). The "under about 45 °F" figure is not confirmed. Colorado State gives 50 °F and 50 % RH as a short-term example: https://colostate.pressbooks.pub/seedconditioning106/?p=189 (checked). Pick the storage temperature from the holding period, as the USDA handbook says. (checked) |
| Seed life examples | Onion about 1 year; tomato about 4; bean about 3; cucumber about 5. Sources disagree by a year or more. Not confirmed in this pass: expert judgment, unverified | Seed box age warnings | https://extension.illinois.edu/sites/default/files/seed_viability.pdf (not opened). (checked: the search found no crop table) |
| Germination test | Wet paper towel, 65 to 70 °F, count after 3 to 7 days | Old seed before sowing | https://extension.illinois.edu/blogs/good-growing/2023-01-20-are-my-seeds-still-good-testing-seed-germination |
| Texas cottage food: low-acid canned goods | Not allowed for sale. Acidified plant goods (salsa, spaghetti sauce, ketchup) and pickled fruits and vegetables are allowed when the finished pH is 4.6 or lower, from an approved or tested recipe | Any sale of home-canned food in Texas | https://agrilifeextension.tamu.edu/wp-content/uploads/2025/08/Selling-Food-at-Home-Texas-Cottage-Food-Law.pdf ; https://www.dshs.texas.gov/foodestablishments/cottagefood/ (checked by search summary; the DSHS page was not opened, so confirm the current list before the app states it). (checked) |
| FDA produce rule, small farm | Average produce sales of $25,000 or less a year (inflation-adjusted) are not covered. Above that, a qualified exemption needs average food sales under $500,000 (inflation-adjusted) and sales to qualified end users that exceed all other sales over the three-year period | Any produce sold | https://www.fda.gov/food/food-safety-modernization-act-fsma/fsma-inflation-adjusted-cut-offs (checked by search. The current adjusted figures were not confirmed. The first draft merged the two tests and dropped the end-user test.) (checked) |
| North Texas planting windows | Example: carrot and beet Feb 10 to Mar 1; cantaloupe and eggplant Apr 5 to May 1 (dated, about 2020) | Planting calendar sanity check | https://agrilife.org/urbantarranthorticulture/files/2020/06/Recommended_Planting_Dates_for_North_Texas.pdf |
| Hardiness zone | Fort Worth 8b (USDA 2023 map) | Zone setting | https://leon.agrilife.org/files/2024/09/2024-09Sept16-USDA-Winter-Plant-Hardiness-Zone-Map.pdf |
| App frost dates, zone 8b | Last spring frost 03-15; first fall frost 11-20 | Frost dates for the property | packages/modules/garden/src/domain/season-plan.ts 181-194. External check not done; expert judgment, unverified |
| Frost warning threshold | 36 °F default; hard freeze 28 °F | Frost alert | docs/galaxy-farm-spec.md section 6 (line 425); apps/web/lib/garden-watch.ts 149-151 |
| Planting window alert lead | 7 days | Season plan alerts | apps/web/lib/garden-watch.ts 98-104 |
| Crop rotation interval | 3 years default | Rotation warning | packages/modules/garden/src/domain/planting.ts 207. Wisconsin Extension and Iowa State say wait 3 to 4 years before a family returns to a bed; Clemson says no more often than once every 3 years: https://hort.extension.wisc.edu/articles/using-crop-rotation-home-vegetable-garden-0/ ; https://yardandgarden.extension.iastate.edu/how-to/crop-rotation-vegetable-garden (checked). The 3-year default is the short end of that range. |
| Tomato days to maturity | 75 from transplant | Expected harvest | packages/modules/garden/src/domain/growing.ts 241. Comment says extension guides; not checked per crop |
| Garlic harvest window | 3 weeks, plus fall planting 4 weeks before first frost | Schedule and harvest window | packages/modules/garden/src/domain/growing.ts 163. Harvest of garlic is one pulling window, so 3 weeks looks wrong; expert judgment, unverified |
| Watering | About 1 inch per week in season, less in cool weather | Irrigation reminders | expert judgment, unverified. (checked: the search found no extension source; keep unverified until a watering guide is cited) |
| Soil test interval | About every 3 years | Soil test reminder | expert judgment, unverified |
| Pre-harvest interval | Set by each product label; no app field yet | Spray records | product label, not checked |
| Brooder and seed-starting light | Not applicable to this report | n/a | n/a |

## 3. Persona A at work (the twenty-something)

Goals. She wants the garden to behave like the rest of the farm's data: one place to see what is planted, what is due, what came in and what is on the shelf. She knows the craft less well than the old hand, so she wants the app to carry the protocol: when to sow, how long to harden, what to can at what pressure. She wants the schedule to be right, and she wants to see where it came from.

Normal day. She opens the phone on the way to the garden. First screen is "Garden today": what to plant, what is due to harden off, what to pick. She taps a bed, logs a picking in a few seconds, and moves on. At night, on the laptop, she plans succession sowings in the season plan and checks the rotation warnings.

Peak-season day. Tomatoes, beans and squash all come in at once. She logs five pickings in a row without retyping the variety, asks the pantry what to use first, and sets "put some by" on the beans. She checks the frost forecast on the phone the night before a cold snap and gets an alert.

What she wants on the first screen. Today's jobs in one list, the next seven days, and a count of what is in the pantry. No big overview block above the list (standing rule). Alerts as rows, not a banner.

How she enters data. Bulk: pick several beds, log one picking across them, or one planting across several beds. Search over varieties and beds. Keyboard shortcuts on the laptop for log picking and new planting. Photos on a planting. Import of a seed catalog or a CSV of seed packets. Export of harvest and pantry as CSV for her own charts.

What she expects the app to do for her. Derive harvest dates from the packet days (already done, planting.ts 192-205). Warn about rotation (done, planting.ts 216-241). Send frost and window alerts (done, garden-watch.ts). Remind her to sow the next succession. Show yield per bed per year and per square foot, not just totals (not present; totalHarvest in planting.ts 248-260 sums by unit only, with no bed or year split). Carry the plan into next season.

What would make her distrust it. A date that moves with no reason shown. A table value that is wrong for her variety with no way to see the source (growing.ts 120-122 says "typical figures from US extension planting guides", but the source is not on the screen). Data she cannot export. A harvest unit she needs that is not in the list (bushels of sweet corn, pints of tomatoes, gallons of beans; harvest units are lb, oz, each, bunch, quart, planting.ts 129). Duplicate items in the seed box ("Cherry tomato" twice, audit line 2256). Two different counts for the same screen ("95 ideas" and "96", audit line 1449).

## 4. Persona B at work (the old hand)

How he does it today. He has done this for decades. The planting calendar is in his head, backed by a wall calendar, a county extension publication stuck to the fridge, and the feed-store almanac. He keeps a spiral notebook in the shed with dates and rows. He does not look at the screen to know when to plant; he looks at the lilac and the soil. He calls his son or the other adult when he wants a record moved. He thinks the app is a way to be told how to farm.

Moments where a screen could beat his notebook. Harvest: his notebook takes thirty seconds with dirt on his hands, and a big button with a stepper beats it. A frost tonight: a card that says "cover the tomatoes" when he is in the kitchen beats him reading a forecast. Asking "what did I put in the north bed last year" is the single best use of a record he does not have to keep in his head. The sowing date for the tray he started last week, if it is one tap from the screen he already uses.

What he will accept. A list of beds with two big buttons per row, one for picked and one for watered. A printed sheet that lists the week's jobs and the frost dates, in type he can read without glasses (at least 16 pt on paper; expert judgment). A kitchen or porch wall screen showing the same. A text or a phone call that he can answer in one word.

What makes him quit. A login. An update that asks him to tap OK on a screen he did not expect. Small type. A menu he must open to find the thing he wants. A "save" that does not save when the signal drops at the back of the lot. Losing a note. Being asked for information the app already has (the bed's family) or information he cannot know ("what is your soil pH").

His constraints. Reading glasses. Gloved, thick or wet hands, so 56 px or more per target (expert judgment, unverified; the app standard is 44 px, which is the floor). Bright sun on the screen, so high contrast. A cracked phone. Patchy signal in the back beds. A shared device: the kitchen tablet or the barn kiosk, not his own login. No passwords he cannot remember, so the link he opens should be the login.

What he needs said in his words. "Picked" not "harvest log". "Watered" not "care entry: water". "Frost tonight" not "frost warning". "Last year's north bed" not "rotation history". "Cover it" not "row cover advisory". Bed names he already uses, such as "north bed" or "the tomatoes", not "Bed 04".

Non-screen options. A printed weekly sheet for the fridge or the shed. A wall screen in the kitchen or porch showing the week's jobs and frost line. A text to his phone, if the app can send it; today it cannot (spec section 6 notifications are email, "email now", line 421). A phone call to the other adult, who enters it on a laptop or phone. He can dictate to the other adult, and she logs it the same day. The printed list is the thing he works from; the app is where it is written down.

## 5. Requirements

Priority: Must, Should, Could. "For" is A, B or both. "In the app today" uses Have, Partly or Missing with the file or spec section.

| ID | Requirement | For | Priority | How to test | In the app today |
|---|---|---|---|---|---|
| GARDEN-R1 | Each harvest entry records planting, date and an amount in a unit the grower uses (including bushel, pint, gallon, dozen). | Both | Must | Log a sweet corn harvest in bushels; the total for the planting shows bushels | Built 2026-12-13 (build step 14, spec decision 107): a picking can be in dozen, pint, gallon or bushel as well as lb, oz, each, bunch and quart; units are never added across. |
| GARDEN-R2 | A harvest entry can be logged in one tap per bed plus a preset quantity, with Undo for 10 seconds. | B | Must | Log a picking on a phone with a glove on; count taps and check Undo | Built 2026-12-13 (build step 14, spec decision 107): checked in the browser; Garden Today lists what is ready to pick by bed, and Picked then one amount records it for today, with last time's amount offered first and Undo for 10 seconds. A picking inside a spray's interval is warned about and still records. |
| GARDEN-R3 | The app shows today's jobs (sow, harden, transplant, pick) on the first screen with no overview block above them. | Both | Must | Open the garden link on a phone; the first row is a job | Have (checked): apps/web/app/(admin)/admin/garden/_components/garden-today-screen.tsx 61-80 is a short header and the Up next panel (plantings/_components/up-next-panel.tsx). |
| GARDEN-R4 | Frost dates come from the property's zone unless the farm sets its own last and first frost dates, and the farm's dates win. | Both | Must | Set own dates; the frost line changes | Have: season-plan.ts 181-228; garden-today-screen.tsx 50-53 |
| GARDEN-R5 | A frost warning reaches a person who does not read email, as a card or a text. | B | Must | Forecast a 30 °F night; the kiosk or a printed sheet shows it | Partly (checked): the weather poll writes a garden frost calendar event (apps/web/lib/garden-watch.ts 153-182; apps/web/app/api/cron/weather/route.ts about 268-290) and an email digest (garden-watch.ts 196-217; spec section 6 line 421). The sitter's chore list carries a frost-cover chore when plantings are in the ground (apps/web/lib/weather-jobs.ts 52-91; apps/web/lib/sitter-store.ts about 432-446). Kiosk display of that chore not checked. No card or print for the old hand. |
| GARDEN-R6 | Each bed shows its family history and a rotation warning before a planting is saved. | Both | Must | Plant tomatoes in a bed that had peppers last year; warning shows before save | Have: planting.ts 216-241; rotation warning in designer (spec 5.5 line 322) |
| GARDEN-R7 | A spray or pesticide entry records product, rate, date and a pre-harvest interval, and the app shows when a harvest is allowed again. | Both | Must | Log a spray with a 3-day interval; a pick inside that window shows a warning | Missing: care actions have a product string and no interval (planting.ts 92-98, 116) Build step 16 (spec decision 109): sprays are a supplies category carrying their days before picking; a spray or fertilizer can come off the shelf on the care form, which fills the product and its days, and deleting the entry puts it back. |
| GARDEN-R8 | Preserved food is labeled with method, date, lot and jar count, and a canned low-acid entry links to the process time for the altitude. | Both | Must | Create a canned bean batch; the label and the link show | Partly: pantry entries store method, label, quantity and date (planting.ts 158-182); altitude link missing |
| GARDEN-R9 | The app refuses to record a sale of low-acid canned goods in Texas. | Both | Should | Try to log a canned bean sale; the app warns | Missing: no sale record exists (planting.ts; spec 5.5) |
| GARDEN-R10 | Seed packets show their year packed, and a warning when older than the crop's seed life. | A | Should | Enter a 2021 onion packet in 2026; warning shows | Partly (checked): packedForYear exists (packages/modules/garden/src/domain/beds.ts 128-139). isStaleSeed (beds.ts 143-154) flags a seed more than two seasons past its packed year, shown as "stale" in seed-box-panel.tsx (about 234-247). No crop-specific seed life, so the onion 1-year case is not met. |
| GARDEN-R11 | A seed germination test records the count sprouted out of the count tested, with the date. | A, B | Should | Log 8 of 10 sprouted; the variety shows 80 percent | Missing (checked): beds.ts has a free-text germinationNotes (line 139) and a crop-level days-to-sprout (growing-fields.tsx 155). No sprouted or tested count. |
| GARDEN-R12 | The season plan can be copied from last season to this one, with dates moved forward. | Both | Should | Copy a season; each entry keeps its bed and moves its window | Missing: not checked in season plan code; spec section 5.5 does not describe it |
| GARDEN-R13 | Yield is shown per bed and per year, and per square foot where bed size is known. | A | Should | Two years of picks in one bed; yield per year shows | Missing: totalHarvest (planting.ts 248-260) sums by unit only |
| GARDEN-R14 | The garden is viewable with no signal, and entries made offline are kept and sync later. | Both | Must | Turn off Wi-Fi; log a picking; restore; the record is on the server | Have (local-first is a standing rule; not checked for garden screens in this review) |
| GARDEN-R15 | A printed weekly sheet lists the week's jobs, the frost dates and the beds, at 16 pt or larger. | B | Should | Print the sheet; read it at arm's length with glasses | Missing (print of garden not checked; spec section 7 lists print for the sitter guide only) |
| GARDEN-R16 | A kitchen or porch wall screen shows today's jobs and the frost line with no input. | B | Could | Open the kiosk garden view; it updates on the next poll | Missing (checked): apps/web/app/(kiosk)/kiosk has no garden route (calendar, chores, eggs, feed-room, housesitter, office, pen-board, program-day). |
| GARDEN-R17 | The house sitter's guide has a garden section: what to water, what to pick, what to lock up. | Both | Should | Print the sitter guide; a garden section is present | Built 2026-12-13 (build step 14, spec decision 107): checked in the browser; the guide has a Garden section, in print, on the sitter's phone, on the kiosk and in the board API: the beds to water and what is in them, trays hardening off, what is ready to pick, and the note written on the garden itself. |
| GARDEN-R18 | A soil test is logged with its date, pH and nutrient levels, and the next test is due in 3 years by default. | Both | Should | Log a test; a reminder appears in 3 years | Missing in garden module (checked: no soil field in the garden domain or components). Pasture care has a soil_test action (spec section 5.1 line 199, PastureCareLog) |
| GARDEN-R19 | Compost and manure applications record date and product, with the time to the next harvest on that bed. | Both | Should | Apply manure; the bed shows the earliest harvest date | Missing (care actions amend and fertilize exist; no interval, planting.ts 92-98) |
| GARDEN-R20 | Bed names match what the grower calls them, and a bed can be renamed without losing history. | B | Must | Rename "Bed 4" to "north bed"; history stays | Have: beds are records with ids (spec 5.5 line 308); naming not checked |
| GARDEN-R21 | A garlic and other fall-planted crop shows a single harvest date, not a window. | A | Could | Plant garlic in fall; harvest date is one day | Missing: growing.ts 163 has a 3-week harvest window |
| GARDEN-R22 | The seed box shows each variety once and one count, on every screen. | A | Must | Count the seed box total on two screens; they match and "Cherry tomato" appears once | Built 2026-12-13 (build step 14, spec decision 107): checked in the browser; the seed box lists each plant once with one amount added within a unit, a plant with several entries opens to them, and the chips, the stale count and the plants list count plants the same way. |
| GARDEN-R23 | Garden screens have a link to each other section once, and the tab name matches the page title. | Both | Must | Open each garden tab; each name is the same on tab and title | Missing (checked): plantings-screen.tsx 144 titles the page "Plantings" and tab 178 is "Beds". The seeds page is titled "What to grow" (seeds/page.tsx 6), as spec section 12 item 55 says. Audit C10 and C19 are not marked fixed, but spec section 12 item 58 changed the tab set, so the audit wording is partly out of date. |
| GARDEN-R24 | Every garden screen has an empty, loading and error state with one next step. | Both | Must | Open with no data; each screen names the next action | Partly: garden-today shows "Set the property's growing zone" (garden-today-screen.tsx 84; checked); audit line 2254 says garden is empty in real data |
| GARDEN-R25 | A plant search fills how the plant grows, and the source of each figure is shown. | A | Should | Pick tomato; each filled figure shows "table" or "Growstuff" | Partly: spec 5.5 line 314 and growing.ts 14-22 say sources exist; display not checked |
| GARDEN-R26 | Export of harvest, pantry and planting history as CSV. | A | Should | Export one year; open in a spreadsheet; totals match the screen | Missing (checked): lib/csv.ts is imported only by reports-screen.tsx (apps/web/app/(admin)/admin/reports/_components/reports-screen.tsx). No garden screen uses it. |
| GARDEN-R27 | A harvest or preserve entry can be made by the other adult from a phone, and the owner sees it on the printed sheet the next day. | Both | Should | Two users; one enters; the other sees it on the next print | Partly: multi-user with actor ids (garden-today-screen.tsx 36-41); print missing (R15) |
| GARDEN-R28 | Any entry the app creates from a rule (a frost alert, a planting window) can be dismissed, and dismissing it is recorded. | Both | Could | Dismiss a frost alert; it stays dismissed for that night | Partly: keys are stable (garden-watch.ts 63, 181-183); dismiss not checked |

## 6. Design

### 6.1 What both personas share

Both views read and write the same records: Bed, Variety and Crop (with the growing facts), Planting, GardenCareLog, HarvestLog, PreservationLog, SeedInventory and PlannedPlanting (spec 5.5, lines 308-326). One data model. The views differ only in what they show first, how many taps an entry takes and what words are used. A harvest logged by one view appears in the other with the same id.

Shared rules: frost dates and expected harvest derive from the crop and the zone, never typed twice; rotation is warned, never blocked (planting.ts 219-222); nothing is written without Undo; a disabled button says why.

### 6.2 The view for Persona A

Screens, named as the app names them now (checked against spec section 12 items 52, 55, 58 and 61): Today (Up next, frost dates, pantry count); Plantings (Up next, Plan, Plantings, Beds, Care); What to grow (Ideas, Seeds I have); Harvest (log and pantry); Layout; and the calendar as a tab of Today. (checked)

First screen: today's jobs in one list, each with its action button; next 7 days below; one line of pantry count. Frost line as a row. No overview block.

Three frequent flows, with design tap counts (not measured):

1. Log a picking: Today > tap planting row > tap Harvest > enter amount and unit > Save. Target 4 taps. Bulk option: select three beds, then Harvest, then amount each. Target 6 taps for three beds.
2. Plan a succession sowing: Plan > Add > choose variety > choose bed and method > window fills in > Save. Target 4 taps. Copy last sowing as a template: 2 taps.
3. Put some by: Harvest log > tap picking > Put some by > method > quantity > Save. Target 4 taps. The pantry batch names the picking (already in code, pantry-panel.tsx 134-140).

Things the view adds that B's view does not show: yield per bed per year (R13), CSV export (R26), source of each table figure (R25), keyboard shortcuts on the laptop, and the growing facts in full.

### 6.3 The view for Persona B

Screens, as few as possible: one page called "This week" (jobs, frost line, bed list); a bed sheet with two buttons per bed; a Picked sheet with preset amounts; a Pantry list read-only, with a "Put some by" action; a printed weekly sheet. Everything else is hidden behind the "More" link on the page, and the planner, the rotation warnings and the seed box are hidden from him unless he opens them.

First screen: the week's jobs in plain words, the frost line ("Frost tonight, cover the tomatoes" when it applies), and the list of beds. Each bed row shows its name and two buttons: Picked and Watered.

Three frequent flows, with design tap counts:

1. Note a picking: open "This week" (0 taps, link opens it) > tap the bed row's Picked button > tap a preset ("1 bucket", "1 lb", "a count") > Done. Target 3 taps. Undo appears for 10 seconds.
2. Mark a bed watered: "This week" > tap the bed's Watered button. Target 1 tap, with Undo.
3. Frost tonight: the frost line on "This week" is shown; the printed sheet has it in bold at the top. Target 0 taps; he reads it on the fridge.

Type and targets: body text at least 18 px on screen (expert judgment, unverified), bed row buttons at least 56 px high and 56 px wide, spacing between buttons at least 12 px, high contrast on the paper look. Print at 16 pt or larger.

Hidden from him: rotation warnings (show them on the bed sheet only when a planting is saved), the plant search, the growing facts, the season plan, the calendar, the pantry shelf logic (plain list only), money and any sale field unless he asks.

Printed and on the wall: a weekly sheet with the week's jobs, the frost dates, the bed list and a blank line for notes; a wall screen in the kitchen or porch showing the same as "This week".

### 6.4 Verdict

Two views on one data model. Reasons. The work differs: B's view is a short list with two buttons and a notebook's words; A's view is planning, analysis and export. The same screen cannot be short enough for B and complete enough for A without a mode switch, and a mode switch is a menu he will not find. One view with a simple and a full mode is the second choice; it works only if the simple mode is the default and the full mode is a button, not a setting.

What decides the view. Not the device. The person decides: a per-person setting, "Simple" or "Full", saved to their login. A link the old hand opens (a "This week" link he bookmarks on the kitchen tablet) goes straight to Simple, with no login if the farm uses a link for him. The device does not decide; the kitchen tablet is shared by both.

### 6.5 Wireframes (phone width, plain text)

Persona B, first screen:

```
+--------------------------------------+
| This week              [Print]       |
| Frost tonight: 34 F. Cover tomatoes.  |
+--------------------------------------+
| NORTH BED — tomatoes                 |
|  [ PICKED ]        [ WATERED ]       |
+--------------------------------------+
| SOUTH BED — beans                    |
|  [ PICKED ]        [ WATERED ]       |
+--------------------------------------+
| BEDS ON THE LEFT — peppers, squash   |
|  [ PICKED ]        [ WATERED ]       |
+--------------------------------------+
| More                                 |
+--------------------------------------+
```

Persona A, first screen:

```
+--------------------------------------+
| Garden today                 3 due   |
| [Harden off  peppers  Do]            |
| [Sow beans, south    Do]             |
| [Pick  lettuce 3 beds  Log]          |
+--------------------------------------+
| NEXT 7 DAYS                          |
|  Thu  transplant tomatoes            |
|  Sat  direct-sow okra window opens   |
+--------------------------------------+
| Frost  Sun night 36 F (warn at 36)   |
| Pantry  42 jars · 3 to use first     |
+--------------------------------------+
| Beds  Plan  Seeds  Harvest  Calendar |
+--------------------------------------+
```

## 7. Running it

Who enters what and when. The owner enters seed, beds, plantings and harvests in Simple mode, at the bed, in a minute. The other adult enters preserving and the pantry. A third person (the sitter) reads only the sitter guide once it has a garden section (R17). The owner's phone call is the entry route for the old hand: he calls, the other adult enters the same day.

Set-up and defaults. Set the property's zone and, if known, own last and first frost dates before anything else (R4). Default the rotation window to 3 years (planting.ts 207). Default frost warning at 36 °F and hard freeze at 28 °F (spec section 6 line 425). Choose the Simple view for the old hand and Full for the twenty-something.

What the app does by itself. Planting window alerts for the plan only, 7 days ahead (garden-watch.ts 98-104). Frost alerts on the forecast in the growing season (garden-watch.ts 153-178). Expected harvest from days to maturity (planting.ts 192-205). Rotation warnings on save (planting.ts 224-241). Carry-over of the season plan: not present (R12).

What happens with no signal. Local-first is the standing rule, so entries should be kept and synced later (R14); not checked for garden screens. Frost and planting alerts are email from the server, so they do not arrive with no signal, and the printed sheet is the fallback.

First five minutes for each persona. The old hand: a printed card with his bed names and the two buttons, and one picking logged with the other adult next to him. He should see the frost line with the day's date, not a number he has to interpret. The twenty-something: a seed box import, zone set, one planting created, one harvest logged, and the rotation warning shown once so she trusts it.

What the two hand to each other. He phones it in or tells it on the porch; she enters it in Full mode the same day. She prints the list for the week and puts it on the fridge; he works from paper and marks it. She keeps the year's record; he keeps the notebook. A single rule: whatever he marks on paper is entered by her the same day, and the sheet is printed again on Sunday.

## 8. Gaps against the app today

Ranked by how much they hurt the work.

1. The house sitter has no garden instructions. Spec 5.10 line 384 lists no garden section; apps/web/app/(sitter) has no garden text. The sitter's list already carries the garden frost-cover chore (sitter-store.ts about 432-446), so the gap is watering, picking and contacts. Hurts both. (checked) Smallest fix: add a Garden section to the CareGuide listing beds, what to water, what to pick and how to reach the owner.
2. Frost warnings reach email and the calendar, but no card or print for the old hand (checked; see R5). Spec section 6 line 421 "email now"; garden-watch.ts 192-197 digests by email trigger. Hurts B most, who does not read email. Smallest fix: put the frost line on the kiosk and on the "This week" screen, and print it on the weekly sheet.
3. Harvest units cannot record bushels, pints, gallons or dozens. planting.ts line 129. Hurts A and B. Smallest fix: add bushel, pint, gallon and dozen to the enum and to the label map.
4. No pesticide withholding. Care actions carry a product string only (planting.ts 92-98, 116). Hurts both, and it is a food safety gap. Smallest fix: add a withholding-days field on pest_treatment and a harvest-allowed date on the bed.
5. The season plan does not carry to the next season (checked: no copy function found in the garden module or garden screens; spec section 12 item 54 plans from a wish list, not from last year). Hurts both. Smallest fix: a "Copy last season" button that moves windows forward a year and keeps beds.
6. No yield by bed and year. totalHarvest sums by unit only (planting.ts 248-260). Hurts A, and B's memory of last year. Smallest fix: a yield line per planting per year on the planting page.
7. Soil tests are missing from the garden. The pasture module has them (spec section 5.1 line 738), the garden does not. Hurts both. Smallest fix: a soil test record on the bed, using the same form as the pasture one.
8. The garden's first run is empty. Audit line 2254 says the garden is empty in real data; garden-today-screen.tsx 82-85 only asks for a zone. Hurts both at set-up. Smallest fix: a three-step first screen: zone, first bed, first planting, each with a button.
9. Navigation repeats and names drift. Audit C10 (lines 1348-1351) and C19 (line 1449): the "Beds" tab sits on the "Plantings" page (plantings-screen.tsx 144 and 178). The old "Seeds" drift is fixed: the section now says "What to grow" (spec section 12 item 55). (checked) Hurts both. Smallest fix: one name per page, the same on tab and title, and each section linked once.
10. The seed box has duplicates and two counts (2026-12-09 audit; not re-checked in code). Audit line 2256 ("Cherry tomato" listed twice) and line 1449 (95 against 96). Hurts A, who trusts the count. Smallest fix: dedupe on variety name in the seed box and count from one query.

Also noted, lower in the ranking: the garlic harvest window is 3 weeks (growing.ts 163), which looks wrong for a one-time pull. Fix: a single harvest date for garlic.

## 9. Questions for the owner

1. Which frost dates does the farm use: the zone table (3/15 and 11/20 for 8b, season-plan.ts 194) or its own dates from years of records? Default: the farm sets its own dates after one season of records, and the zone table is the starting value.
2. Is produce or preserved food sold or given away? The FDA produce rule and Texas cottage food rules change what must be recorded. Default: record every harvest with "kitchen", "gave away" or "sold", and do not build a sales ledger until the owner says sales are real.
3. Is any spray or fertilizer used on food beds? Default: log every product with a withholding interval from its label, and block nothing, only warn.
4. Should preserving include low-acid canning? Default: link to the extension process times and altitude; the app does not store process times as rules.
5. Who keeps the garden record day to day? Default: the owner enters in Simple mode; the other adult enters preserving and the pantry in Full mode.
6. Does the house sitter need watering and picking instructions? Default: yes, one short section in the CareGuide.
7. Is the printed weekly sheet wanted? Default: yes, one page, 16 pt, with the frost line on top.
8. Are the 3-year rotation and the 36 °F frost default right for this garden? Default: keep both; they are app defaults and the owner can change them.
9. Does the house sitter also get the garden frost-cover chore? It already does when plantings are in the ground (sitter-store.ts about 432-446). Default: keep it, and add watering and picking lines to the CareGuide. (checked)

**Overlaps with the other reports in this cluster (checked)**

- Shared shelf: spec 5.11 does not name garden sprays or fertilizer. The nearest supplies category is pasture_seed_chem (packages/modules/supplies/src/domain/supply-item.ts 27-36; checked). Pre-harvest intervals (R7) and the spray shelf must be one list, not a garden list and a supplies list. Equipment (EQUIP) holds the sprayer and tiller; their fuel and repair records must not be copied into the garden.
- One calendar: frost and planting-window rows already go to the unified calendar (garden-watch.ts 27-40; weather cron). The garden, cattle and equipment reports must read one calendar, not three.
- The house sitter: the CareGuide (spec 5.10 line 384) is the one place a sitter reads instructions. Garden, equipment (equipment_quirks) and animal sections should be sections of that one guide.
- The old hand's printed sheet: GARDEN R15, EQUIP R22 and the cattle and poultry reports all want one weekly sheet. Propose one print layout with sections, not three print jobs.
