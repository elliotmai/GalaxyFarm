# Chickens (laying hens and meat birds): processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: the old hand does not handle poultry; the meat-bird batch is in this phase; cracked eggs are left out of kitchen stock and dirty eggs count; most eggs are given away; no printed coop sheet.

Scope note. The farm keeps laying flocks in one coop, sells or gives away some eggs, and has no meat-bird operation in the app. Meat birds are covered here as a planned batch for a later phase, because the owner asked for the specialty. Facts about the app today cite a file path or a spec section. Anything I did not check is marked "not checked".

What the app holds today, in brief:

- Flock: name, species (`chicken | quail`), coop zone, breed mix, opening count, active flag, notes. `packages/modules/poultry/src/domain/flock.ts`. No hatch date, no purpose (layer or meat), no batch, no age. The flock page says so: "A flock has no hatch date, so its age is how long it has been on file" (`apps/web/app/(admin)/admin/chickens/flock/[id]/_components/flock-record.tsx:165`).
- Headcount: an adjustment log with reasons `added, hatched, died, predator, culled, sold` (`flock.ts` lines 21-28; direction map lines 30-37). There is no "moved", "processed", "molt" or "transferred" reason. (checked)
- Eggs: a log with a required total and an optional color and size breakdown (colors brown, white, blue, green, cream, speckled; sizes peewee to jumbo). Eggs before any flock are allowed and flagged. `packages/modules/poultry/src/domain/eggs.ts`. There is no wash, grade-by-condition, cracked, dirty or floor-egg field. The collect panel has only a hint text: "A cracked one, a nest found under the barn" (`apps/web/app/(admin)/admin/chickens/eggs/_components/collect-panel.tsx:260`).
- Egg dispositions: `kept | given | sold`, quantity, optional contact and price per entry. `eggs.ts`. Eggs on hand are derived (`eggsOnHand`).
- Lay rate per bird per day (`layRate` in `eggs.ts`) exists in the domain. Whether every screen shows it: not checked.
- The egg round chore is derived from active flocks with birds, keyed `eggs:YYYY-MM-DD`; ticking it opens the count. Spec §5.4; `apps/web/app/(admin)/admin/chores/_components/chores-screen.tsx:113`; `apps/web/app/(admin)/admin/_components/chores-card.tsx:96`.
- Kiosk Egg Quick-Entry logs the count only, by flock (spec §4.4; `apps/web/app/(kiosk)/kiosk/eggs/page.tsx`).
- Coop readers: five RFID readers report to Hive, not to this app. The coop screen reads them live and shows "probably in or out", nest sits of 15 minutes or more as "long sit", and tags (spec §5.4, Coop readers; `apps/web/app/(admin)/admin/chickens/coop/`). Hatching and incubation are deliberately absent (`packages/modules/poultry/src/index.ts`).
- Feed: poultry feed types are `layer_feed` (feed), `starter_feed` ("Starter or grower", feed), `scratch` (treat), `grit` and `oyster_shell` (supplement) (`packages/modules/feed/src/domain/feed-type.ts` lines 83-88). Feeding plans can name flocks, counted by headcount (spec §5.1 FeedingPlan; `apps/web/app/(admin)/admin/feed/_components/feed-plan.tsx`). The types exist, but no plan switches between them by age, date or production. Pre-lay has no type. Not checked: whether a plan can switch rations by date. (checked)
- Flock health: `apps/web/app/(admin)/admin/chickens/flock/[id]/_components/flock-history.ts:110` says "A flock has no due dates of its own — no withdrawal, no calving". Whether a flock can take a health or treatment record: not checked.
- Eggs to the kitchen: every egg log and disposition is sent to KitchenHub as the record's current state (`apps/web/lib/kitchen-eggs.ts`).
- Known audit items: A6 (eggs "already logged" count on the wrong day in the evening, fixed 2026-12-10) and E6 (no way to fix a hay or egg mistake, fixed 2026-12-10) in `docs/ux-audit-2026-12-09.md`. Line 1330 notes the empty Coop screen points to a Hive login setting. Line 1453 says list tools show on a Chickens list with one or two rows.
- Owner decisions that bind this area (`project-eli-decisions-2026-12-07.md`): eggs with no flock are allowed and flagged "to assign later"; the coop door shows a stored reading with its age; the app never writes to customers by itself.

## 1. The work itself

Location and scale assumed from the spec: a family homestead near Fort Worth, Texas (README). A laying flock of tens of hens, eggs eaten and given away, and some sold or traded. Meat birds are a possible add-on: a batch of tens of broilers a year, processed for the family and maybe a few neighbors.

### 1.1 Yearly cycle (laying flock)

| Season | Work | Trigger | Who, where | Written down because |
|---|---|---|---|---|
| Late winter to spring | Order chicks or pullets; plan brooder | Hatchery date or a farm-store restock; spring | Owner, office or truck | Buyer of record, breed, source, date in for the flock's age and the lay curve |
| Spring | Brooding (0 to 6 weeks), then move to coop with pullets at 6 to 8 weeks | Chick arrival; feather-out; age | Barn, brooder | Brood temperature log and losses (a loss at week 2 is a heat or feed fault, not a bird fault) |
| Summer | Heat management: water, shade, airflow; fly and mite checks | Forecast above 90 °F; weekly | Yard, coop | Heat losses; water checks |
| Late summer to fall | Molt starts in many hens; egg count drops; protein question | Feathers in the yard; count down | Coop | Molt dates; a flock that stops laying in molt is not a sick flock |
| Fall | Cull old or unproductive hens; add pullets; coop deep clean | Count below the number wanted; age | Coop, truck (to processor or sale) | Culled and sold reasons in the adjustment log |
| Winter | Light supplement (if used); water heaters; frozen water checks; lay rate falls in short days | Daylight; frost forecast | Coop, barn | Water heater check (a frozen waterer is a lost egg day) |
| Year-round | Predator checks; wormer or vet visit if needed; biosecurity at the gate | Any loss; new bird or visitor | Coop, yard | Predator loss is a fence fix; a sick-bird call goes to the vet record |

### 1.2 Brooding and chick arrival (day 0)

- Trigger: hatchery or farm-store pickup. Who: owner or spouse. Where: truck, then barn brooder.
- On paper today: a pocket notebook or the feed-store receipt. The brooder temperature is read with a thermometer at chick level and set by lamp height.
- Must record: count received, count dead on arrival, breed, source, date, brooder setup. Why: a hatchery claim for dead-on-arrival birds is time-limited and needs the count the day they arrive; disease tracing needs the source.
- Daily for 6 weeks: a count of live birds, the temperature at chick level, water and feed check, and the chick behavior. Huddling means cold; spreading away means hot.

### 1.3 Move to the coop (week 6 to 8)

- Trigger: feathering and size, usually 6 to 8 weeks for a pullet. Who: owner. Where: barn to coop, carrying crates.
- Must record: date moved, from which brooder, count moved, coop zone. The app's coop zone and the flock's coop need to match, because the egg round and feed use the flock's coop.

### 1.4 Point of lay (about 18 to 22 weeks for most breeds)

- Trigger: first egg, usually found by a nest check. Who: owner or whoever feeds. Where: coop.
- Must record: first-egg date by flock (the flock's lay start). Why: buyers and hatcheries ask for the age at first egg, and the lay curve is judged against it.
- Feed change: switch from grower to layer feed around the first eggs or 5 to 10 percent production (see section 2).

### 1.5 Daily (laying)

- Egg collection: once in the morning, again in the evening in heat. Who: whoever is home. Where: coop, nest boxes, then kitchen sink.
- Count by flock or coop; note dirty, cracked, floor eggs, eggs found outside the boxes. Why: dirty and cracked eggs are not sold, and a floor egg is a predator or a broody hen sign.
- Feed and water: check water at least once, top up feed; ration per head by feed plan.
- Coop check: open the pop door at first light and close it at dusk (predator control). Who: owner, daily. Where: coop door.
- Count of birds alive; any sick or dead bird found. Why: a dead bird is a loss with a reason; a sick bird is a vet record.

### 1.6 Weekly

- Coop cleaning: remove droppings from the roost and boards; deep-litter or full clean on a longer cycle (monthly to quarterly, expert judgment).
- Feed level check and feed purchase against run-out; grit and oyster shell refill.
- Egg totals for the week; lay rate; sales and gifts; cash or trade noted.
- Predator sign check (holes, feathers, scat) at the fence line.

### 1.7 Selling and eating eggs

- Eggs go to: the family kitchen, neighbors as gifts, a farm stand or a standing customer, a farmers market.
- Sale rules differ: a person who sells only ungraded eggs from a personal flock needs no Texas egg license; graded eggs need one (Texas Department of Agriculture, see section 2). A farmers-market seller needs a retail food permit from the state or local food authority (DSHS, see section 2). Labeling and carton rules apply.
- Must record: date, count, buyer or gift, price, whether washed or ungraded. This is what the EggDisposition entity holds.

### 1.8 Culling and replacing hens

- Trigger: age (lay falls off after the second or third year, expert judgment), a bird that stops laying, injury, disease, or a broody that will not stop. Who: owner. Where: coop, then the processing place or the yard.
- Must record: date, reason (culled or sold or died), count. The adjustment log already does this.

### 1.9 Biosecurity and disease

- Trigger: a new bird, a visitor, a truck, a wild bird on the feed, a sick bird, or a state alert on avian influenza. Who: owner. Where: gate, coop, boot bench.
- Must record: any new bird in (source, date, quarantine), any sick or dead bird (signs, date, what was done). A reportable disease must go to the Texas Animal Health Commission or the vet; the record is the evidence.
- Not checked: whether the app records quarantine or a flock health event at all (section 8).
- Coverage added (checked): (a) a feed bag marked medicated (coccidiostat) carries a label withdrawal and a "do not feed to laying hens" line; the feed purchase must keep the label (section 2). (b) Backyard poultry and Salmonella: keep the coop and the feed area apart from the kitchen, and wash hands after the coop, most of all with small children or a sick person in the house. Expert judgment, unverified; the CDC backyard-poultry guidance was not searched. (c) Texas disease reporting to the Texas Animal Health Commission: not checked. (d) NPIP (hatchery participation) for a chick order: not checked.

### 1.10 Meat birds (planned batch)

- Trigger: a processing date booked. Plan back: processing date minus 1 to 2 days of withdrawal from feed (not checked), minus 6 to 8 weeks for Cornish-cross broilers (see section 2).
- Who: owner plus one helper for catching and carrying. Where: brooder, then pasture pen (tractor), then the processing place or the truck.
- Must record: chick order date, count received, brooder dates, weekly weights (sample), feed bought and fed, pen moves, processing date and place, count processed, live weight and dressed weight, dressed yield, cost of chicks, feed, and processing.
- Why: cost per bird and per pound is the number that decides whether to raise the next batch. Yield is the number a processor or a buyer asks for. Feed conversion (feed per pound gained) is the number that says whether the feed plan is right.

### 1.11 Events and what they need

| Event | Who is standing where | What must be written | Why |
|---|---|---|---|
| A hen goes broody | Coop | Date, hen, nest, days sitting | Stops egg count; a long sit is a hint, not a lay |
| A predator kills birds | Coop, yard | Date, count, what was seen | Fence and door fix; insurance or a neighbor claim |
| A water heater fails in a freeze | Barn, coop | Date, birds affected | Loss reason; a repair chore |
| A sick bird | Coop | Signs, date, treatment, vet contact | Vet record; a withdrawal if any medicine is used |
| A show or fair entry (rare for hens) | Truck | Breed, age, entry date | Show rule deadline; not checked |
| A sale of birds or eggs | Kitchen, farm stand, truck | Count, price, buyer | Income record; the state egg rules |
| A breakdown (incubator, heater, door reader) | Barn, coop | Equipment record | Repair history |
| A customer asks for birds | Phone, text | Count, breed, date wanted | The sale is a count change |

### 1.12 Records a law, buyer, vet or inspector can ask for

- Egg sales: buyer or outlet, date, count, price, and whether eggs were graded or washed. Texas rules (section 2).
- Meat birds sold: exempt processing requires slaughter and sale records for the calendar year, and the product label (section 2).
- Disease: vet visit records, any vaccine or medicine given, the date and withdrawal end, for any bird that may be eaten.
- Flock source: the hatchery or seller, the date, the count, for a disease trace.

## 2. Numbers and rules the app must know

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| Brooder temperature, week 1 | 92 to 95 °F at chick level (Penn State chart: max 92 to 95; warm the brooder to 92 °F 24 hours before chicks arrive). Colorado State gives 93 to 95 °F for weeks 0 to 1. Use 92 to 95 as the range until the owner sets one. (checked) | Brooding, first week | https://extension.psu.edu/brooding-of-domestic-fowl ; https://www.extension.colostate.edu/docs/pubs/livestk/02502.pdf (checked via search snippet, not fetched in full) |
| Brooder step-down | Drop about 5 °F each week (Missouri Extension). Missouri holds about 70 °F from week 5. Penn State's weekly rows were not confirmed. (checked) | Brooding, weeks 2 to 5 | https://extension.missouri.edu/publications/g8351 (checked via search snippet) |
| Brooder end point | Missouri: about 70 °F after week 5. Penn State's "62 to 65 °F normal room" was not confirmed; treat as unverified. (checked) | Brooding, end of brooding | https://extension.missouri.edu/publications/g8351 (checked); the Penn State 62 to 65 °F figure is unverified |
| Coop space indoor, laying hen | 3 to 4 sq ft per hen (3 to 5 for cold climate or large breeds) | Coop design and the flock-size check | https://pubs.ext.vt.edu/2902/2902-1092/2902-1092.html |
| Run space, laying hen | About 10 sq ft per hen | Run size check | https://pubs.ext.vt.edu/2902/2902-1092/2902-1092.html |
| Space with no outdoor run | 8 to 10 sq ft per hen | Confinement flock | https://extension.oregonstate.edu/sites/default/files/catalog/auto/EC1644.pdf |
| Roost and feeder | About 8 in roost per hen; 2 to 3 in feeder per bird | Coop check | https://poultry.extension.org/articles/getting-started-with-small-and-backyard-poultry/housing-for-small-and-backyard-poultry-flocks/space-allowances-in-housing-for-small-and-backyard-poultry-flocks/ (figures from search summary; not confirmed on the page) |
| Pre-lay calcium | About 2 to 2.5 % calcium for a pre-lay ration; calcium above 1 % before 18 weeks can damage pullet kidneys | Pullets, weeks 16 to point of lay | Search summary of an extension-style source; verify at https://extension.psu.edu/preparing-pullets-what-to-expect-for-the-transition-to-lay |
| Switch to layer feed | Extension guidance: start layer feed at about 18 to 20 weeks or at first egg, whichever comes first (one source says about 16 weeks; Purina advises deciding by week 16). A gradual switch over about four weeks is common. The 5 to 10 % and 50 % production triggers in the earlier draft were not confirmed by any source found; do not code a production trigger. (checked; the earlier triggers are unverified) | Feed plan switch | https://poultry.extension.org/articles/feeds-and-feeding/feeding-chickens/ (checked via search snippet, not fetched); https://agrilifeextension.tamu.edu/wp-content/uploads/2025/03/The-Small-Laying-Flock.pdf (earlier 50 % claim, not re-checked) |
| Medicated chick feed (coccidiostat) | Stop by about 16 weeks for birds kept for laying, then nonmedicated feed; some labels say "do not feed to laying hens" (Zoalene, nicarbazin). Follow the bag's label for egg withdrawal. (checked) | Feed history and the egg-sale check | University of Missouri Extension publication (URL not captured in search; verify before the app states it); product labels |
| Layer ration protein | 15.5 to 16.5 % crude protein (Texas A&M gives 18 % for a 50 %-switch ration) | Layer feed | https://courses.ecampus.oregonstate.edu/ans312/ten/poultry_6_trans.htm ; https://agrilifeextension.tamu.edu/wp-content/uploads/2025/03/The-Small-Laying-Flock.pdf |
| Layer ration calcium | At least 3.5 % | Layer feed | https://courses.ecampus.oregonstate.edu/ans312/ten/poultry_6_trans.htm |
| Shell egg storage | 45 °F or cooler. Federal rules: retail stores (21 CFR 115.50) and food service (FDA key temperatures). The USDA egg-packer rule (9 CFR 590.50) exempts producer-packers with 3,000 or fewer layers from its temperature and labeling rules, so a small flock is not bound by it. The app should state 45 °F as a food-safety default, not a legal limit for a personal flock. (checked) | Storage in the kitchen and any sale | https://www.fda.gov/food/training-resources/key-temperatures-egg-safety-food-service-operations-and-retail-food-stores ; https://www.law.cornell.edu/cfr/text/21/115.50 ; https://www.law.cornell.edu/cfr/text/9/590.50 (checked via search snippets). Producer rule 21 CFR 118.4 (36-hour cooling) applies only to 3,000 or more layers. |
| Egg washing water | At least 90 °F and warmer than the egg (common guidance) | Washing before sale | Expert judgment, unverified. The search did not confirm it. Check the state extension or TDA page before the app states it. |
| Texas egg license, personal flock | TDA: no license for ungraded eggs sold from a personal flock; a license for graded eggs from a personal flock. A DSHS or local retail food permit still applies to an ungraded seller at a market. Labels carry the producer's name and address (a DSHS/Amarillo document). (checked) | Egg sales in Texas | https://texasagriculture.gov/Regulatory-Programs/Egg-Quality-Program (checked via search snippet); https://www.law.cornell.edu/regulations/texas/4-Tex-Admin-Code-SS-15-2 (not fetched) |
| Texas farmers-market yard eggs | Market seller needs a DSHS or local retail food permit (the DSHS clarification says an ungraded-only seller may be exempt from the TDA license but must be permitted by DSHS or the local authority). (checked) | Market sales | https://www.dshs.texas.gov/sites/default/files/foodestablishments/pdf/RegClarifications/No--9--Selling-Yard-Eggs-at-a-Farmers-Market---E23-13195.pdf (checked via search snippet) |
| Texas egg bill (SB 1864, 89th Legislature) | Analysis describes limited wholesale sales of ungraded eggs (annual fee up to $50; up to 400 dozen a week). Enactment NOT confirmed; check the enacted Agriculture Code. Do not code the wholesale terms. (checked) | Egg sales, Texas | https://capitol.texas.gov/tlodocs/89R/analysis/html/SB01864S.htm (checked via search snippet; the search found engrossed and house versions only) |
| USDA producer exemption, poultry slaughter | Up to 20,000 birds a year that the producer raised, slaughtered and processed on the producer's own premises; product sold only if the producer prepared it under the exemption. Label carries the producer's name and address and "Exempted, P.L. 90-492". "No custom slaughter under it" was NOT confirmed and is removed. Check the current eCFR text for paragraphs (b) and (c)(1). (checked) | Meat birds sold from the farm | https://www.law.cornell.edu/cfr/text/9/381.10 (checked via search snippet; eCFR body not fetched); https://www.govinfo.gov/content/pkg/CFR-2011-title9-vol2/pdf/CFR-2011-title9-vol2-sec381-10.pdf (2011 text, outdated); https://cefs.ncsu.edu/wp-content/uploads/Producer-Grower20000-BirdLimit.pdf |
| Cornish-cross finish | About 5.25 lb live, about 4 lb carcass, around week 6 on a 20 % starter-grower program; slower birds 8 to 9 weeks | Meat-bird batch plan | https://extension.psu.edu/a-quick-guide-to-raising-pastured-broilers |
| Cornish-cross feed to finish | About 15 lb feed per bird (slower birds about 16) | Feed plan for a meat batch | https://extension.psu.edu/a-quick-guide-to-raising-pastured-broilers |
| Dressed yield | About 76 % (4 lb carcass from 5.25 lb live, Penn State figures) | Yield calculation | Derived from the Penn State figures above |
| Pasture feed conversion, Cornish cross | About 3.4 to 5.5 lb feed per lb gain (Washington State pasture trials) | Feed plan and cost per pound | https://puyallup.wsu.edu/soils/organicfarmpoultry/ |
| Pasture density, meat birds | About 1.2 to 1.5 sq ft per bird in a pasture pen (100 birds in a 12 x 10 ft pen in one Hawaii trial) | Pen plan | https://www.ctahr.hawaii.edu/oc/freepubs/pdf/LM-1.pdf |
| Pasture trial length | 46 days to processing in a University of Maine trial, average 5.4 lb live | Batch plan example | https://extension.umaine.edu/livestock/?p=7080 |
| Light for laying hens | 14 to 16 hours of light | Winter light plan | Expert judgment, unverified (not searched) |
| Molt | Egg count can fall sharply for weeks; molt is normal in the fall | Lay-rate alert | Expert judgment, unverified (not searched) |
| Withdrawal after a medicine | Set by the drug label; many poultry drugs have an egg withdrawal, meat withdrawal or both | Any treatment record | Label of the product. Not checked; the app must read the label, not a number from memory. |
| Predator door | Pop door open at first light, closed at dusk | Daily chore | Expert judgment, unverified (not searched) |

## 3. Persona A at work (the twenty-something)

Goals.
- Know, in one glance, how many eggs came in today, how many hens are laying, and what feed is running low.
- Stop typing the same count twice. A count from the coop should be the count in the app and the count in the kitchen (the app already sends eggs to KitchenHub, `apps/web/lib/kitchen-eggs.ts`).
- See lay rate per bird over time, by flock, and see the molt dip coming.
- Use the app's knowledge: feed switch dates, brood temperatures by day, withdrawal and egg-sale rules, without having to look them up.

A normal day with the app.
1. Phone, on the walk to the coop. The first screen shows the egg round as one open item with the flock name. Tap it. Count with +1 and +6 buttons. Save. Undo is on the toast. About 3 taps.
2. A dirty or cracked egg is counted in a separate field (missing today; section 5).
3. Water and feed: a checkbox for "water checked" and one for "fed". Missing today.
4. Evening: a look at the lay rate chart for the last 30 days.

A peak-season day (eggs in summer, a meat batch in spring).
- Eggs twice a day, from two people. The app must not double count. The derived egg round helps; the count entry must show who logged what.
- A meat batch with a processing date. The first screen shows the countdown (days to processing), feed on hand against the batch plan, and the next pen move.
- Brooder temperature by day for the chicks, with a reminder when the lamp needs lowering.

What they want on the first screen.
- Today: egg round (open or done, count so far), birds alive per flock, feed run-out, open chores, and the next thing due (a feed switch, a processing date).
- No overview block above the work. The shared rule in memory (short screen tops) applies.

How they enter data.
- A count takes one tap per egg-sized increment and one save.
- A new flock or chick batch uses a form with breed picked from a list, not typed.
- Bulk edit: fix a flock's coop for twenty past eggs at once. Keyboard shortcuts on the laptop for count entry (keys 1, 6 and Enter).
- Export: a CSV of eggs, headcount and feed by month for the tax form and for the buyer.

What they expect the app to do for them.
- Schedule: feed switch at the right point, brood temperature by week, the predator-door reminder, the cull review at the end of the year.
- Protocols: a withdrawal period after any medicine entry, and a flag when a bird is inside it.
- Carry-over: an unchecked water task carries to the next day and says "owed from yesterday", as the app already does for chores (spec §5.1 Task).
- Alerts: a freeze warning the evening before (the weather adapter already does freezes for tanks, spec §6).

What would make them distrust the app.
- A lay rate that is wrong because the count is for the wrong day (A6 was exactly this; it is fixed for evening counts but the lesson stands).
- A feed run-out that does not change when a flock's count goes down by losses.
- A hen counted in the wrong flock after a move.
- An egg sale recorded without a count or a price that does not add up.
- Any figure for a medicine withdrawal that the label does not support.

## 4. Persona B at work (the old hand)

How he does it today without the app.
- Early morning: out to the coop with a bucket. He knows the count from the nest boxes and the number of hens in the yard. He says "twelve today, one's sitting in the back box." He takes the eggs to the kitchen and puts them in the carton. He writes the count on the back of the feed receipt or the calendar on the wall.
- Feed: a 50-pound sack, a scoop, a rule of thumb per head. He knows when the feed will run out by how the sack sounds.
- Losses: he knows which hen the fox took. He tells his wife.
- Sale: a neighbor comes by, he says "two dozen, three dollars the dozen," and takes the cash in a coffee can.
- Brooding: he has a heat lamp and a thermometer he hangs at chick height. He knows the chicks are right by how they sit.
- Meat birds: he orders from the feed store in spring, he knows the processing date by the calendar, and he knows the weight by feel.

Where a screen could beat his notebook.
- A count he can make with one tap and that is saved. The notebook loses pages; a save does not.
- The day he needs to know how much feed is left. A number on the kitchen wall is faster than a sack he has to lift.
- The date the feed switches. He forgets. A reminder on a phone call is enough.
- A list of who bought eggs and how much they owe him.

What he will accept.
- A big number on the kitchen-counter tablet, or a printed sheet on the coop door, with the count and the feed line. No menus.
- A phone call or a text message that his partner or a helper logs for him.
- The egg count by voice, if it is a phone call.
- Printed monthly totals for the tax man.

What makes him quit.
- A login. A screen that wants a password, a code sent to his email, or an update bar.
- Small type, a menu of five tabs, a form with eleven fields for one egg count.
- A screen that says "loading" when he is standing in the coop with wet hands.
- Any app that tells him how to keep chickens. He knows. He may take a reminder that is about a date he wrote down himself.
- A screen that loses what he wrote the day before.

His constraints.
- Hands: gloves, wet, dirty. He cannot pinch or type. He needs big buttons with the count on them.
- Eyes: reading glasses. The count must be at least 20 px, and the screen must be bright in sun. The barn kiosk is the right size.
- Sun: the coop is in full sun by 9 a.m. Phone screens wash out. A printed page and a wall screen in the shade are better.
- Signal: patchy. The coop may have no signal. Local-first is the right design (spec §4.2).
- Shared devices: the kitchen tablet, the barn tablet. One login for the household, not one per person.

What he needs said in his words.
- "Eggs today", not "collection event".
- "Hens", not "headcount" or "flock units".
- "Feed bag", not "feed inventory".
- "Sold to", not "disposition".
- "Gone", "died", "taken by something", "culled": the four reasons he already uses, mapped to the app's adjustment reasons.

Non-screen options.
- A printed daily sheet on the coop door: today's date, flock names, the count boxes, the feed line, and a space for notes. Printed weekly from the app (spec §7 has print routes; not checked for poultry).
- A wall screen (the barn kiosk) with the egg round as a single tile and the count buttons.
- A text message to the owner's phone from the helper: "12 eggs, 1 dirty". The app takes the text as an entry (not built; a parsing rule would need care).
- A phone call to the other persona (see section 7): he phones the count, she logs it.

## 5. Requirements

| ID | Requirement | For | Priority | How to test | In the app today |
|---|---|---|---|---|---|
| POULTRY-R1 | A flock records its purpose (laying or meat), hatch or arrival date, and source. | both | Must | Create a flock with purpose and arrival date; both show on the flock page and in the export. | Missing. `flock.ts` has no purpose or date fields. |
| POULTRY-R2 | Egg collection takes one count per coop, with a count of dirty and cracked eggs saved alongside. | both | Must | Log 12 eggs with 1 cracked; the total is 12, cracked 1, and the sale count excludes the cracked one. | Partly. Total and breakdown exist (`eggs.ts`); no cracked or dirty field; the collect hint names cracked eggs only in text (`collect-panel.tsx:260`). |
| POULTRY-R3 | The daily egg round appears as one open item per property until counted, and closes when any flock is counted for the day. | both | Must | Open the chores screen with an active flock; the item is open; log a count; the item closes. | Have. `chores-screen.tsx:113`; spec §5.4. |
| POULTRY-R4 | Headcount changes are logged with a reason, date and count, and the total re-derives. | both | Must | Log a loss of 2 on a date; the headcount on that date falls by 2; earlier dates do not change. | Have. `flock.ts` `headCountOn`, adjustment reasons. |
| POULTRY-R5 | Adjustment reasons include "moved to another flock" and "processed" (for a meat batch). | both | Should | Move 3 birds to a new flock; both counts move; the reason is kept. | Missing. Reasons are `added, hatched, died, predator, culled, sold` (`flock.ts` lines 21-28). (checked) |
| POULTRY-R6 | A flock can record a point-of-lay date, and lay rate is shown from that date. | A | Should | Set first egg date; the lay rate starts from it. | Missing. |
| POULTRY-R7 | Lay rate per bird per day is shown by flock and month. | A | Should | Enter 30 days of eggs; the rate on the flock page equals total ÷ birds ÷ days. | Partly. `layRate` exists in `eggs.ts`; screen use not checked. |
| POULTRY-R8 | Eggs logged before any flock exists are saved, flagged "No flock yet", and can be assigned later. | both | Must | Log eggs with no flock; the flag shows; assign a flock; the flag clears. | Have. Spec §5.4; Eli decision 2026-12-07. |
| POULTRY-R9 | Feed for a laying flock switches from the starter or grower ration to layer ration on a set date (default: 18 to 20 weeks or first egg), with a reminder. | A, both | Should | Set a switch date; on that day the plan shows the layer feed and a reminder is listed. | Missing as a switch. The feed types `layer_feed` and `starter_feed` exist (`feed-type.ts`); feed plans count headcount (spec §5.3, §5.1); no date or stage switch. (checked) |
| POULTRY-R10 | A brooder log records the temperature at chick level each day, and the app shows the target for that day of age. | both | Should | Log temperature on day 3; the target shows the owner's chosen step (default 92 to 95 °F for week 1, then about 5 °F lower each week; Missouri Extension); a reading below target is flagged. | Missing. (checked) |
| POULTRY-R11 | A chick or pullet batch records count received, dead on arrival, source, and date; losses count against it. | both | Must | Receive 25 with 1 dead on arrival; batch count is 24; a loss of 2 more shows 22. | Partly. Adjustment log can record losses; no batch, source or dead-on-arrival field. |
| POULTRY-R12 | A flock health event (sick bird, vet visit, treatment, quarantine) is recorded with withdrawal end date where the product has one. | both | Must | Log a treatment with withdrawal 7 days; the withdrawal end appears on the calendar; the egg sale check warns until it ends. | Missing or not checked. `flock-history.ts:110` says a flock has no withdrawal. |
| POULTRY-R13 | Egg sales record date, count, buyer or outlet, price, and whether eggs were graded or washed. | both | Must | Record a sale of 2 dozen at 6 dollars; revenue shows 6; count is 24 off hand. | Partly. `EggDisposition` has date, quantity, kind, contact, price (`eggs.ts`); no grade or wash field. |
| POULTRY-R14 | The app warns when a sale of graded eggs is logged for a seller without a Texas egg license (the setting names the license status). | both | Could | Set license status to none; log a graded-egg sale; a warning shows with the rule text. | Missing. |
| POULTRY-R15 | A meat batch records chick order, brooder dates, processing date, place, count processed, live weight, dressed weight, and yield. | both | Should | Enter a batch of 25 with 25 processed and 430 lb live, 330 lb dressed; yield shows 77 %. | Missing. No meat-bird entity. |
| POULTRY-R16 | A meat batch shows cost per bird and per pound from chicks, feed, and processing costs. | A, both | Should | Enter costs of 60, 120 and 40; cost per bird and per pound show from live and dressed weight. | Missing. |
| POULTRY-R17 | The processing date is set first, and the batch plan works back to the feed order, brooder start and pen move dates. | both | Could | Set processing date; the back-plan dates appear and the feed needed matches the feed plan. | Missing. |
| POULTRY-R18 | Feed on hand for a flock runs out on a date from headcount and the feed plan, and a reorder reminder is sent before that date. | both | Must | Set 40 lb on hand, 10 hens at a set rate; the run-out date matches the derivation; reminder fires at run-out minus lead time. | Have. Spec §5.3 run-out; feed plan with flockIds (`feed-plan.tsx`). |
| POULTRY-R19 | Each coop shows the count of birds in it and the nest and door state from the readers, with a stored reading when live is not available. | both | Must | Turn off the reader link; the screen shows the last reading and its age. | Have. Spec §5.4; decision 77; `coop/_components/`. |
| POULTRY-R20 | Undo is offered on every one-tap write (egg count, loss, sale, chore tick). | both | Must | Log a count, tap Undo within 10 seconds; the count is removed. | Partly. Audit E6 (`docs/ux-audit-2026-12-09.md`) was fixed for egg and hay mistakes. The word "undo" appears in `apps/web/app/(admin)/admin/chickens/flock/_components/headcount-panel.tsx`, `.../chickens/eggs/_components/collect-panel.tsx`, `egg-log-panel.tsx` and `dispositions-panel.tsx` (text search only; behavior not run). Chore ticks: not checked. (checked) |
| POULTRY-R21 | Printed daily sheet per coop: date, flock name, count boxes, feed line, notes; printed from the app with no sign-in needed on the device. | B | Should | Print the sheet; it fits one page at 16 pt; the count boxes are at least 44 px on screen equivalent. | Missing for poultry (print routes not checked). |
| POULTRY-R22 | Any chicken screen works with no signal, and a count saved with no signal syncs later without loss. | both | Must | Turn off the network; log a count; restore; the count appears on the server. | Have in principle. Spec §4.2 and README sync engine. Not tested for chickens. |
| POULTRY-R23 | A flock or batch can be shared as a read-only link with a helper, a vet, or a buyer, with no login. | both | Could | Create a share link; the helper opens it; no edit controls show. | Missing. |
| POULTRY-R24 | Terms on each screen match the owner's words ("eggs today", "hens", "gone") with the app's record names kept behind them. | B | Should | Show the chicken egg screen to a user who has not seen the app; they name the count correctly in the first 10 seconds (a usability test with two people). | Partly. Copy is the app's. Not checked for all screens. |
| POULTRY-R25 | Records export to CSV by month: eggs, sales, losses, feed, and meat batches, dated in en-US. | A, both | Should | Export June; totals match the screen; dates read 6/30/2026. | Missing for poultry (reports list in spec §6 covers egg trends). |
| POULTRY-R26 | A flock with no birds is not counted in feed or in the egg round. | both | Must | Set count to zero; no egg round and no feed demand for that flock. | Have. `totalBirdsOn` in `flock.ts` (line 105) counts birds; the "uses active flocks" part was not read. The egg-round derivation is spec §5.4. (checked) |
| POULTRY-R27 | The app tells the owner when a cold, freeze or heat alert needs a water or shade action, and the action becomes a chore for each affected coop. | both | Should | Forecast freeze; a chore "check coop water" appears per coop. | Partly. The tank-freeze rule covers water sources (spec §6); coop water not checked. |
| POULTRY-R28 | A feed purchase marked medicated (coccidiostat or other drug) carries the bag's withdrawal and "do not feed to laying hens" line into the flock's record and the egg-sale check. | both | Must | Buy a medicated chick feed; a flock fed it shows the label's withdrawal; an egg sale inside it warns. | Missing. Feed types have no medicated flag (`feed-type.ts` lines 83-88). (checked) |
| POULTRY-R29 | The chicken screens show the handwashing and separate-kitchen note for households with children or a sick person. | both | Could | Open the coop screen; the note is visible once. | Missing. Expert judgment, unverified; not a legal duty. (checked) |

## 6. Design

### 6.1 What both personas share

Both personas read the same records underneath. The differences are the surface, not the data:

- Flock (name, purpose, coop zone, arrival date, opening count, active).
- Adjustment log (the headcount truth).
- Egg log and egg disposition (the eggs truth).
- Feed plan and feed type (the feed truth; run-out derives from them).
- Health event with withdrawal (new; needed for both).
- Meat batch (new; needed for both, shown differently).

No persona gets a second data model. The old hand's notebook is a view of these records printed or spoken.

### 6.2 The view for Persona A

Screens:
- Today: one card per coop with the egg round, count entry, feed line, and open chores. One row for meat batches with a processing countdown when a batch is active.
- Flocks: list with lay rate sparkline, headcount, next feed switch.
- Flock page: record, adjustments, lay rate chart, health events, photos.
- Eggs: log, trends by week and month, dispositions, basket.
- Meat batches: plan timeline, weights, cost per bird and per pound.
- Feed: run-out per flock and the plan.
- Coop: readers, nest sits, door state (already exists).
- Export and settings.

First screen (phone, 390 wide): a slim band (date, weather line), then the egg round card with count buttons, then the feed line, then open chores. No overview block.

Three frequent flows, with taps:
1. Count today's eggs for one coop: open Today (1), tap the coop's egg card (2), tap +1 six times or +6 once (up to 6 taps), tap Save (1). Total 3 to 9 taps.
2. Log a loss: open Flock (1), tap the flock (2), tap Headcount (3), choose reason (4), enter count (5, numeric keypad), Save (6). Six taps.
3. Record a sale: open Eggs (1), tap Dispositions (2), tap Add sale (3), enter quantity (4), price (5), buyer picked from contacts (6), Save (7). Seven taps; under a minute.

Keyboard shortcuts on a laptop: 1 and 6 for counts, Enter to save, and a search box for flock names.

### 6.3 The view for Persona B

Screens (as few as possible): two.
- Today (kitchen tablet, barn wall screen, or a phone): the egg round as one large tile per coop, the count buttons, the feed line in plain words ("Layer feed, about 12 days"), and a "Who is gone" line.
- Printed coop sheet (the same data, one sheet per coop, weekly or daily).

Optional third: Feed and sales, opened only when wanted, behind one button.

First screen: the date in large type, then the coop tile with the egg count and four big buttons (1, 6, 12, Other), then the feed line, then "Done" for the day.

Three frequent flows, with taps:
1. Count the eggs: open the tablet (already on), tap the coop tile (1), tap 6 or 12 (1 to 2 taps), tap Save (1). Three taps, no keyboard.
2. A loss: tap "Gone" on the coop tile (1), choose one of four words: died, taken, culled, sold (2), tap the count (3), Save (4). Four taps.
3. A sale: tap "Sold" (1), pick the buyer from the short list of five last buyers (2), tap the count (3), tap the price (4), Save (5). Five taps, or a phone call to the other persona.

Type size and target size: body text 20 px minimum; labels 18 px; count buttons 72 px square; all targets 56 px or bigger. Contrast at least 7:1 for the count buttons in sun. The screen must not need a login after the first pairing (the kiosk pairing already does this, spec §4.4).

What is hidden from him: lay rate, cost per bird, meat yields, the export, the readers' technical state, reasons other than the four words, and any setting. He sees counts, feed, and who is gone.

What is printed or shown on the wall: the coop sheet printed weekly, a wall screen in the barn with the egg round and the feed line, and a monthly total printed for the tax file.

### 6.4 Verdict

Two views on the same records are needed, but they are not two apps. One data model and one set of rules; two surfaces:

- A is a full phone and laptop view with all screens.
- B is the kiosk-style Today tile and a printed coop sheet. He has none of the full screens unless he asks.

The same view with a simple and a full mode would make him wade through the full mode to reach his tile, and the spec's short screen top rule would be broken. So: two views, one data model. The chicken Today tile is shared with the barn kiosk; the old hand's screen is the kiosk.

What decides which view a person gets:
- Role: owner and member get the full admin; a kiosk device gets the Today tile and the count entry (spec §4.3).
- The device: a barn tablet is a kiosk; a phone or laptop is admin.
- A setting per person: "show me the simple view" on their own device, not a role change. Default for a device paired as a kiosk is simple.
- The link they open: a printed sheet link carries no login and shows read-only.

### 6.5 Wireframe sketches (phone width, 390 px)

Persona A, Today:

```
+--------------------------------------+
| Sat 6/13 · 84°F · 2 flocks           |  slim band, 36 px
+--------------------------------------+
| EGG ROUND                 open       |
| Coop A · Layers · 14 hens            |
| [ -1 ]  [ +1 ]  [ +6 ]  Count: 9     |
| [ Save ]              Undo after save|
+--------------------------------------+
| FEED                                 |
| Layer feed · runs out in 9 days      |
| [ Reorder ]                          |
+--------------------------------------+
| OPEN CHORES                          |
| ( ) Water check  · owed from Friday  |
| ( ) Predator door closed at dusk     |
+--------------------------------------+
| Today  Animals  Farm  Business       |  tab bar
+--------------------------------------+
```

Persona B, Today (kitchen tablet or phone in large type):

```
+--------------------------------------+
|  SATURDAY JUNE 13                    |
+--------------------------------------+
|  HENS - COOP A                       |
|  Eggs today:  9                      |
|                                      |
|  [  1  ]  [  6  ]  [ 12 ]  [ Other ] |
|  [        SAVE EGGS        ]         |
|                                      |
|  [ GONE ]          [ SOLD ]          |
+--------------------------------------+
|  Feed: about 12 days left            |
|  Water: checked  /  not yet          |
+--------------------------------------+
|  [ Done for today ]                  |
+--------------------------------------+
```

## 7. Running it

Who enters what and when:
- Owner: flock setup, feed plans, health events, sales, reports. Person A usually.
- Helper or spouse: the morning count, losses seen at the coop, water checks. Person B, or a phone call to A.
- Coop readers: nest and door events (automatic, from Hive).

Set-up and defaults:
- A flock is created once with purpose, coop, arrival date and opening count. Defaults: purpose "laying", arrival date today, opening count from the last count.
- Feed plan default: layer ration for a laying flock after the switch date; chick ration for brooder batches.
- Egg round default: on for any active laying flock with birds (already in the app).
- Brooder target default: 95 °F for day 1, then down 5 °F a week to room temperature (Penn State source; the owner can set it).

What the app does by itself:
- Derives the egg round from flocks (spec §5.4).
- Derives feed run-out from headcount (spec §5.3).
- Carries an unchecked chore as "owed from earlier" (spec §5.1 Task).
- Reminds before a feed run-out and before a feed switch (switch reminder missing; §8 gap 2).
- Warns before a freeze (weather, spec §6; coop-specific not checked).
- Sends egg totals to KitchenHub (`apps/web/lib/kitchen-eggs.ts`).

What happens with no signal:
- Counts, losses, sales, and health events are written to the device and synced later (spec §4.2). The coop screen shows the last stored reading with its age (decision 77).
- A printed sheet is the fallback for a day with no device at all.

How each persona is brought on board in the first five minutes:
- Persona A: sign in with the household login, add two flocks, and set purpose and coop. Ten minutes, then a test egg count with Undo.
- Persona B: a kiosk pairing code on the barn tablet (spec §4.4), then the Today tile, and one practice count with the owner standing next to him. He sees a printed sheet on the coop door before he sees a phone.

What the two personas hand to each other:
- He phones in the count to her; she logs it at once. The app must show who logged a count, so she can see "logged by phone".
- She prints the list on Sunday; he works from paper all week; she types the week's counts on Sunday night.
- He tells her about a loss on the phone; she logs it with the reason he used.

## 8. Gaps against the app today

1. **No meat-bird entity.** Nothing in the app for a batch: chick order, brooder, pen moves, processing date, yield, cost per pound. Hurts both. Evidence: `flock.ts` (species chicken or quail only, no purpose); `packages/modules/poultry/src/index.ts` (hatching and incubation absent; no batch). Smallest change: add a `PoultryBatch` record with purpose "meat", arrival date, processing date and counts, linked to the flock, plus two fields (processed count and dressed weight). Defer the back-plan to a later step.
2. **No feed stages.** The feed types exist (`layer_feed`, `starter_feed`), but no plan switches between them by date or production, pre-lay has no type, and the run-out does not know a ration change. Hurts A (wants the switch) and B (forgets the switch). Evidence: `packages/modules/feed/src/domain/feed-type.ts` lines 83-88; spec §5.3. Smallest change: a "switch on" date field on a feed plan with a reminder, no new model. (checked)
3. **No health or withdrawal record for a flock.** `flock-history.ts:110` says a flock has no due dates, and no treatment or vet record is shown. A medicine can be given without a withdrawal being tracked, and eggs can be sold inside it. Hurts both, and it is a legal risk. Evidence: `flock-history.ts:110`; spec §5.1 (health exists for cattle; flock not checked). Smallest change: allow a health record on a flock with the same withdrawal fields the cattle use, and show the withdrawal on the Eggs screen.
4. **No cracked, dirty or floor egg count.** The app counts eggs but not their condition; the egg sales and the kitchen stock both count dirty and cracked eggs as good. Hurts both. Evidence: `eggs.ts` (total and breakdown only); `collect-panel.tsx:260` (text hint only). Smallest change: two optional count fields on the egg log: cracked and dirty; sales use total minus those.
5. **No point-of-lay or arrival date on a flock.** The flock has no age, so lay rate and the age to first egg cannot be shown, and the "kept since" line stands in for an age. Hurts A and the buyer's question. Evidence: `flock-record.tsx:165`; `flock.ts`. Smallest change: one optional date field each, arrival and first egg.
6. **Brood temperatures and chick batches are not recorded.** The app has no brooder log and no chick batch. Hurts B most (the lamp is his job) and A (who wants the schedule). Evidence: spec §5.4 (no brooding record); `packages/modules/poultry/src/index.ts`. Smallest change: a daily brooder reading on a batch, with the target shown for the chick's age (R10).
7. **No adjustment reason for moves or processing.** A bird moved to another flock or sent to the processor is recorded as "sold" or "culled", which corrupts the sales and loss figures. Hurts both. Evidence: `flock.ts` lines 22-27. Smallest change: add "moved" and "processed" reasons; "moved" counts neither as a loss nor a sale.
8. **Print and the old-hand view do not exist for chickens.** Print routes and a simple coop screen were not found for poultry; the kiosk Today is cattle-shaped. Hurts B most. Evidence: spec §7 route map (poultry routes listed as flock, headcount, eggs, coop only; print not checked); `apps/web/app/(kiosk)/kiosk/eggs/page.tsx` (the count screen exists). Smallest change: a printed coop sheet from the existing flock and egg data, no new model.
9. **Lists with one or two flocks show the full list tools.** `docs/ux-audit-2026-12-09.md` line 1453 says tools for Chickens show with fewer than six rows. Hurts B (clutter) and A little. Evidence: that audit item. Smallest change: hide Filter and search until six rows, as the audit says.
10. **Chicken writes are not all covered by Undo or by the egg-only fixes.** A6 and E6 are fixed for eggs. The headcount panel and the egg panels contain Undo text; `flock-actions.tsx` (`apps/web/app/(admin)/admin/chickens/flock/[id]/_components/flock-actions.tsx`) contains no "undo" text, so the flock actions and the chore tick are the open ones (text search only). Hurts both, and breaks a standing product rule. Smallest change: confirm Undo on each chicken write and add a toast with Undo where missing. (checked)

## 9. Questions for the owner

1. Is the meat-bird batch in scope for the next phase, or a later one? Default: after the laying flock fixes, as a separate record; no meat batch screens until then.
2. How many birds are sold a year, and to whom (neighbors, a farm stand, a market)? Default: assume under 20 dozen a week and a Texas seller who sells only ungraded eggs from a personal flock, so no egg license is needed; the app warns for graded sales until the owner confirms.
3. Are meat birds processed on the farm under the USDA producer exemption, or booked to a processor? Default: booked, so the app records the processor and the weight in, not the slaughter.
4. Should the old-hand view be the barn kiosk screen, a printed sheet, or both? Default: both; the kiosk is the Today tile and the sheet is printed weekly.
5. Does a flock need a health record and withdrawal at all, given the owner's flock is small? Default: yes, with a single "medicine given" entry and a withdrawal date, because the egg sale depends on it.
6. Is the egg wash step a part of the record (washed or not, per sale)? Default: record "washed or ungraded" per sale only; do not add a wash log.
7. Does the owner want the kitchen egg stock to exclude cracked and dirty eggs? Default: yes, once the cracked and dirty fields exist.
8. Who may write to the flock from a phone call (the helper, the spouse)? Default: the helper's phone call is entered by the owner, as the app already asks for owner or member roles (spec §4.3).
9. Should the app store the Hive coop readers' tag numbers as the hen names the owner uses? Not decided in the spec (spec §5.4 says the tag list is Hive's). Default: leave the readers in Hive.
10. Overlaps with the other cluster reports (checked). (a) The health record with a withdrawal is the same shape the pets report uses (`HealthRecord`, `health-record.ts`); one withdrawal rule for flock, pets and cattle, not three. (b) One calendar: a feed switch, a withdrawal end, a pet booster and a processing date all land on one calendar, with the species shown. (c) The barn kiosk Today: poultry and pets both want a wall tile; one kiosk Today with species rows. (d) Feed: layer feed and dog food are both feed types in spec §5.3; one supplies shelf, filtered by species. (e) The sitter link: a housesitter may need the flock's egg round and the pets' meds on one link. Default: one shared mechanism for each of (a) to (e), owned by the cattle or feed module, not a copy per species.
