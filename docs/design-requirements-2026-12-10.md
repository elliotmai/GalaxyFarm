# GalaxyFarm: design and requirements for two kinds of user

Written 2026-12-10, for the owner's review. It is a proposal: no code was changed for it. The owner answered the top five questions the same day, and then each chapter's list; those answers are in "The owner's answers" below, and they win wherever a later chapter still says otherwise. It says what the work of the farm needs from the app, for two very different people, and in what order to build it.

## How this was made, and how to read it

Seven specialists each studied one part of the farm: cattle ranching, the artificial insemination (AI) business, showing beef cattle, chickens for eggs and meat, household pets, the kitchen garden, and farm equipment. Each one worked as two people:

- **The twenty-something:** in their 20s and very tech savvy. Lives on the phone, expects search, sync, bulk entry, reminders and exports, and wants the app to carry the craft she has not learned yet.
- **The old hand:** a farmer in his 50s or older who avoids technology and is set in his ways. He has run this work for decades from memory, a notebook, a wall calendar and phone calls. He will use a screen only if it beats the notebook on the first try.

For short, the document calls the twenty-something "she" and the old hand "he." That is shorthand for two made-up people, not a statement about anyone on the farm.

Each specialist read the spec, the usability audit, the owner's decisions and the code, then wrote down the real processes of the specialty, what each person needs, the requirements, and a design. Three skeptics then fact-checked the reports: domain facts against extension services, rule books and regulations, and every claim about the app against the code. This document combines all of it.

How to read it:

- **Requirement IDs** (CATTLE-R6, AI-R5, X-R3) are stable. X-R rows are shared machinery that several specialties need.
- **Have, Partly, Missing** say where the app stood on the morning of 2026-12-10. A few rows moved later that day, when more one-tap writes got Undo and scrolling tab rows got a fade at the cut edge. The counts here were not redone for them.
- **"Unverified"** marks a number or rule no primary source confirmed. Nothing unverified should be built in as a rule.
- Farm rules vary by state, by product label and by show. Nothing here is veterinary, legal or tax advice. Where a rule matters, the document says who has to confirm it (the vet, the label, the tax preparer).
- Each chapter is a summary. The seven full reports, with every requirement row and every source link, are in the folder beside this file: `docs/design-requirements-2026-12-10/`.

## In one page

**The verdict on views.** All seven reports agree that the two people need two views, but as two ways in to one set of records, not two apps. Five first proposed a Simple or Full setting, and this document first argued against it for him. **The owner chose the setting (question 1, answered 2026-12-10).** The rule now:

> Each person has a saved Simple or Full setting, and it sets their view. Their role sets what they may write.

- **She** signs in and gets the full app: the same Today, with search, bulk entry, schedules the app works out, and exports behind it.
- **He** never needs a password, and his link opens on Simple, so he never has to find the setting either. His work here is three jobs (the owner, 2026-12-10): the breeding business, keeping the feed inventory, and housesitting now and then. So his Simple view is those three, not a list of every place on the farm. It grows from two things the app already has: the breeder's no-login link and the barn kiosk. His link may also set up a breeding group (see the answers below). The link is a spec 4.3 change, not an existing role.
- **Paper and the phone count as part of the design.** He keeps his own breeding sheet, one per owner, filled in by hand; the filled sheet is photographed and loaded into the app. For anything else, a phone call to whoever enters it, marked "entered by phone." The other printed sheets this document proposed wait until someone asks for one, and the garden sheet is not wanted.

**Where the app stands.** Of 196 requirements, 59 are met, 64 are partly met and 73 are missing. The app is strong where the daily barn work is: heats, calvings, straws, flock counts, feed run-out, pet feeding, equipment hours. It is thin wherever a reminder, a printed page or a legal paper has to reach a person.

**The five gaps that can cost an animal, food safety, the law or money:**

1. **The semen tank has no nitrogen reading and no alert.** A tank that runs low can lose the straws in it, the farm's and the customers'.
2. **Withdrawal is checked for cattle only.** A cattle sale and a packer delivery are both stopped while a drug withdrawal runs, though any typed reason overrides either one. Eggs, medicated feed and a show calf going home are not checked at all.
3. **Official identification and travel papers are not stored.** The federal eartag rule has been in force since 5 November 2024 and covers show cattle at any age.
4. **Reminders are partial.** Heat-check and weather alerts go out. No maintenance, nitrogen, show-deadline or registration reminder is sent. A service logged with no hour reading also resets its interval to zero (EQUIP-R6).
5. **Pets have no poison-control or after-hours line, and no microchip, license or rabies tag fields.** The sitter's page already calls the vet and emergency contacts; it has no poison line.

**What to build first** (the full order is in "Build order"):

1. One reminder engine: a daily job and one due list that feeds Today, the calendar, the barn board and ntfy, with one ntfy topic per kind of person (question 4, answered). Nitrogen alerts ride on it.
2. Legal flags on the animal, and one withdrawal rule enforced at every exit: sale, packer, show sale, egg sale.
3. The money that does not close today: a drug that is billed but is not a step in the protocol, and a show calf's sale that records no price (build step 3).
4. His Simple view, on the link and the barn board: breeding, feed inventory and the housesitting list the sitter's page already reads (build step 1b).
5. A place to load a photo of his own breeding sheet, one per owner, which he already fills in by hand (question 5, answered). The app can print a blank one in his layout if he wants it. The other printed sheets wait until someone asks for one (build step 5).

**What this document says not to build:** automatic messages to customers (the owner has ruled them out), routine text messages (reminders go through ntfy; a text to the breeder only when it is really important), parsing a texted egg count, and tax rules. Two things it first listed here the owner has since decided the other way (answers below): the meat-bird batch is in this phase, and the barn tablet works with no login and no PIN. Not covered by any report (appendix): carcass and euthanasia rules, controlled drugs, pet travel papers, water testing for sold produce, insurance on lent machines.

**What needed your answer.** Thirty-two questions are at the end, each with a recommended default, and each chapter has its own list. All of them were answered on 2026-12-10: the five that change the most work first (Q1, Q2, Q23, Q4, Q5), then each chapter's list. The answers are next. The few things still open are listed at the end of that section.

## The owner's answers, 2026-12-10

The owner's words are quoted. The line after each is how this document reads them, and what it changes. Where a later chapter still says otherwise, this section wins.

| # | Question | The owner's answer | What it means | What it changes |
|---|---|---|---|---|
| 1 | One view per person by link or device, or a saved Simple/Full setting? | "saved simple/full setting" | Each person has a saved Simple or Full setting. The document's recommendation (the link or device decides) is not taken. | Section 1, "What decides which view a person gets". A link or a paired screen still starts on Simple, so the old hand never has to find the setting. Build steps 1b and 7. |
| 2 | Does any animal cross a state line? | "yes" | Interstate rules apply to this farm: official tags, the destination state and health papers are records the app must hold. | Build step 2 is needed, not optional. Still open: which animals are intact and over 18 months. |
| 23 | Who enters customer show entries? Does the calf's owner see the sale price? | "either we do or owners do. yes they see the sale price" | The farm or the calf's owner may enter a show entry. The owner sees the sale price. | SHOW-R1, R3, R12: the portal can make an entry, not only ask for one. Still open: who pays the entry fee, and whether the owner sees the final weight. |
| 4 | Which reminder channel, and who gets it? | "We will use ntfy and anyone on the farm can receive them (each persona will have its own topic)" | Reminders go out through ntfy. Each kind of person has a topic, and anyone on the farm may subscribe to any of them. | Build step 1: the delivery path is ntfy topics, beside the Today card. The owner named ntfy only, so email and web push are not built for reminders unless asked for. The app already sends the breeder's heat pushes through ntfy. |
| 5 | Which printed sheets? | "all he cares about are his existing sheets. they are per-owner and he writes down the group info and what action has been done for each cow. she will take pictures of these to load and copy over to quickbooks" | One sheet matters: his own breeding sheet, one per owner, with the group's details on top and a row per cow for what was done. Filled sheets are photographed and loaded into the app. She copies the figures into QuickBooks by hand. | Build step 5 starts with a place to load that sheet's photo. Of the five sheets this document proposed, the barn day sheet, machine sheet and pet cards wait until asked for; the coop sheet and the garden sheet are not wanted (poultry question 4, garden question 7). The app still never writes to QuickBooks. |
| 6 | Which pregnancy-check method does the vet use? | "we also do blood test preg checking" | A pregnancy check has three methods here: ultrasound, palpation and a blood test. | CATTLE-R5 and AI-R10 take a method with three choices. The app already offers all three (blood test from 30 days after breeding, ultrasound 35, palpation 45) and a fourth, "visual" at 150 days, which goes. Still open: the day each method can be read from. The lab says when a blood test can be drawn; this document has not confirmed the app's 30. |

**What the old hand does here**, in the owner's words: "pretty much all the 50 year old does here is the breeding company and helps maintain feed inventory, and sometimes housesits." So his view is designed for those three jobs. The coop, garden, machines and pets rows in the chapters below describe what a person like him would need if he did that work; they are not his screens on this farm.

**A new request, the same day:** "it would be helpful if i could get him to create groups, add owners and number of cattle theyre bringing and which protocol theyll be following with notes." His link gets a way to set up a breeding group, then add each owner with how many head they are bringing, the protocol they will follow, and notes. (A group in the app has a name and a first day, so the form asks for those two as well; that part is this document's, not the owner's.) This widens what spec 4.3 lets his link do, on the owner's say-so. It replaces the default under question 32 that his link only reads.

### The chapter questions, answered the same day

After the top five, the owner answered each chapter's own list. "Default" means the default written beside that question stands. The numbers are each chapter's question numbers, not the merged numbers in section 12. Section 12 carries the same answers against its own rows.

#### Cattle ranching (section 3)

| # | Question | The owner's answer | What it means and changes |
|---|---|---|---|
| 1 | Does the herd sell or move interstate? | "yes" | As question 2 above: official tags, the destination state and health papers are records the app must hold. |
| 2 | Which pregnancy-check method and day? | "blood test and ultrasound and palpation" | Three methods, as question 6 above (CATTLE-R5, AI-R10). "Visual" is not one of the three the owner named, so the 150-day "visual" option goes, as the default proposed. The day each method can be read from is still open. |
| 3 | Adjusted weights for sale or registry? | "show both" | Both, labeled (CATTLE-R10). |
| 4 | Keep an override for a packer delivery under withdrawal? | "no override" | A packer delivery inside a withdrawal is refused, with no way round it (CATTLE-R6). Today any typed reason overrides it. |
| 5 | Which buyers need a CVI, and in which state? | Default | Record the destination state on each sale; remind when it differs from home. |
| 6 | Print a chute sheet and sale packet? | "maybe" | Undecided. Neither is built until the owner says yes; they sit with the sheets that wait (build step 5). |
| 7 | Barn tablet with no login? | "all kiosk without login - no pin entry" | Everything on the barn tablet, reads and writes, works with no login and no PIN. This replaces the PIN rule of spec 4.4 for this farm, and every "after the PIN" step in the chapters below. As written the answer covers deaths and deletes too. Three things here are this document's, not the owner's words: the tablet is still paired once with a code (that is what makes a screen a barn tablet), one-tap writes keep Undo, and a death or a delete keeps the "are you sure" step every screen has. |
| 8 | Twins and flush records now? | "yes, now" | Both move into the Now list (build step 2a): two calves on one calving, and a flush with its embryos. |
| 9 | Who writes treatments and sees withdrawal details? | Default | Anyone at the farm writes; a customer sees only their own animals' withdrawals. |
| 10 | Track the holding period for tax? | "yes" | The app keeps the birth or purchase date and the sale date and shows how long the animal was held. Which tax rule applies stays with the tax preparer. |

#### The artificial insemination business (section 4)

Two notes came with these answers.

- "the ai-ing buisness runs pretty much year round. we order semen specifically for owners". Groups come through most of the year, so nothing in the AI chapter should depend on a season; the autumn and winter timings in its work table are replaced. Straws are ordered for a named owner; the tank record already has a place for whose they are (`ownerContactId`), and it should be filled in when an order is entered.
- "the bulls used for customer breeding are wirtten down on the sheet the hand fills out - not required at time of breeding. hand just says that he bred the cow". Logging a breeding on his link does not need the bull: "Bred" is enough. The app already allows this (the straw is optional when he marks a cow bred), and picking the bull there stays possible. The bull comes from his sheet and is entered later from its photo (build step 5).

| # | Question | The owner's answer | What it means and changes |
|---|---|---|---|
| 1 | Which protocol does the farm run? | Default | CIDR in with GnRH on day 0, CIDR out and Lutalyse on day 7, breed on heat days 9 to 11, timed AI as the fallback. GnRH becomes a step, as it is billed (AI-R8, AI-R20). |
| 2 | The 12-hour rule, or as soon as seen? | "batching with 12 hours" | Cows are bred in batches, about 12 hours after heat is seen. The batch time stays. The default's extra, "as soon as seen" per group, was not asked for. |
| 3 | Liquid nitrogen minimum and check interval? | "quarterly. i might add sensors" | The tank is checked every three months, so that is the reminder, not every 3 days. A sensor may come later, so a level reading should be a record a sensor could also write. The minimum level was not given; the default stands (alert below the higher of 6 inches and the maker's minimum; the makers' figures in the chapter's rules table run from about 4 to 10 inches, so the maker's number for this tank wins). **A caution this document owes the owner:** the sources in that table say to check a tank weekly to every few days. Quarterly is the owner's call; the tank's holding time from its maker should be on record beside the reminder so a three-month gap is known to be safe, and a level sensor would close the gap. |
| 4 | US Lutalyse withdrawal? | Default | "Check the label" until the US label is read. |
| 5 | Does Dad see the office page? | Default | Heat watch yes, money no. |
| 6 | Which carrier codes (TH, PHA, DS), and does the app block them in the herd? | "they all do and theyre not allowed in my herd wahtsoever. customer cattle have no fields for that" | All three codes count. A carrier is not allowed in the farm's own herd at all, so the app refuses and does not just warn. Customers' cattle get no carrier fields. This is stricter than the default (warn at intake) and settles question 31. Decision 74 already blocks a carrier in pairings and breeding. What the app does when a farm animal already here tests as a carrier is for the build to settle. |
| 7 | Do customers' cows cross state lines? | "yes" | Ask the home state at intake and show the papers an interstate move needs (AI-R23). |
| 8 | Do owners want the straw storage charge? | Default | Keep the rate; show it on the owner's page before they buy. |
| 9 | Should the farm's number text the breeder? | "maybe if its really important" | No routine texts. A text to the breeder only for something that cannot wait; which events count is not decided. His everyday reminders go out through ntfy (question 4). |

#### Showing beef cattle (section 5)

Two notes came with these answers.

- "we likekly wont quarantine new show cattle". The owner does not expect to quarantine new show cattle, so the app does not schedule a quarantine or ask for an isolation pen; one can still be recorded as a move to a pen. The arrival record (date, vaccines, treatments, withdrawal end) stands.
- "'Bulls ringed by 8 months, gone by 10; heifers and steers gone by 12' is the rules i have for customer shpw cattle". That rule is for customers' show cattle. The chapter's rules table called it an own-herd rule; it is corrected there. Spec 5.7 already applies it to client enrollments only.

| # | Question | The owner's answer | What it means and changes |
|---|---|---|---|
| 1 | Who enters a customer calf's show entry? | "either can" | As question 23 above: the farm or the calf's owner. |
| 2 | Weigh-in schedule and scale? | "we dont have a scale so weifghts will not be regularly taken (keep as an option thought)" | No weekly weigh-in and no weigh-in reminder. A weight can still be entered when there is one. Gain per day shows only when two weights exist (SHOW-R4, R5). |
| 3 | Which vaccines and tests before travel? | Default | The vet's list, stored once per farm. |
| 4 | Does the owner see the sale price? | "yes" | As question 23: the calf's owner sees the sale price. Whether the owner also sees a final weight is still open, and with no scale there is often none. |
| 5 | Results by show, class or calf? | Default | One entry per show per calf. |
| 6 | Which shows and associations? | "finding shows will mostly be done by hand" | Shows are mostly found and typed in by hand, each with its deadline and fee. No feed of shows is built. The default's circuit list in settings is not needed first. |
| 7 | Do barn-day ticks feed the bill? | Default | No. The bill counts days only. |
| 8 | The link or a per-person setting decides the view? | Default | The default here was that the link decides. Read with question 1 above, which the owner answered directly: each person has a saved Simple/Full setting, and a link opens on Simple. Showing needs nothing beyond that shared setting (build step 1b). |
| 9 | Which states do show cattle travel to? | Default | Record the destination state on each show entry. |

#### Chickens (section 6)

| # | Question | The owner's answer | What it means and changes |
|---|---|---|---|
| 1 | Is the meat-bird batch in this phase or later? | "this batch" | In this phase. The meat-bird batch record moves into the build order (step 6a). |
| 2 | How many eggs are sold, and to whom? | "mostly gifted, may sell at farmers market as ungraded with no license" | Each count out of the coop is kitchen, gift or sold, and a sale is ungraded. The chapter's source (the state agriculture department's egg page, in its rules table) says ungraded eggs from a personal flock need no egg license, and that a market seller may need a state or local permit. So on the first market sale the app says to check the market's permit rule; it does not decide it. |
| 3 | Meat birds: the USDA exemption, or a processor? | "no plan yet. assume processor" | Record the processor, the date and the weights. No on-farm processing rules. |
| 4 | The old hand's view: kiosk, printed sheet, or both? | "he doesnt handle poultry" | No old-hand poultry view and no coop sheet. (The barn tablet's egg board is not his either; it stays for whoever collects.) |
| 5 | Does a flock need a health and withdrawal record? | "yes" | One "medicine given" entry that holds egg sales until the withdrawal ends (POULTRY-R12, R28). |
| 6 | Is washing recorded? | Default | A washed or ungraded flag per sale; no wash log. |
| 7 | Keep cracked and dirty eggs out of kitchen stock? | "cracked yes, dirty no" | Cracked eggs are left out of kitchen stock. Dirty eggs count as stock (POULTRY-R2, R13). |
| 8 | Who may enter a phone-call count? | Default | The owner or a member, marked "entered by phone". |
| 9 | Store the Hive coop reader tag numbers as hen names? | Default | No. The readers stay in Hive. |
| 10 | One withdrawal rule and calendar across flock, pets and cattle? | "yes" | One shared mechanism, owned by the cattle module. |

#### Household pets (section 7)

The owner's answer to all nine questions: "all default". So: barn cats and farm dogs are pets, with a colony count and a working flag; identity fields are optional; a dead pet's chores and feeding end from the confirm sheet; the sitter sees medicines with doses, next dues, feeding and emergency numbers, and no costs or lot numbers; vet costs are household, not the farm ledger; the poison number is shown once it is confirmed; the old hand gets the simple view on the barn tablet; shared mechanisms are built once. One default has moved since it was written: it sent reminders by email and the Today card, and with question 4 answered they go out through ntfy and the Today card. Customers never get automatic messages.

Two notes came with it.

- "we have no dog licenses". No license reminder is built and no license expiry shows on Today. The license field stays optional and empty; microchip and rabies tag are the identity fields that matter (PETS-R2, changed in the chapter).
- "i have reptiles too - a gecko for now, later snakes ae very likely". Pets include reptiles. The app already has "reptile" as a kind of pet. No report covered reptile care, so nothing about it here is sourced: the record holds what the owner types (enclosure heat and humidity, how often it is fed, sheds), and the app makes no rule from it. One thing to check when it is built: a feeding plan must be able to repeat every so many days, since the owner sets how often a reptile eats and it may not be daily.

#### The kitchen garden (section 8)

A note came with these answers: "ill likely do a garden during all seasons". The owner expects to garden in every season. So planting windows, the weekly list and the sitter's instructions should not assume an off season, and frost cover matters for winter beds.

| # | Question | The owner's answer | What it means and changes |
|---|---|---|---|
| 1 | Which frost dates? | "zone table" | The zone table's dates now (8b: 3/15 and 11/20, unverified); the farm's own after a season. |
| 2 | Is produce sold, or only given away? | "mostly given away but might sell some too" | Each harvest is kitchen, gave away or sold. No sales ledger until sales are real (the default). |
| 3 | Are sprays or manure used on food beds? | "yes" | Sprays and manure are used. Log each product, manure included, with its pre-harvest interval; warn, never block (GARDEN-R7). |
| 4 | Does preserving include low-acid canning? | "yes" | Link each low-acid food to the extension process times; store none as rules (GARDEN-R19). |
| 5 | Who keeps the record? | "not the hand" | He does not keep the garden record, so there is no old-hand garden view. The owner keeps it (the default). |
| 6 | Does the sitter need watering and picking instructions? | "yes" | One garden section in the sitter's guide (GARDEN-R17). |
| 7 | Is a printed weekly sheet wanted? | "no" | No printed garden sheet. GARDEN-R15 is dropped, here and in build step 5. |
| 8 | Keep the 3-year rotation and 36 °F frost defaults? | "yes" | Both stay; the owner can change both. |
| 9 | Should the sitter keep the frost-cover chore? | "yes" | Kept, with watering and picking lines added. |

#### Farm equipment (section 9)

| # | Question | The owner's answer | What it means and changes |
|---|---|---|---|
| 1 | More than 1,320 gallons of fuel aboveground? | Default | No. Tank sizes are recorded anyway. |
| 2 | Who reads hour meters, and how often? | "anyone who fills up a vehicle" | Whoever fills a machine reads its meter at that fill. So the meter entry sits beside the fuel entry and works for anyone on the farm (EQUIP-R4). |
| 3 | Hour meters, odometers, or both? | Default | Record what each machine has. |
| 4 | Engine parts on the supplies shelf? | "yes" | With a reorder level (EQUIP-R9, R10). |
| 5 | Any employee besides family? | "family only" | No employee records or rules. |
| 6 | Track lending to neighbors? | Default | An out-and-in record, no billing. |
| 7 | Who receives maintenance reminders? | Default | The owner and Dad, not the sitter, on the Today card. The default also said email; question 4 names ntfy as the channel, so ntfy is built and email is not unless the owner wants both. |
| 8 | Barn tablet shows the due list without a login? | "yes" | Yes. With cattle question 7, the tablet also takes the meter reading with no PIN. |
| 9 | Which trailers are farm-registered? | Default | List each with its registration date. The state's trailer rule is stated only after the motor-vehicle department confirms it (unverified today). |
| 10 | Which depreciation class? | Default | Record price and purchase date only, until the tax preparer names the class. |

### Still open after these answers

- Which animals are intact and over 18 months (question 2).
- Who pays a show entry fee, and whether the calf's owner sees a final weight (question 23).
- The day each pregnancy-check method can be read from. The vet or the lab says; this document has no confirmed number for a blood test.
- The nitrogen minimum level for this tank, and its holding time.
- Which events are important enough to text the breeder.
- What the app does when a farm animal already in the herd tests as a carrier.
- Whether the market the eggs go to needs a permit from a seller. The owner checks with the market; the app only reminds.
- Whether maintenance and pet reminders should also go by email, or ntfy and the Today card are enough.
- Whether a chute sheet and a sale packet are wanted ("maybe").
- The state's trailer registration rule (unverified).
- What to record for a reptile. The owner types it; nothing is sourced.
- Whether the egg withdrawal check also covers eggs given away or kept for the kitchen. The plan checks sales, and most eggs here are gifts.

## The look, settled 2026-12-11

The owner marked three blends drawn from his round-one picks. **Blend 1, "Navy and paper", is the look**: "i really like this! just shape ear tags like real cattle tags". He liked every part of it, the colors (navy on warm paper, which the app already has), the lettering (Zilla Slab for headings, Figtree for text), how you get around and how much is on one screen. From blend 2, "Bright blue", he liked some parts and they are added. Blend 3, "Blue ink", is "Not this one".

| Screen | From Navy and paper (all liked) | Added from Bright blue | Not wanted |
|---|---|---|---|
| Today | A navy bar across the top with Ask one tap away. How many are left and how many are done, in one line. A small plan of the place at the top, with a red mark where something is late. Jobs listed under the place they happen. Yesterday's leftover first, in red. Finished jobs fold into one gray line. | The next seven days across the top. A tile that counts what's done. The rest of the week listed under today. | One button at the top to add anything. Jobs as tiles. |
| Getting around | Four tabs at the bottom: Today, Animals, Places, Log. | The plan gets its own tab (Places) and more room. | Ask as its own tab. |
| Animals | Cattle, poultry and pets switch at the top. A search box that is always showing. Ear tags grouped by where the animals are. A strip on the tag when something's up. Customers' cattle in the owner's color: tag number first, then the owner. | Three big filter buttons. Our herd as one grid of ear tags, name first. | |
| One cow | Her name and the big news in one navy block. Her story in plain sentences, not a form. Where she is on the plan, with Move her beside it. Six buttons for what happened, the likely one first and filled in. Her latest entries on the same page. | What's coming sits above her history. Her history as a line to scroll back through. | |
| Places and one pasture | A small plan showing where this is. This place's jobs first. Who's here right now, as ear tags. One log for everyone in the pasture. What's happened here lately. | A head count on every pasture and pen. Tap a place and its jobs and animals open under the plan. | |
| Ask | Slides up over whatever screen you're on. The answer links straight to the animal. A few questions to tap instead of typing. One box to ask a question or say what happened. | Say what happened and it shows the entry before saving it. | |

Bright blue's colors and lettering are not wanted.

**Missing from all three**, in his words: "cattle need their details - pedigree, genetics, registrations, etc to be easily accessible". The cow page gets them one tap away (look stage K5, CATTLE-R32).

**Asked for in the same message:**

- Ear tags shaped like real cattle tags (look stage K1).
- "show cattle will have colors assigned to them and those should show are borders around their tag". Built 2026-12-11: the color a show calf is given borders her tag or her face on every card (spec decision 82).
- "make sure to not deprioritize the garden, poultry, equipment, and everything that has been identified in the design requirments". The mockups drew cattle; the look is for the whole farm. Each look stage below names the non-cattle screens it covers and is not done until they have it, and the look stages run beside the build steps of section 11, not ahead of them.
- Later the same day: "if we have no tag on a cow or its a blank tag, she is typically defined by her color, owner, and any notable physical characteristics about her". Built 2026-12-11 (spec decision 81).

**How the other areas take the same pattern.** This part is this document's reading, not the owner's words. The species switch on Animals covers the flocks and the pets beside the cattle. Places holds the coops, the garden beds, the shop and the machines beside the pastures and pens: each place page leads with its jobs, then what is there now, then one log. Today lists coop, garden, pet, machine and house jobs under the place they happen, the same as cattle jobs. A flock, a pet, a bed and a machine each get the cow page's shape: one navy block with the name and the big news, plain sentences, what's coming, the likely button first, and the history as a line.

## Contents

- The owner's answers, 2026-12-10
- The look, settled 2026-12-11
- 1. The two people, and what each of them sees
- 2. What every specialty needs from the same machinery
- 3. Cattle ranching
- 4. The artificial insemination business
- 5. Showing beef cattle
- 6. Chickens: layers and meat birds
- 7. Household pets
- 8. The kitchen garden
- 9. Farm equipment
- 10. Where the app stands
- 11. Build order
- 12. Questions for the owner
- Appendix: what the fact-checkers changed and could not confirm

## 1. The two people, and what each of them sees

This section joins the seven specialist reports (cattle, AI, show, poultry, pets, garden, equipment). Requirement IDs and statuses (Have, Partly, Missing) are the reports' own. Items marked (unverified) stay unverified.

### The twenty-something, across the whole farm

What all seven reports share:

- **Derived dates.** Due dates, withdrawal ends, feed run-out and booster dates come from the record and the rule, never typed twice. She distrusts a date the app seems to have made up (PETS, CATTLE, GARDEN).
- **One number everywhere.** A count, weight or hour reading must match on every screen and in every export (SHOW, POULTRY, CATTLE).
- **Undo, search, fast entry.** Undo on every one-tap write; one search box for animals, pens, beds, machines and customers; tap-first on the phone, keyboard-first on the laptop, defaults from the last entry.
- **Export.** CSV of what she sees. GARDEN adds the source of each table figure (GARDEN-R25).
- **Reminders to her phone.** Today alerts go by email and by web push to a phone that has subscribed, and the breeder's heat alerts go through ntfy. The owner has chosen ntfy for reminders, one topic per kind of person (question 4), so the due-date reminders the reports asked for as texts (PETS-R6, SHOW-R18) go there. No maintenance reminder is sent at all yet (EQUIP-R8).

Where specialties differ: cattle and AI want protocol steps and withdrawal blocks (CATTLE-R6, AI-R8); AI wants nitrogen readings (AI-R5, Missing); show wants ADG (average daily gain) and bills; poultry wants lay rate; garden wants yield per bed per year (not present, per GARDEN section 3); equipment wants cost per hour (EQUIP-R9, Missing parts).

What makes her distrust it: a due date that moves with no reason; a weight labeled adjusted when it is not (CATTLE); a service logged without an hour reading that resets the count to zero (EQUIP-R6).

**Her day.** Morning, on the phone at the counter: Today shows one row per due item across places. She taps a garden picking and logs a fuel fill. At night, on the laptop, she loads the photos of his filled breeding sheets, enters what they say, copies the figures into QuickBooks by hand, and checks tomorrow's breed-now list.


### The old hand, across the whole farm

The reports wrote him as one person doing every job on the farm. On this farm he does three (the owner, 2026-12-10): the breeding business, the feed inventory, and housesitting now and then. He does not handle poultry and does not keep the garden. What follows is the reports' picture of how such a person works; it still holds for his three jobs.

What all seven reports share:

- **His system is the notebook.** Dates go in a notebook, on a feed receipt, on a whiteboard or in his head. The app is where a record gets written down, not where he thinks (GARDEN, EQUIP).
- **One screen, one job.** He will not explore, find a switch or set a mode (CATTLE, AI, POULTRY).
- **His limits.** Gloved, wet or greasy hands: 56 px targets for him, 44 px as the floor. Reading glasses. Phone screens wash out in sun. Patchy signal in back pens and the coop. Shared devices with no personal login. No password he can remember.
- **Screens that win.** A count or reading in one tap and Save; a tile per group or animal with a preset amount; his own paper sheet; a barn board read from the gate; a call that someone else types in.
- **What makes him quit.** A login or code; an update prompt; a form with eleven fields for one egg count; small type; a tab menu; a save that fails with no signal; being told how to farm; a number that differs from the one he wrote.

His reasons are practical. He has been right for decades with the notebook, so a screen number is a second opinion. A lost entry costs him his history. He needs the app to use his words ("Calved", "Gone", "Shot due Mar 14"). The reports agree he is not against records. He is against the cost of entering them.

**His day, on this farm.** Early, he opens his link at the barn: the breed-now list names three cows. He breeds them, taps Bred on each, and writes the bull on his own sheet for that owner; the screen does not ask for the bull. He counts the hay and types the bales, one number and Save; with no signal it says "saved on this phone." When a new owner calls, he starts a group on his link and adds the owner, the head count and the protocol. When a group is done, his filled sheets are photographed and loaded. In a week he housesits, the same link shows the sitter's list for the day.


### One record set, several ways in

There is one set of records per module. Each surface reads or writes that set in its own shape. Every surface reads one Today derivation per place, so the wall board, the sitter list and his phone cannot disagree. PETS-R23 is already built this way from one function.

| Surface | Who it is for | How you get it | What it shows | What it can write | Exists today? |
|---|---|---|---|---|---|
| Full app | Her; owner and member | Sign in; owner invites by name and role (spec 4.3) | Four rooms, Today first | Everything; Undo on one-tap writes | Yes |
| His phone link | The old hand | No-login link of the breeder kind: token hashed, revocable | His three jobs in one list: breeding, feed inventory, and the sitter's list when he housesits | One-tap ticks, counts and readings; setting up a breeding group and its owners | Partly: `/breeder` (AI-R18, Partly); group setup built at `/breeder/groups` (2026-12-11); feed inventory Missing |
| Barn board (kiosk) | Whoever is in the barn | Device pairing code; no login and no PIN (the owner, 2026-12-10; spec 4.4 asked for a PIN) | Today by place, large type | Everything the board shows, with Undo on one-tap writes | Partly: egg entry, barn day, chores, pen board; Today by place not built |
| His breeding sheet | The old hand, on paper | His own sheet, one per owner; the app can print a blank one | The group's details on top, a row per cow for what was done | Nothing directly: the filled sheet is photographed and loaded, and she enters it | Built 2026-12-12 (build step 5, spec decision 96): "Add sheet photo" on each owner's card in the group, and a blank sheet to print per owner. Other sheets and cards wait until asked for |
| Phone call or text | The old hand to her | Phone; no app | Nothing | Nothing directly; she enters it, marked "entered by phone" | Phone: yes. Text: not built; a text to the breeder only when it is really important (the owner) |
| Sitter link | Housesitter | `/sitter`, time-boxed invite (spec 4.3) | Care guide, today's chores | Chore, feeding and medicine ticks | Yes |
| Customer portal | Customer | `/account`; farm links their animals | Their animals, requests, invoices | Their own cows and calves, requests and forms | Yes |
| Hive fridge board (Hive is the household system; owner to confirm) | Household tablet | Hive household pass (spec 4.3) | Today's chores, egg count | Chore tick, egg count | Yes (board API) |

### His one simple view

**What it grows from.** The kiosk Today board (spec 4.4 already has Today's Chores) and the breeder link (`/breeder`, no login). The first draft made it one list grouped by place: Barn, Coop, Garden, Machines, Pets. On this farm his work is three jobs (the owner, 2026-12-10): the breeding business, the feed inventory, and housesitting. So the list has those three parts, and his link can also set up a breeding group. Each row has his write buttons. It reads the same derivation as the sitter list and the board API.

**Always on his screen.** Withdrawal rows ("do not sell") and anything that blocks breeding, feeding or sale. These never sit under More.

**Hidden.** Money, customer names beyond surname and tag, charts, ADG, costs, pedigrees, protocol settings, calendars, exports, rules, settings and photos. One tap away under More.

**Size and targets.** Body text 18 px on the phone and 20 px on the barn tablet; numbers 28 px; buttons 56 px with 12 px between them; no gray text on white. Expert judgment (unverified).

**Getting in.** The owner sends the link (the app does not text it) or hands over a printed card. The link opens once and signs him in, as `/breeder/link` does. The barn tablet is paired once with a code. No password and no PIN (the owner, 2026-12-10): a death or a delete on the tablet asks "are you sure" like any other screen.

**No signal.** The board paints from the device copy. A write saves locally and shows "saved on this phone," with an "as of" sync time on each screen. A sheet printed from the app is stamped with the print time and "from last synced copy."

**Phone, first screen (390 px, plain text):**

```
+--------------------------------------+
| Today, Sat Jun 13        synced 6:10 |
+--------------------------------------+
| DO NOT SELL: Ruby 31 (check label)   |
+--------------------------------------+
| BREEDING                             |
| Breed now: Hale 14          [BRED]   |
|            Pruitt 22        [BRED]   |
|            Hale 31          [BRED]   |
| CIDRs out today: 6 head     [DONE]   |
+--------------------------------------+
| FEED                                 |
| Hay: 41 bales, about 22 days [COUNT] |
| Grower feed: 6 sacks        [COUNT]  |
+--------------------------------------+
| HOUSESITTING (this week)             |
| Dogs fed, morning           [DONE]   |
+--------------------------------------+
| [ Tank ]  [ New group ]     [ More ] |
+--------------------------------------+
```

**Barn wall (tablet landscape, 1366 px, plain text):**

```
+-----------------------------------------------------------------------+
| TODAY  Sat Jun 13   [Barn] [Coop] [Garden] [Machines]  synced 6:10    |
+-----------------------------------------------------------------------+
| CALVING WATCH   Bess 214, day 279                         [CALVED]    |
| SHOTS TODAY     Pen 2 heifers, 9 head                     [DONE]      |
| DO NOT SELL     Ruby 31, until label date                             |
| EGGS TODAY      Coop A: 9      [1] [6] [12] [Other]                   |
| HAY             41 bales, about 22 days                               |
+-----------------------------------------------------------------------+
```

The barn board is the farm's, not only his: the egg row is there for whoever collects.

**Printed sheets.** One sheet is in the plan: his own breeding sheet, one per owner, with the group's details on top and a row per cow for what was done (question 5). He fills it by hand; the filled sheet is photographed and loaded into the group. The app can print a blank one in his layout. The first draft proposed five more from one print layout. Where each stands now:

1. **Barn day sheet** (shots, breed-now list, show steps, withdrawals, straws by sire): waits until asked for.
2. **Coop sheet** (POULTRY-R21): not wanted. He does not handle poultry.
3. **Garden week sheet**: not wanted (garden question 7).
4. **Machine sheet**, and a card per machine (EQUIP): waits until asked for.
5. **Pet cards and 14-day due list** (PETS-R14, Partly): waits until asked for.
6. **Chute sheet and sale packet** (CATTLE): the owner said "maybe".

**Hand-offs.** He phones his count to the person who enters data. She enters it the same day and marks it "entered by phone," so no one logs it twice. His breeding sheet is the other hand-off: a photo of the filled sheet is loaded, she enters what it says, and she copies the figures into QuickBooks by hand.

### Her full view

Her view is the same Today, with more reach behind each row.

- **First screen.** The same Today list; alerts as rows, no banner, no overview block above the work (GARDEN, PETS, SHOW).
- **Search.** One box across animals, customers, pens, beds and machines.
- **Bulk entry.** Extend the existing multi-select on `/admin/log` (spec section 7): one picking across three beds, one treatment for a pen, one booster for three cats, one fuel fill for a day.
- **Protocols and schedules.** GnRH (a hormone shot in the breeding protocol) as a protocol step (AI-R8, Missing); feed switch dates with reminder (POULTRY-R9); rotation warnings before a planting is saved (GARDEN-R6, Have); hour and mile rules on the calendar (EQUIP-R7).
- **One withdrawal mechanism.** Cattle, poultry, pets and show share one rule that blocks sale until the withdrawal ends (CATTLE-R6). The owner can override a sale with a reason; a packer delivery has no override (the owner, 2026-12-10).
- **Exports and checks.** CSV everywhere; the source beside each table figure (GARDEN-R25); "entered by" on every record; keyboard keys for count entry and Save (POULTRY, GARDEN).
- **Not in the first build.** Receipt and dash-photo OCR (EQUIP), seed catalog import (GARDEN), voice notes (SHOW). Mark these Could.

### What decides which view a person gets

**The rule, stated once (the owner's answer to question 1, 2026-12-10):** each person has a saved Simple or Full setting, and it sets their view. Their role sets what they may write. The signed-in app starts on Full until the person changes it. A personal link or a paired kiosk starts on Simple, so nobody must find the switch to reach the old hand's view. The sitter link and customer portal are their own views. The first draft of this document proposed that the surface alone decide, with no saved setting; the owner chose the setting.

Spec 4.3 has no role for an unsigned family helper. `breeder` covers one breeding group; `kiosk` is device-scoped. The old hand's link is a new token scope using the breeder-link mechanism. A new role is the owner's call.

| Specialty | Verdict | His surface | Her surface | Why |
|---|---|---|---|---|
| Cattle | Two views, one record set | Barn board, personal link (chute and sale sheets: "maybe") | Full app: Today, Animals, Log | Separate logins split the herd record (CATTLE 6.4) |
| AI | Two views | Breeder link, office kiosk, his own breeding sheet | Admin catch list, group, customer page | The first screen is the view, so his link opens on Simple (AI 6.4) |
| Show | Two views (reconciled below) | Barn-day kiosk for whoever is in the show barn; the show barn is not one of his jobs | Show string and calf page | Bill, owner page and barn board must read one record |
| Poultry | Two views | None: he does not handle poultry. The kiosk egg tile is for whoever collects | Full admin: flocks, lay rate, feed | The egg tile stays the first thing on the kiosk |
| Pets | Two views | The sitter's list when he housesits; barn-tablet Today | Pet pages, records, reminders | Helpers get simple views; his link opens on Simple |
| Garden | Two views, one model | None: he does not keep the garden. The sitter gets watering and picking instructions | Today, Plantings, Harvest, Plan | Her entry is four taps; the garden record is hers |
| Equipment | Two views | Barn kiosk: the due list, and a meter reading by whoever fills up | Fleet table, machine page, reports | He reads with gloves on a number pad; she needs the table |

### Where the specialists disagreed, and the call

| Issue | What the reports pull toward | The call | Why |
|---|---|---|---|
| Setting or link | POULTRY, PETS, GARDEN, EQUIP, SHOW use a setting in some form; CATTLE and AI reject it. The owner answered question 1. | A saved Simple/Full setting per person; a link or paired screen opens on Simple. | The owner chose the setting. Opening on Simple means he never has to find the switch. |
| Does the device decide | POULTRY and SHOW: a paired kiosk gets simple by device. GARDEN and EQUIP: a shared tablet must not decide. | A paired kiosk shows its board; a link opens on Simple; a signed-in person gets their saved setting. | Pairing exists (spec 4.4); a shared tablet carries no person. |
| Barn board or link | AI uses the breeder link; CATTLE and SHOW use the kiosk. | Kiosk for the barn tablet; link for his phone. | Both exist; one derivation feeds both. |
| A role for him | EQUIP "barn role"; PETS "helper" role. Neither is in spec 4.3. | Token scope on the link first. A role is the owner's decision. | Widens the breeder link into a new scope. That changes spec 4.3 (breeder covers heats, bred marks and group feeding only) The owner approved it on 2026-12-10 and widened it to setting up a group; spec 4.3 needs the amendment written before build. |
| Texts to him | EQUIP, PETS, SHOW, GARDEN, AI propose texts; CATTLE and AI say the app sends none. Spec section 6: no customer messages; alerts to owners and members. | Reminders go out through ntfy, one topic per kind of person (the owner, question 4). No routine texts; a text to the breeder only when it is really important. | ntfy already carries the breeder's heat alerts; the 2026-12-07 decision bars automatic customer messages. |
| Kiosk writes | CATTLE puts calving, weights and treatments on the barn board. | No login and no PIN on the barn tablet (the owner, 2026-12-10). One-tap writes keep Undo. | The owner's call. It replaces the PIN rule of spec 4.4, which limited kiosk writes to quick actions. |
| Type size | 16 to 20 px across reports; the audit's 14 px rule. | 18 px phone, 20 px barn tablet, 16 pt print. | AI says 16 px is too small for him. All unverified. |
| Printed lists | CATTLE: chute sheet, catch list and barn wall are three lists for one barn. | His own breeding sheet only. The barn sheet and machine sheet wait until asked for; no coop or garden sheet. | The owner: "all he cares about are his existing sheets." |
| Kiosk Today | POULTRY, PETS, CATTLE, SHOW, AI each want a board. | One Today board with rows by place. | Skeptic overlap (c). |
| Eartag rule | AI called it pending; SHOW exempted calves under 18 months. | Skeptic correction: in force since 5 Nov 2024; show cattle covered at any age. | Corrected version used. |

### Bringing each of them on board

**Her, first five minutes.** Sign in. Set the property facts the reports name first: zone and frost dates (GARDEN), then the first flock, pet or machine with its meter (POULTRY, PETS, EQUIP). Log one entry and see Undo. Create his link from Today.

**Him, first five minutes.** The owner pairs the barn tablet with a code, or sends the link, and sits beside him for one practice tick. His own sheet stays in his hand; the screen only has to beat it at one thing first. One sentence: "Tap the cow, then Bred." His first tap is a cow he has just bred.

### Risks

| Risk | Guard |
|---|---|
| Two views drift apart | One Today derivation per place. Test: board, sitter list, board API and his link show the same rows for the same day (PETS-R23 pattern). |
| The simple view hides something he needs | Withdrawal and blocking rows are never under More. Everything he can record is on his screen. |
| Shared tablet, no identity | The shared barn tablet records its device as the actor on each write (spec 4.2 deviceId); the person is asked once per session. "Entered by phone" stays on phone entries. No PIN, by the owner's choice: a death or a delete keeps its confirm step, and the record names the device. |
| Personal link leaks | Token hashed and revocable; re-issue invalidates the old one (spec 4.3). No costs; customer names only as surname and tag. |
| Signal drops mid-entry | Local-first writes; "saved on this phone"; "as of" time. Kiosk offline behavior not checked (CATTLE-R21). |
| Phone-call entry counted twice | One entry, same day, "entered by phone." Her entry is the record. |
| A sheet printed from the app goes stale | Print time and "from last synced copy" on it. His own sheet is filled by hand and is the record until its photo is loaded. |
| Withdrawal date is wrong | Show "check the label" until the product's withdrawal is confirmed (US Lutalyse, a hormone shot, unverified; AI, CATTLE). |
| Too many sheets and boards | One Today board. One sheet: his own. Any other sheet is built only when asked for. |

## 2. What every specialty needs from the same machinery

Seven reports asked for the same fourteen mechanisms in their own words. Each is defined once below as X-R1 to X-R14.

| Mechanism | What it is in one line | Specialties that need it (IDs) | In the app today |
|---|---|---|---|
| Rule-driven schedules | Trigger, interval, lead time and source that project dates | CATTLE-R4, R5; AI-R8, R10; POULTRY-R9, R17; PETS-R9, R25; GARDEN-R4; EQUIP-R5, R7; SHOW-R2 | Partly. SyncProtocol (spec 5.2); `maintenanceDue`; frost dates (`season-plan.ts`). GnRH billed, not a step. |
| Reminders and one calendar | Due items from every module, one delivery path | AI-R5; PETS-R6; EQUIP-R8; SHOW-R2; GARDEN-R5; CATTLE-R9 | Partly. Calendar projection (spec 6). Email and push only. Cron runs heat-check and weather only. |
| Chores and checklists | Recurring jobs, ticks with Undo, item lists | CATTLE-R18; SHOW-R5, R10; EQUIP-R15; GARDEN-R3; PETS-R23 | Have for chores (spec 5.1). Partly for checklists. |
| Printed sheets and packets | One template, one page, date and time made | AI-R17 (his breeding sheet, the one sheet in the plan). Waiting until asked for: CATTLE-R17, R18; SHOW-R17; PETS-R14, R15; EQUIP-R22. Dropped: POULTRY-R21; GARDEN-R15 | Partly. Browser print with a print stylesheet (globals.css; Print button on the cattle animal page). His breeding sheet prints from `/admin/cattle/group/sheet` on the one template, `PrintSheet`, with the day and time it was made (built 2026-12-12, spec decision 96). No PDF library is installed; the CareGuide PDF in spec 5.10 is not built. No other sheets. |
| Texts and phone-in entry | Who gets a text; calls typed in | PETS-R6; SHOW-R18; EQUIP section 7; POULTRY helper text | No routine texts (the owner); reminders go through ntfy. Partly for phone entry. |
| Readings | Dated values with unit, person, limit | EQUIP-R3, R4; AI-R5 to R7; POULTRY-R10; SHOW-R4; CATTLE-R10; PETS-R11; GARDEN-R18 | Partly. `latestReading`; `weight-record.ts`. No nitrogen or soil series. |
| Supplies and stock | On-hand, threshold, lot, expiry, usage target | AI-R3, R4; EQUIP-R9, R10; GARDEN-R7; POULTRY-R18; SHOW-R10; Pets medicine | Partly. SupplyItem (spec 5.11); `MedInventory`; `drawStraw`. |
| Money | Cost and income rows with an allocation target | AI-R20; SHOW-R12, R14; POULTRY-R13, R16; EQUIP-R12, R24; PETS-R18; CATTLE-R28 | Partly. Purchases, `billing.ts`, `group-billing.ts`, `costOfOwnership`. No batch or bed target. |
| Contacts | One contact, roles, tap-to-call numbers | PETS-R12, R13; EQUIP-R17; CATTLE-R16, R31; AI-R9 | Have for tags (`contact.ts` 14-23). Missing mechanic and dealer roles, after-hours label. |
| Identifiers and papers | Tags, chips, licenses, serials, dated documents | CATTLE-R8; AI-R23; SHOW-R7, R8, R9, R23; PETS-R2; EQUIP-R1, R2, R13 | Partly. `tagNumber`, serial, straw ID, Attachment. Missing official eartag, microchip, license, DNA date. |
| Compliance and safety | Withdrawal, movement papers, sale rules, label intervals, each sourced | CATTLE-R6, R9; AI-R22, R23; SHOW-R6, R23; POULTRY-R12, R14, R28; GARDEN-R7, R9; EQUIP-R28, R29; PETS-R25 | Partly. Cattle withdrawal flag and sale block (`health-record.ts` 111-123). Missing for flock, pets, sprays, papers. |
| Offline and sync | Device copy, queued writes, "as of" time | CATTLE-R21; POULTRY-R22; PETS-R24; EQUIP-R20; GARDEN-R14; AI-R18; SHOW-R16 | Have in principle (spec 4.2). Kiosk and print "as of" not built. |
| Mistakes | Undo, edit, Trash, who changed it | AI-R2, R30; POULTRY-R20; GARDEN-R2; SHOW-R19; PETS-R7, R21; EQUIP-R19; CATTLE-R1 | Partly. Undo on every one-tap write (spec decision 99, 2026-12-12), each screen writing its own; the one write wrapper of X-R13 is not built. Trash (`record.ts`); field audit (spec 4.2). |
| Export and sharing | CSV, print, read-only links | CATTLE-R26; PETS-R20; EQUIP-R23; POULTRY-R23, R25; GARDEN-R26; AI-R28 | Partly. `lib/csv.ts` used by reports only. Breeder and sitter links exist. |

### Schedules from a protocol or a rule

- **Must do:** turn a trigger into dated items. Triggers are a date the family entered, an offset from an anchor (breeding, arrival, planting, a shot), an hour or mile meter, a forecast, or a reading past a limit.
- **X-R1:** Every schedule is a Rule record: trigger, interval or offset, lead time, and a source (vet, label, manufacturer, extension, farm). It projects dates and stores none. No date appears unless the family entered its anchor or interval (PETS-R4). Serves CATTLE-R4, R5; AI-R8, R10; POULTRY-R9, R17; PETS-R9, R25; GARDEN-R4; EQUIP-R5, R7; SHOW-R2.
- **Personas:** A edits the rule and sees its source. B sees only the due item, animal or machine name first.
- **Smallest build:** copy the shape of `maintenanceDue` for offset and weather triggers. Add GnRH to `PROTOCOL_STEPS` first (AI-R8).

### Reminders and the one calendar

- **Must do:** one list of due items, one lead time per trigger, one delivery path.
- **X-R2:** One daily job evaluates every Rule and writes due items to Today, the calendar and the notifier. Modules add rules, not calendar rows. Serves AI-R5; PETS-R6; EQUIP-R8; SHOW-R2; GARDEN-R5; CATTLE-R9; the poultry feed switch.
- **Personas:** A gets the calendar. B gets the same items on his link and the kiosk board. Both get ntfy: one topic per kind of person, open to anyone on the farm (question 4, answered 2026-12-10).
- **Smallest build:** add the `maintenance_due` sender first; the trigger and `DEFAULT_LEAD_DAYS` exist. Make `dueOn` use the earlier of date and overdue meter (EQUIP-R7).

### Chores and checklists

- **Must do:** recurring and one-off jobs; a tick with Undo; a missed day stays on its own date; checklists for pre-use, show boxes and barn-day steps.
- **X-R3:** A checklist is a ChoreTemplate with items, and a tick is a write with Undo. Derived jobs (egg round, feed, frost cover) come from one derivation shared with the sitter list. Serves CATTLE-R18; SHOW-R5, R10; EQUIP-R15; GARDEN-R3; PETS-R23; AI-R1.
- **Personas:** A adds templates. B ticks on the kiosk, one tap.
- **Smallest build:** an items list on ChoreTemplate, reusing `barn-day.ts` steps.

### Printed sheets and packets

- **Must do:** one print template, used first for his breeding sheet. Each sheet printed from the app shows the date and time made, the last sync time, one page, large type.
- **X-R4:** One template on the print-stylesheet path, with sections from the same derivation as the screen. The spec names `@react-pdf/renderer` (spec line 46) but it is not installed, so choosing it is a build decision. Each plan prints once (PETS-R15). Serves his breeding sheet first (AI-R17), and the other sheets in the table only if they are asked for. Built 2026-12-12 (build step 5, spec decision 96): `PrintSheet` is the one template, on the browser's print with the print stylesheet; its stamp says when the sheet was made and when this device last synced. No PDF library was added.
- **Type size, unresolved:** GARDEN-R15 and POULTRY-R21 say 16 pt; PETS-R14 says 14 pt minimum on cards. Proposed: 16 pt sheets, 14 pt cards. Expert judgment, unverified. GARDEN-R15 and POULTRY-R21 are dropped; the sizes stand for any sheet that is built.
- **Personas:** B fills his own sheet by hand. A loads the photo of the filled sheet and enters what it says.
- **Smallest build:** one sheet component with a header and section slots. Start with the old hand's own breeding sheet: one per owner, the group's details on top and a row per cow for what was done, with a place to load a photo of the filled sheet (question 5, answered 2026-12-10). The chute sheet and the fleet due list come after it, if they are wanted.

### Text messages and phoning it in

- **Must do:** say who types in a call, and when a text is worth sending. No text channel exists, and reminders go through ntfy instead (question 4). Customers never get automatic messages (decision of 2026-12-07, as the reports cite it).
- **X-R5:** No routine texts. The owner allows one case, a text to the breeder when something is really important; which events count is not decided, so nothing sends a text until it is. Phone entries carry a source ("by phone") and the caller's name. A link can go out by text from the owner's own phone with no app channel. Covers what the reports asked for as texts: PETS-R6; SHOW-R18 (Could); the equipment report's text to the dad; the AI breeder link; the poultry helper text (parsing not built).
- **Personas:** B phones the count; A enters it the same day, marked "by phone."
- **Smallest build:** add `by` and source to heat, breeding, count and reading records. Add `text` to `DELIVERY_CHANNELS` only when the owner names the events worth a text.

### Readings

- **Must do:** a dated value with unit, person, and a limit or maximum age. Used by meters, weights, tank levels, brooder temperatures, soil tests.
- **X-R6:** One Reading record per subject and kind: value, unit, date, by, optional threshold and maximum age. Staleness is an X-R1 rule. Serves EQUIP-R3, R4; AI-R5 to R7; POULTRY-R10; SHOW-R4; CATTLE-R10; PETS-R11; GARDEN-R18. ADG and 205-day weights are derived, not stored.
- **Personas:** B at the tank, or whoever fills a machine, enters a number in two taps from the tank or machine screen. A sees the trend.
- **Smallest build:** the equipment meter and cattle weight record are the two existing series. Liquid nitrogen is the first new kind. The owner checks the tank quarterly and may add a sensor, so a reading must be something a sensor can write too.

### Supplies, medicine and stock

- **Must do:** on-hand, unit, threshold, lot, expiry, and usage against a target (animal, bed, machine, flock).
- **X-R7:** One stock mechanism with a kind field (supply, medicine, seed, part, spray, feed, semen). Records stay in their modules: feed (spec 5.3), medicine (`MedInventory`), straws (`SemenInventory`). One shelf view filters them. A nitrogen tank is an asset with Readings. Serves AI-R3, R4; EQUIP-R9, R10; GARDEN-R7, R19; POULTRY-R18; SHOW-R10; Pets medicine.
- **Personas:** A searches the shelf. B sees "one filter left" on the barn board.
- **Smallest build:** add `engine_parts` to `SUPPLY_CATEGORIES` (the owner agreed, Q30). Copy lot and expiry from `MedInventory`.

### Money: cost and income

- **Must do:** every cost and sale lands in rows with an allocation target: animal, batch, bed, flock, machine, or household.
- **X-R8:** Each cost and income row carries amount, date, category, allocation target and scope (farm or household). Invoices and bills are views of these rows. Serves AI-R20; SHOW-R12, R14; POULTRY-R13, R16; EQUIP-R12, R24; PETS-R18; CATTLE-R28.
- **Personas:** A reads cost per cow or machine. B sees no money on his link.
- **Smallest build:** add the target and scope to existing purchase and sale rows. Store the dates and show how long an animal was held (the owner, Q25). The tax preparer names the holding-period rule and the depreciation class.

### Contacts

- **Must do:** one contact per person or firm, with roles, and every number tappable.
- **X-R9:** Use the existing Contact. Add mechanic and dealer roles, and an "after hours" label on a phone number. Vet and emergency numbers appear on every guide. Serves PETS-R12, R13; EQUIP-R17; CATTLE-R16, R31 (a lab role only if wanted); AI-R9.
- **Personas:** A links a contact to a repair. B taps the number on the screen.
- **Smallest build:** two roles in the tag list and a label on phone entries.

### Identity of animals and things

- **Must do:** each animal and thing carries its identifiers, each with value, issuer, verified date and expiry where one applies. Papers attach with a type and date.
- **X-R10:** An identifier list on Animal and Equipment, and document attachments with type, certificate number, issue date and expiry or validity window. Serves CATTLE-R8; AI-R23; SHOW-R7, R8, R9, R23; PETS-R2; EQUIP-R1, R2, R13.
- **Personas:** A enters a tag once and it shows on every card. B reads the tag number on the barn board.
- **Smallest build:** official eartag and microchip first, since they carry legal or travel use. Reuse Attachment. Tags applied before 5 Nov 2024 stay official for life (checked).

### Compliance and safety records

- **Must do:** every rule the app acts on shows its source and the date checked. A rule that varies by state or label says "check the label" or shows the state's table.
- **Varies by state:** CVI (the vet's health certificate for moving cattle) validity and entry permits; TB (tuberculosis) and brucellosis windows; Texas egg and cottage-food licenses; county rabies rules.
- **Varies by label:** withdrawal days; pre-harvest intervals; medicated-feed egg withdrawal; the US Lutalyse withdrawal (not confirmed on DailyMed).
- **Federal:** the APHIS (federal animal health agency) eartag rule (in force since 5 Nov 2024); PTO (tractor power shaft) guards (29 CFR 1928.57); SPCC (federal fuel-spill plan) thresholds (WRRDA caveat).
- **X-R11:** One withdrawal rule for every product and target. It blocks sale, slaughter, egg sale and harvest until the end date. A sale has one owner override, with a reason. A packer delivery has none (the owner: "no override"). Serves CATTLE-R6, R9; AI-R22; SHOW-R6, R23; POULTRY-R12, R28; GARDEN-R7, R9; EQUIP-R28, R29; PETS-R25.
- **Personas:** A reads the rule and its source. B sees a red flag and the end date in plain words.
- **Smallest build:** keep withdrawal days on the product; read them into flock, pet and bed records. The packer check is in the sales screen (sales-screen.tsx, ProcessingTab, about lines 780 to 800), not in processing-record.ts; move it into the domain next to the sale check, and take its override out.

### Offline and sync

- **Must do:** every screen paints from the device copy; writes queue; each record and print shows its last sync time.
- **X-R12:** A visible "as of" time on every screen and print. Reminders send when signal returns. Kiosk writes survive a reboot (untested). Serves CATTLE-R21; POULTRY-R22; PETS-R24; EQUIP-R20; GARDEN-R14; AI-R18; SHOW-R16.
- **Personas:** B sees "as of Tuesday 6 a.m." on the barn tablet.
- **Smallest build:** show the engine's sync time on the kiosk and the print template. Test a kiosk write through a reboot before any barn promise.

### Mistakes: Undo, edit and who changed it

- **Must do:** every one-tap write offers Undo for at least 10 seconds; an edit keeps the old value; a delete goes to Trash.
- **X-R13:** One write wrapper that returns an Undo token, writes the audit row, and sets the actor (signed-in person, kiosk name, or "by phone"). Serves AI-R2, R30; POULTRY-R20; GARDEN-R2; SHOW-R19; PETS-R7, R21; EQUIP-R19; CATTLE-R1.
- **Personas:** A opens a record's history. B taps Undo on the toast.
- **Smallest build:** route every write through the Undo toast already used for death.

### Export and sharing

- **Must do:** each list exports CSV and prints; people without a login get a read-only link; customers see only their own animals.
- **X-R14:** Every list has CSV and print. Links for the breeder and the sitter only, as spec 4.3 defines them. A helper or buyer link is a new role and needs a spec 4.3 amendment and the owner's decision. A year-end sheet for the tax preparer comes from the same query. Serves CATTLE-R26; PETS-R20; EQUIP-R23; POULTRY-R23, R25; GARDEN-R26; AI-R28.
- **Personas:** A exports a year. B gets the link.
- **Smallest build:** widen `lib/csv.ts` beyond reports.

### Where specialties overlap or collide

- **One animal, three records.** Own herd, customer group and show string can disagree on the bill and the barn board. Rule: one Animal record; ownership, program and show are attributes and views, never copies.
- **One withdrawal board.** Cattle sales, AI Lutalyse, show calves, flock medicine, pet doses and sprays. Rule: one withdrawal rule (X-R11). A spray targets a bed, not an animal, but uses the same fields.
- **Barn printouts.** Chute sheet, catch list, barn wall, show day, coop sheet. Rule: one day derivation feeds the screens. The owner answered Q5: only his own breeding sheet is in the plan. The chute sheet is a "maybe", the coop sheet is not wanted, and the rest wait until asked for.
- **One calendar.** Rule: the calendar is derived. `garden-watch.ts` writes calendar events directly today; move it onto a rule.
- **Simple and Full views.** The reports split: AI and CATTLE rejected a setting; SHOW, GARDEN, POULTRY, PETS and EQUIP proposed one. The owner decided (Q1): one data model, each person has a saved Simple/Full setting, and a link or paired screen opens on Simple (Section 1).
- **Pregnancy checks.** Code uses 35 days from breeding for ultrasound; Missouri says about 30 days after conception. The farm checks three ways: blood test, ultrasound and palpation (the owner). Rule: each method stores its earliest day and count start; the vet's day wins, and the lab's for a blood test.
- **Who writes and who hears.** Customers write only their own records: their cows (decision 60), their calves' edits (2026-12-07 note), and requests and forms. Farm records about them (weights, treatments, sales) are written only by the farm; no module messages a customer on its own. Rule: customer messages are drafts the farm sends.

### Additions to the data model

| Record | New field or record | Needed by (IDs) | Note |
|---|---|---|---|
| Animal (all species) | Identifier list: kind, value, issuer, verified date, expiry | CATTLE-R8; AI-R23; SHOW-R8; PETS-R2 | Official eartag, calfhood tag, DNA date |
| Animal (pet) | Microchip, rabies tag; license optional | PETS-R2 | No dog is licensed here, so no license reminder. Reptiles are pets too |
| Document (Attachment) | Type, certificate number, issue date, expiry or window | SHOW-R7, R23; CATTLE-R9; EQUIP-R2, R13 | CVI, test papers, registration |
| Reading (new) | Subject, kind, value, unit, date, by, threshold | AI-R5; EQUIP-R3; POULTRY-R10; SHOW-R4; PETS-R11; GARDEN-R18 | ADG derived |
| Weight record | Adjusted label, dam age, 160 to 250 day check | CATTLE-R10 | Show both, labeled |
| Tank (asset) | Tank-maker minimum and holding time, check interval | AI-R5 to R7 | Level comes from Reading. The owner checks quarterly; a sensor may come later |
| Straw batch | The owner it was ordered for (`ownerContactId`, already there) | AI-R3 | Semen is ordered for a named owner |
| Calving record | Second calf row | CATTLE-R3 | Twins, dead calf. Built 2026-12-11 (build step 2a) |
| Flush record (new) | Donor cow, date, embryos collected and where each went | No requirement ID yet (cattle full report, section 8, item 7) | Built 2026-12-11 (build step 2a) |
| Health record | Lot, certificate photo, parasite and heartworm types | PETS-R3, R9, R10 | Withdrawal fields shared |
| Flock health record (new) | Withdrawal fields as cattle | POULTRY-R12, R28 | Blocks egg sales |
| Treatment | Refuse blank product or dose unit | CATTLE-R7 | Per-field error |
| Cattle sale | Final weight, destination state (buyer and price are already stored) | CATTLE-R9, R16; SHOW-R12 | Closes the bill |
| ShowEntry | Deadline, fee, class, placing, entrants, premium | SHOW-R1, R11 | Result stops being free text |
| Flock | Purpose, arrival and first-egg dates | POULTRY-R1, R6 | Starts the lay clock |
| Egg log | Cracked, dirty, graded or washed | POULTRY-R2, R13 | Kitchen stock leaves out cracked eggs; dirty eggs count (the owner) |
| Feed plan | Switch-on date | POULTRY-R9 | Fires through X-R2 |
| Meat batch (new) | Chick order, dates, weights, costs | POULTRY-R15 to R17 | In this phase (the owner); assume a processor |
| Harvest entry | Bushel, pint, gallon, dozen | GARDEN-R1 | Enum change |
| Care action | Pre-harvest interval, harvest-allowed date | GARDEN-R7, R19 | From the label |
| Maintenance log | Hours required; parts with part number | EQUIP-R6, R9 | Blank hours must not reset |
| Repair record (new) | Symptom, date, cost, contact, down reason | EQUIP-R16, R17 | `down` status exists |
| Fuel log | Pump or bulk, fuel type, tank size | EQUIP-R11, R28 | SPCC flag later |
| Equipment | ROPS and seat-belt flags; tire date code | EQUIP-R14, R29 | |
| CareGuide | Garden section; poison line; sitter spending limit | GARDEN-R17; PETS-R12, R26 | Poison fee unverified |

## 3. Cattle ranching

Full report: [cattle.md](design-requirements-2026-12-10/cattle.md)

**Verdict on views:** Two views on one record set: the full app for the twenty-something, and a barn board and a no-login link for the old hand. The report rejected a simple-and-full toggle because he would not find the switch. The owner chose a saved Simple/Full setting (question 1); his link and the barn board open on Simple, so he never has to find it.

### The work in brief

A cow-calf herd of a few dozen head runs on a yearly cycle: breeding in spring or summer, pregnancy checks in fall, calving in late winter or spring, vaccination in spring and fall, weaning and sale in fall, hay all winter. Daily work is counting cattle, checking water and feed, and watching the calving pen. Timing is typical, not this farm's calendar (not checked).

| Job or event | When | Where | What gets written down, and why |
|---|---|---|---|
| Heat and AI | Standing heat; breed about 12 hours later | Owner, in the lot | Heat time, cow, straw, technician. Sire is needed for calf papers; for a customer's cow it comes later, from his sheet |
| Pregnancy check | By blood test, ultrasound (about 30 days) or palpation (40 to 45); the vet's day wins, and the lab's for a blood test | Vet or owner, in the chute | Bred or open, method, date. Open cows are culled or rebred |
| Calving | Due date, 2-week watch window | Owner, at night, calving barn | Dam, calf tag, sex, birth weight, ease score (how hard the birth was), alive. Feeds calf papers and calving interval |
| Calfhood brucellosis vaccine | Heifers 4 to 12 months | Vet | Official tag and tattoo, form VS 4-26, date, lot. Required for a heifer that moves or sells |
| Vaccination and deworming | Spring, fall, weaning | Owner, in the chute | Product, lot, dose, route, booster due, withdrawal end (days a treated animal must wait before sale or slaughter) |
| Weaning | About 120 to 210 days (typical) | Owner | Weaning weight, when one can be taken (the farm has no scale). With birth weight, gives the 205-day weight (a standard weight at 205 days of age) buyers use |
| Culling | After an open check, udder, temperament, age | Owner, at the chute | Reason, sale or cull, destination. Feeds tax treatment |
| Sale | Barn, private sale, or truck | Owner, at the barn | Buyer, price, weight, ID tags, health papers, CVI (the vet's health certificate for moving cattle) if leaving the state |
| Death | When found | Owner, in the pasture | Date, tag, cause, vet visit, disposal. Keeps the herd count right |

### What the twenty-something needs

- **First screen is Today:** due and overdue jobs, one per row, with calving watch, pregnancy checks, withdrawals ending, boosters and the hay run-out date. No overview block above the list.
- **One search box** for cows, customers and pens. "Bess 214" opens the cow, her calving record and next due date.
- **One form per event,** defaulting to today, last product and last pen. Multi-select logs one treatment for a whole pen.
- **Derived dates:** due date, calving window, booster, withdrawal end, weaning window. She should never pick a status the app can work out.
- **A calving creates the calf** with dam and sire linked. An unknown sire is a flag, not a blocked save.
- **Undo after every write,** with time and person recorded.
- **Distrust triggers:** a due date that moves without a note; a weight labeled adjusted when it is not; a withdrawal shown as "cleared" with no record; a cow with different names or numbers on different screens.

### What the old hand needs

On this farm the old hand's cattle work is the breeding business (chapter 4); the herd's records are hers. This subsection is the report's picture of a person like him at the chute and the calving pen, and it shapes the barn board that anyone in the barn uses.

- **Today:** a pocket notebook, a spiral calving book, a wall calendar, the feed-store whiteboard for hay, and the vet's paperwork in the truck. He knows cows by sight and counts them from the truck.
- **Moments a screen beats the notebook:** calving night, in wet gloves, with date, tag, sex and alive; the chute day, to see which cow got which shot; a sale, with birth date, weights and vaccinations on one sheet; a withdrawal shown as a red line on the barn board.
- **What makes him quit:** a login, a menu he must find, a page that asks him to pick a status, small type, tips about farming, a number that differs from his notes, a lost entry.
- **Targets (expert judgment, unverified):** 56 px or more, with space between, and a large number pad. No typing on the phone in the barn.
- **Non-screen options:** a barn wall screen (kiosk) with calving watch and withdrawals; the breeder-style link, sent from the owner's own phone; a phone call to the house person, who enters it the same day. The report also proposed a printed chute sheet each morning and a sale sheet per animal; the owner's answer to both is "maybe", so neither is built yet.
- **Words:** "calved," "bred," "open," "bull calf," "shot," "sold," "dead," "hay left." Dates as "Monday the 14th."

### Design

- **Shared underneath:** Animal (tag, name, sex, birth date, owner); CattleProfile (breed, registrations, sire, dam, horned/scurred/polled, color, embryo, percent breed, price, comments); BreedingRecord with pregnancy check; CalvingRecord; HeatRecord; HealthRecord with withdrawal end; MedInventory; WeightRecord; SaleRecord; zone and feeding plan. Derived lists: due dates, calving watch, withdrawal board, risks, breed-now list.
- **Her view, first screen:** Today.
  - Log a heat: 2 taps.
  - Log a pen's vaccination: 5 to 6 taps.
  - Record a calving: 6 to 8 taps (estimate).
- **His view, first screen:** the barn board (kiosk or wall tablet): calving watch, shots due, withdrawals, hay. Big type, two colors (due, under withdrawal), no menu.
  - Record a calving: 5 to 6 taps, with no login and no PIN.
  - Give the day's shots: 1 tap per animal, no PIN, or he phones it in and the house person enters it.
  - Check hay: 0 taps. Bales are mostly round; some are square (hay and alfalfa).
  - Hidden on the barn board: menu, reports, customer pages, protocol steps, pedigree, risks, settings, invoices. The feed count is not hidden: keeping the feed inventory is one of his jobs.
  - On the wall: calving watch and the withdrawal board. A chute sheet each morning and a sale sheet per lot are a "maybe" (the owner).

Her first screen (phone, 390 px):

```
+------------------------------------+
| Today                     [search] |
+------------------------------------+
| CALVING WATCH                      |
| Bess 214   day 279   [Log calf]    |
| PREG CHECK DUE: 7 cows   [Open]    |
| WITHDRAWAL ENDS: Ruby 31, Dec 14   |
| BOOSTERS DUE: Heifer pen 2, 9 hd   |
| HAY: 41 bales, runs out Jan 5      |
+------------------------------------+
```

His first screen (barn tablet or phone in landscape):

```
+------------------------------------+
| MONDAY, DEC 14                     |
| CALVING NOW                        |
| [ BESS 214 ]  due today [CALVED]   |
| SHOTS TODAY                        |
| Pen 2 heifers, 9 head     [DONE]   |
| UNDER WITHDRAWAL, DO NOT SELL      |
| RUBY 31, clears Dec 14             |
| HAY LEFT 41 bales, about 22 days   |
+------------------------------------+
```

### Requirements

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| CATTLE-R1 | Every breeding, calving, treatment, weight and sale record can be edited and deleted, with Undo | Both | Must | Have (spec 4.5; audit A22 fixed) |
| CATTLE-R2 | Calving saves with its breeding, dam, calf, sex and ease; calf inherits sire | Both | Must | Have (spec 5.2; calving-record.ts) |
| CATTLE-R4 | Projected due date and calving window from breeding plus gestation | Both | Must | Have (breeding-record.ts) |
| CATTLE-R5 | Earliest pregnancy-check day for each of the farm's three methods (blood test, ultrasound, palpation); earlier checks flagged | Both | Must | Built 2026-12-12 (build step 9, spec decision 102): blood test 30, ultrasound 35 and palpation 45 by default, set in Settings; a check earlier than its method's day is flagged, not refused; "visual" is gone (an old one reads as palpation) |
| CATTLE-R6 | Withdrawal end shown; sale blocked until it passes, with override and reason; a packer delivery refused with no override (the owner) | Both | Must | Partly: sale, flag and packer delivery are all checked, but the packer delivery still takes an override; show calves are in SHOW-R6 |
| CATTLE-R7 | Treatment keeps product, lot, dose and unit, route, giver; blank refused | Both | Must | Partly (audit A16) |
| CATTLE-R8 | Official eartag, calfhood tag or tattoo, and official-tag flag per animal | Both | Must (if it moves or sells) | Missing |
| CATTLE-R10 | Both weights shown, labeled unadjusted and adjusted (the owner: "show both"); adjusted only for ages 160 to 250 days | Both | Must | Built 2026-12-12 (build step 10, spec decision 103): the 205-day weight unadjusted and, for weaning ages 160 to 250 days, adjusted for the dam's age (the Beef Improvement Federation's additions), both labeled, on an animal's Weights and the Weights screen; when it cannot be worked it says what it needs |
| CATTLE-R12 | Heat logged in two taps; breed-by time 12 hours after standing heat | Both | Must | Have (spec 5.2; heats-panel.tsx) |
| CATTLE-R13 | Every straw, tank and sire recorded with straw ID and tank position | Both | Must | Have (spec 5.2) |
| CATTLE-R14 | Open cow goes to cull or rebreed list in one tap; decision kept | Both | Must | Built 2026-12-12 (build step 9, spec decision 102): Came back open on the breeding log, Re-breed or Cull in one tap with Undo, the choice kept on her check; a cow to cull leaves the re-breed count and the mating planner |
| CATTLE-R15 | Death records date, tag, cause, vet visit, disposal | Both | Must | Partly (spec 7; audit A15) |
| CATTLE-R16 | Sale records buyer, price, weight, date, papers handed over | Both | Must | Have (spec 5.2 SaleRecord) |
| CATTLE-R18 | Chute sheet prints for the day: shots, boosters, withdrawals | B (A may use) | Could (the owner: "maybe") | Partly: no print layout found |
| CATTLE-R19 | Hay projection with run-out date from bale stock and feeding rate | Both | Must | Have (spec 5.3; decision 76) |
| CATTLE-R21 | Every screen works with no signal; entries sync later | Both | Must | Have per spec 4.2; kiosk not checked |
| CATTLE-R22 | Customer's cow transferred, not sold; owner sees her history | Both | Must | Have (decision 78) |
| CATTLE-R23 | Customer messages are drafts the farm sends; app never sends | Both | Must | Have (decision 78) |
| CATTLE-R27 | Deleted records kept in Trash for 30 days | Both | Must | Have (spec 4.5; record.ts 73) |
| CATTLE-R29 | No more than five options at once on a phone form | B | Must | Partly. Held by a test for the old hand's screens (his link and the barn tablet, `old-hand-choices.test.ts`, 2026-12-12; spec decision 99); the owner's forms are not held to it (audit A17, C12) |
| CATTLE-R32 | A cow's details are one tap from her page: pedigree, genetics and registrations (the owner, 2026-12-11: "cattle need their details - pedigree, genetics, registrations, etc to be easily accessible") | A (B may use) | Must | Built 2026-12-11 (look stage K5): Pedigree, Registrations and Genetics are chips under her story, one tap from the top of her page, and the one open is kept in the address |

Eleven further rows are in the full report (CATTLE-R3, R9, R11, R17, R20, R24, R25, R26, R28, R30, R31). R9 (CVI) and R31 (destination-state tests) matter most, since animals here do cross a state line. R3 (twins) was built 2026-12-11 (build step 2a), along with flush records, which have no row yet.

### Biggest gaps

1. **No official ID record (CATTLE-R8).** Only tag number and color are stored. Hurts both: buyers and state moves need them. Evidence: no official-ID field in `packages/modules/cattle/src` or the cattle screens (search not exhaustive). Smallest change: optional official tag and verified flag on the animal, plus a Today flag for intact animals over 18 months without one.
2. **Weights are unadjusted only (CATTLE-R10).** The formula at weight-record.ts 80 to 89 is right, but there is no age-of-dam adjustment and no 160 to 250 day window. Hurts both. Smallest change: a pure BIF function beside `unadjusted205DayWeight`, labeled "adjusted" only inside the age window.
3. **Pregnancy-check days disagree with extension sources (CATTLE-R5).** The app's 35-day ultrasound is later than the about 30 days in Missouri G2042; the 150-day "visual" value is a placeholder. Hurts A (wrong trust) and B (a bred cow read open is sold or rebred). Smallest change: the vet confirms the days for ultrasound and palpation and the lab the day for a blood test; drop "visual", which is not one of the farm's three methods.
4. **Treatments can be blank or hard to target (audit A5, A16, A17).** A treatment saved with no product; the cow list showed two cattle; the log could not find a customer's cattle. Hurts B most. Marked fixed 2026-12-10; the code fix was not checked. Smallest change: refuse a treatment with no product or dose unit; search the whole herd and customers' cattle.
5. **The packer gate is in the screen, not the record.** Slaughter before withdrawal ends is illegal (FDA). The Processing tab blocks a delivery under withdrawal (sales-screen.tsx, ProcessingTab, about lines 780 to 800), but any non-empty override reason lets it through, and processing-record.ts has no check of its own. Smallest change: move the check into the domain and take the override out (the owner: "no override").

### Rules the app must know

| Rule | Value | Source or "unverified" |
|---|---|---|
| Gestation, planning default | 283 days; recent averages 278.6 and 280.2 | Spec 5.2; https://pmc.ncbi.nlm.nih.gov/articles/PMC10908381/ |
| Ultrasound check, earliest day | App 35 days from breeding; extension about 30 days after conception | https://extension.missouri.edu/publications/g2042 (checked; count start differs) |
| Palpation, earliest day | App 45; extension about 40 days after conception, before 45 only by a licensed vet | https://extension.missouri.edu/publications/g2042; https://ask.ifas.ufl.edu/en/publication/AN394 (checked) |
| Blood test, earliest day | App 30 days from breeding; the lab says when a sample can be drawn | Unverified |
| "Visual" check | In the app at 150 days; not a pregnancy test and not one of the farm's three methods, so it goes | Unverified |
| Unadjusted 205-day weight | (weaning minus birth weight) / age in days x 205, plus birth weight | https://www.canr.msu.edu/news/calculating_calf_adjusted_weaning_weights_and_herd_indexes |
| Adjusted 205-day weight, ages | 160 to 250 days | Same MSU link |
| Age-of-dam adjustment (BIF, Beef Improvement Federation) | Dam age 2: +60 lb bull, +54 heifer; 3: +40/+36; 4: +20/+18; 5 to 10: 0; 11+: +20/+18 | https://www.beefresearch.ca/topics/animal-health-performance-record-keeping-level-3/ |
| Withdrawal end | Treatment date plus product withdrawal days | https://www.fda.gov/animal-veterinary/animal-health-literacy/adequate-drug-treatment-records-help-ensure-food-safety |
| Calfhood brucellosis | Heifers 4 to 12 months; states differ | https://www.aphis.usda.gov/brucellosis (checked) |
| Official eartag, interstate | Sexually intact cattle 18 months and older; all dairy; any age for show or rodeo | https://www.aphis.usda.gov/sites/default/files/traceability-final-rule.pdf |

The full report's section 2 has the rest: calving ease scale (definitions differ by association), hay intake rates, CVI timing, and the holding period (IRS text not read, unverified).

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Does the herd sell or move interstate? Default: store an official eartag for every animal; flag intact animals over 18 months without one.
2. Which pregnancy-check method and day does the vet use? Default: ultrasound from about 30 days, palpation from about 40 to 45 days; remove the 150-day "visual" option.
3. Show weights as adjusted for sale or registry? Default: show both, labeled; adjusted only for ages 160 to 250 days.
4. The packer already blocks a delivery under withdrawal, with an override. Keep an override for packer deliveries? Default: no override at the packer; slaughter inside withdrawal is illegal (FDA, per report).
5. Which buyers need a CVI, and in which state? Default: record destination state per sale; remind when it differs from home.
6. Print a chute sheet and sale packet? Default: yes, one page each, from the last synced copy.
7. Barn-tablet reads with no login for calving night and chute day? Default: yes for reads. Calving, weights and treatments on the barn tablet need the kiosk PIN until the owner whitelists them (spec 4.4). The full app keeps its login.
8. Keep twins and flush records now? Default: later, after the barn board and printed sheets.
9. Who writes treatments and sees withdrawal details? Default: anyone at the farm writes; customers see only their own animals' withdrawals.
10. Track the holding period for tax? Default: keep birth and sale dates; the accountant decides until IRS Pub 225 is read.

## 4. The artificial insemination business

Full report: [ai-business.md](design-requirements-2026-12-10/ai-business.md)

**Verdict on views:** Two views of one data model. Role decides what is visible inside each. The report warned that a simple-and-full setting would leave the old hand on the dense admin screens; the owner chose the setting (question 1), and his link opens on Simple, which answers the worry.

### The work in brief

Work runs one protocol group at a time, from drop-off to pickup. Groups come through most of the year (the owner: "pretty much year round"), and the tank runs all year.

| Job or event | When | Where | Written down, and why |
|---|---|---|---|
| Booking and head count | Any time of year, as owners call | Office, or his link | Owners, head count, the protocol each will follow, straw choice, notes. Drives orders and billing. He can enter it himself: his link sets up the group and adds each owner (the owner's request). |
| Semen order and tank check | Semen is ordered for a named owner, group by group; the owner checks the tank's nitrogen quarterly | Tank | Straws by sire, and whose they are. A short tank means a wrong sire at the chute. |
| Intake | At drop-off | Barn | Papers, tags, whose cow, home state. Decides ownership and pay. A customer's cow has no carrier fields. |
| Liability form | Before drop-off | Gate or trailer | Signed record. Drop-off blocked without it. |
| CIDR in (day 0; a progesterone insert), CIDR out and Lutalyse (day 7; a hormone shot that brings a cow into heat) | Protocol days | Chute | One protocol step per cow. |
| Heat checks | From day 9, morning (owner decision, 2026-12-09) | Pasture or pen | One heat record per sighting. |
| Breeding on heat | Days 9 to 11, in batches about 12 hours after heat is seen | Chute | He taps Bred, and that is all the screen asks. The bull goes on his own sheet for that owner and is entered later from its photo. The straw leaves the tank count when the bull is entered, so the tank screen can lag until the sheet is loaded. |
| Pregnancy check | By blood test, ultrasound (about 30 days after conception) or palpation; the vet's day wins, and the lab's for a blood test | Chute | Open, bred or recheck; method. Decides pickup or rebreed. |
| Calving | About day 283 | Calving pen | Calf tag, sire, AI date. Registry needs both. |
| Pickup and invoice | Last week of drop-off | Trailer | Pickup per cow. Invoice when the last cow goes. |
| His sheet | Through the group, one per owner | Barn, then the office | The group's details on top; a row per cow for what was done, and the bull. The filled sheet is photographed and loaded; the figures are copied into QuickBooks by hand. |

### What the twenty-something needs

- **First screen:** the catch list with three counts (steps due, cows to breed, pickups due), the batch time under the breed count, low straws below.
- **Data in:** one tap on a tag tile for a heat; a searchable sire picker; select several cows for one heat time or breed batch.
- **Automatic:** batch times from heat times; protocol steps on the calendar; a warning on a low sire or a straw drawn twice.
- **Undo:** 10 seconds on every one-tap write.
- **Distrust triggers:** a wrong batch time; a tank count that does not match the canisters; a stale number after sync; a calf "sire unknown" with no reason; any message to a customer sent by the app (ruled out 2026-12-07).

### What the old hand needs

- **Today:** his own sheets, one per owner, with the group's details on top and what was done to each cow (the owner, 2026-12-10). Beside them a notebook and pencil, a tag list with heat and breeding dates, a tank book. He reads heats by eye.
- **Where a screen beats the notebook:** straws left by sire across canisters; "did she take?" answered by tag in one line; an alert when the tank runs low (through ntfy; a text only if it is really important); a day count per cow for pickup.
- **What he accepts:** big tag tiles, two taps to mark a heat; a link that opens with no login; his own paper sheet, one per owner; the wall kiosk.
- **What makes him quit:** a login or update mid-breeding; small type or buried menus; a "nothing on today's list" line while loading (audit E3, marked fixed); typing a whole cow record to log a heat; a tap with no way back; a protocol that overrides him with no way to change it.
- **Constraints:** gloved hands (44 px targets); reading glasses (18 px body text); bright sun; patchy signal at the back pen; one shared barn tablet with no individual logins.
- **His words:** "Seen standing," "Bred," "Straws left," "Pick up," "Did she take?" Not "service."
- **Non-screen options:** his own breeding sheet, one per owner, photographed and loaded when it is filled; the wall kiosk; the link, sent from the owner's own phone; a phone call to the office, typed in the same day.

### Design

**Shared underneath:** breeding group, protocol step, heat, breeding, calving and calf, semen inventory, invoice lines. Calves from customer breedings appear on a calves-here view; customers edit their calves in the portal. Both views read these; only layout, type size and tap count differ.

**Her view (admin app, phone)**
- First screen: the catch list (wireframe below).
- Log a heat: Today, tag tile, "Seen standing". **2 taps**, Undo for 10 seconds.
- Breed on heat: Breed, tag, "Bred", sire from search, confirm. **5 taps**, one search.
- Load his sheet: group, owner, "Add sheet photo". **3 taps**. She then enters the bull for each cow from the photo.
- Customer's cow and bill: search, customer page, Invoices. **3 taps** plus typing.

**His view (breeder link, phone)**
- First screen: date and group name; one tile per cow to breed (owner surname, then the tag large, batch time under) with "Seen standing" and "Bred"; "Tank" and "New group" at the bottom. No menu.
- Seen standing: tag tile, "Seen standing". **2 taps**, Undo under his thumb.
- Breed: tag tile, "Bred". **2 taps**, Undo under his thumb. The bull is not asked (the owner: "hand just says that he bred the cow"). A "Which bull?" button stays on the cow's panel for the times he wants to say.
- Set up a group (the owner's request, build step 1a): "New group", a name and the first day. Then "Add an owner": pick the owner or type a new name, the head count on a number pad, what the farm does for them from four choices (everything here, they do CIDRs, they do CIDRs and Lutalyse, breeding at their farm), the day they drop off, a note. One short form each; the usual case fits a phone with no scroll. Built at `/breeder/groups` (2026-12-11): tapping an owner's row changes their entry, and nobody is added twice. Not built: taking an owner off, a pick-up day, renaming or closing a group; those stay on the owner's group screen.
- Straws before the trailer: Tank, sire tile showing "3 straws" in large type. **2 taps**.
- Hidden from him: money and QuickBooks; protocol and gestation settings; the full calendar; customers' phone numbers, addresses and bills. He sees owners by name, since he adds them to a group; on the breed list it stays owner surname and tag.
- On paper: his own sheet, one per owner. The app takes a photo of the filled one, and can print a blank one in his layout. On the wall: the kiosk shows heat watch and batch times. Nothing prints today.

Her first screen (phone, 390 px):
```
+----------------------------------+
| Farm app          Search   Today |
+----------------------------------+
| Group: December        Day 8     |
| [3 due] [5 to breed] [2 pick]    |
| BREED BATCH 9:40 am              |
|  Hale 14         Pruitt 22       |
|  [ Breed ]                       |
| STEPS DUE                        |
|  CIDR out + Lutalyse 2 cows [Do] |
| LOW STRAWS                       |
|  Bull A  2 left        [Find]    |
+----------------------------------+
```

His first screen (phone, 390 px; owner surname before each tag, decision 68):
```
+------------------------------------------------+
| December group            Fri Dec 11           |
+------------------------------------------------+
| BREED NOW                                      |
| [ Hale 14 ]     [ Pruitt 22 ]   [ Hale 31 ]    |
|   9:40 am         9:40 am         9:40 am      |
|   [Bred]          [Bred]          [Bred]       |
| WATCH FOR HEAT                                 |
| [ Pruitt 7 ]    [ Hale 19 ]                    |
|   [Seen standing]                              |
| [ Tank ]                    [ New group ]      |
+------------------------------------------------+
```

### Requirements

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| AI-R1 | Catch list shows steps due, cows to breed with batch time, pickups due. | both | Must | Built 2026-12-12 (build step 9, spec decision 102): Business says the whole catch list from `catchList`, the steps due (late ones marked) and pick-ups due beside the cows to breed; his link keeps the cows to breed only, as his view asks |
| AI-R2 | Heat or breeding saved in two taps or fewer, with Undo for 10 seconds. | both | Must | Have (checked 2026-12-12, build step 9): a heat and a breeding save in two taps on the group screen and his link, each with a 10-second Undo; tests cover both |
| AI-R3 | A breeding draws one straw and refuses a draw over the count. A breeding can be saved with no bull, and draws the straw when the bull is entered. | both | Must | Built 2026-12-12 (build step 5, spec decision 96): the bull is entered from the sheet on the owner's card and the tank follows the record (draws the straw named, puts back the one replaced). Before: `semen-inventory.ts` `drawStraw`; the straw is already optional on his link |
| AI-R4 | Tank screen: straws left per sire by canister, two lines per row at 390 px. | B | Must | Built 2026-12-12 (build step 9, spec decision 102; audit B11): two lines a sire with the count at the right, a sheet with Draw one, Add one and Delete, "Find a bull" from eight canes, on the admin tank and his tank sheet |
| AI-R5 | Liquid nitrogen reading per tank with a date; reminder when too old (the owner checks quarterly; a sensor may write the reading later). | both | Must | Missing: no nitrogen field in `cattle` or `docs` |
| AI-R6 | A low reading raises a red alert naming the tank and its straws. | both | Must | Missing (see AI-R5) |
| AI-R7 | Falling level or frost shows a "move the straws" task with canisters listed. | both | Must | Missing |
| AI-R8 | GnRH (Cystorelin, a hormone shot in the breeding protocol) is a protocol step, so catch list and billing agree. | both | Must | Have (built 2026-12-11, spec decision 94): `gnrh` in `PROTOCOL_STEPS` on day 0; the bill reads its tick (`gnrhTick`) |
| AI-R10 | Pregnancy check due on the day for its method (blood test, ultrasound or palpation), the vet's day wins; records result and method. | both | Must | Built 2026-12-12 (build step 9, spec decision 102): the farm sets the vet's method and the day each method reads from; the breeding log, calendar, kiosk calendar, due list and reminders use them |
| AI-R15 | Customer sees own breedings, straw, bull, date and preg check without calling. | A | Must | Have: customer Breeding tab (spec 5.2) |
| AI-R18 | Breeder link works with no login; shows group and heat watch; sets up a group and adds its owners with head count, protocol and notes (the owner's request). | B | Must | Have: link exists (`apps/web/app/(breeder)/breeder/link/page.tsx`); group setup built (`apps/web/app/(breeder)/breeder/groups/`, 2026-12-11); his three pages link to each other (audit G4, 2026-12-12) |
| AI-R20 | Invoice line for every billable item, quantity typed. | both | Must | Have (built 2026-12-11, spec decision 94): `group-billing.ts` reads the steps, the A.I.s, the health log and blood pregnancy tests. No log for an eartag, feed or hauling |
| AI-R22 | Withdrawal days from the product fridge; cow flagged until it ends. | both | Must | Have: `health-screen.tsx` 393; US Lutalyse unverified |
| AI-R23 | Interstate move of qualifying cattle needs an official eartag. | both | Must | Missing: no official-ID field in cattle module or screens |
| AI-R24 | Signed liability form before drop-off. | both | Must | Have: spec 5.7, `LiabilityForm`; agreement text is fragments (audit H4) |
| AI-R25 | Every disabled button says why. | both | Must | Partly: audit B24, C13 |
| AI-R30 | Undo for every one-tap write, at least 10 seconds. | both | Must | Have (2026-12-12; spec decision 99): a heat, a breeding with its straw, a bull plan, a pick-up, a count, a tank reading, a tick. Not built: Undo on a tank scale's "Filled" |
| AI-R14 | Protocol timing changeable per group, default kept. | both | Could (not asked for: the farm breeds in batches on the 12-hour rule) | Partly: fixed constants, `breeding-group.ts` 371 to 395 |
| AI-R17 | His breeding sheet, one per owner: a photo of the filled sheet loads into the group; a blank one prints in his layout. | B | Must (the one sheet the owner asked for) | Built 2026-12-12 (build step 5, spec decision 96): the photo loads on the owner's card in the group (and under "Our cows"), the bulls are entered beside it, and a blank sheet prints per owner from `/admin/cattle/group/sheet`. The layout is a reading of his words until a photo of his own sheet is seen |

Not shown: 11 further rows in the full report (AI-R9, R11, R12, R13, R16, R19, R21, R26, R27, R28, R29): ten are Have and AI-R28 is Partly. The report has 24 Must rows; this table shows 17 of them.

### Biggest gaps

1. **No liquid nitrogen record, tank reminder or "move the straws" alert.** Hurts both, and the owners' straws. Evidence: no nitrogen field in `cattle` or `docs`; `semen-inventory.ts` tracks straws only. Smallest change: a tank reading (tank, date, inches) and a Today card when it is too old (the owner checks quarterly) or low.
2. **GnRH is billed but is not a protocol step.** Hurts both; billing and catch list disagree. Evidence: `group-billing.ts` 191 to 198; `breeding-group.ts` 350 to 351. Smallest change: add `gnrh` to `PROTOCOL_STEPS`.
3. **Tank screen is six lines per sire with no search.** Hurts B, and A when several groups overlap. Evidence: audit B11. Smallest change: sire and "N straws" on line one, canister and cane on line two, search on top.
4. **US Lutalyse withdrawal is unverified.** Hurts both (residue; a cow sold for beef). Evidence: only UK and Australian labels found. Smallest change: confirm on DailyMed; show "check the label" until then.
5. **His sheets have no way into the app.** Hurts both: he keeps one sheet per owner, and she copies it by hand. Evidence: no photo on a group and no print route found (not fully checked); spec section 6 lists CSV only. Smallest change: "Add sheet photo" on the group's owner row. A blank sheet to print comes second. Built 2026-12-12 (build step 5): both.
6. **His link cannot start a group.** Hurts B, and the owner who has to do it for him. Evidence: the breeder's actions cover heats, bred marks, bull plans, feeding ticks and office notes (`(breeder)/breeder/_actions.ts`); groups are made in the admin app and through the board routes. Smallest change: two forms on his link, "New group" and "Add an owner", on the functions the board already uses (`lib/board-groups.ts`).

### Rules the app must know

| Rule | Value | Source (URL) or unverified |
|---|---|---|
| Gestation, default | 283 days (`breeding-record.ts` 40); 240 to 320 range is a farm choice | UF/IFAS AN113, https://ask.ifas.ufl.edu/publication/AN113; range unverified |
| Ultrasound pregnancy check | About 30 days after conception, not after breeding | Missouri G02042, https://extension.missouri.edu/publications/g2042 (checked) |
| Lutalyse meat withdrawal | UK 2 days; US not confirmed, show "check the label" | UK VMD, https://www.vmd.defra.gov.uk/productinformationdatabase/files/QRD_Documents/QRD-Auth_2887019.PDF (checked); US unverified |
| Official eartag, interstate | Intact cattle 18 months and older; all dairy; show or rodeo cattle any age. In force since 5 Nov 2024. | 9 CFR 86.4, https://www.law.cornell.edu/cfr/text/9/86.4; APHIS rule, https://www.govinfo.gov/content/pkg/FR-2024-05-09/html/2024-09717.htm (checked) |
| Liquid nitrogen minimum and checks | Minimum varies by maker: about 6 in (K-State), 10 in (Idaho), above 10 cm or about 4 in (Semex). Checks weekly to every few days. The owner checks quarterly (2026-12-10); the tank's holding time from its maker should be on record, so that gap is known to be safe. | K-State, https://www.k-state.edu/news/beef-tips/articles/2022/04/proper-semen-handling-maximizes-fertility.html; Semex, https://www.semex.com/downloads/sitefiles/en/KC-SemenTankManagement1219.pdf |
| Breed after standing heat | About 12 hours, in batches (the owner); code window 6 to 18 hours (`breeding-group.ts` 394 to 395) | Unverified for beef; https://extension.missouri.edu/publications/g2021 |
| Heat checks and breed days | Heat checks from day 9 morning; breed days 9 to 11 | Owner decision, 2026-12-09; `breeding-group.ts` 387, 390 |
| Carrier codes (TH, PHA, DS) | All three count. A carrier is not allowed in the farm's own herd: refuse, do not warn. Customers' cattle have no carrier fields. | The owner, 2026-12-10; decision 74 |
| The bull at breeding | Not required on his link. It is written on his sheet and entered later. | The owner, 2026-12-10 |
| Season | None. Groups come through most of the year, and semen is ordered for a named owner. | The owner, 2026-12-10 |

Full report section 2 has the rest: yardage and charge defaults, Cystorelin and CIDR withdrawal, and carrier codes (TH, PHA, DS).

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Which protocol does the farm run? Default: CIDR day 0 with GnRH at CIDR in (as billed), CIDR out and Lutalyse day 7, breed on heat days 9 to 11, timed AI as fallback.
2. Breed on the 12-hour rule, or as soon as seen? Default: keep the batch time; add "as soon as seen" per group.
3. Liquid nitrogen minimum and check interval? Default: check every 3 days in heat season, weekly otherwise; alert when the level is below the higher of 6 inches and the maker's minimum.
4. US Lutalyse withdrawal? Default: the US label number once confirmed; until then "check the label".
5. Does Dad see the office page? Default: yes for heat watch, no for money.
6. Which carrier codes (TH, PHA, DS) go on intake, and does the app block them in the herd? Answered in part by decision 74; see section 12, Q31.
7. Do customers' cows move across state lines? Default: ask at intake; warn on an interstate move.
8. Do owners want the straw storage charge? Default: keep the rate and show it on the owner's page before they buy.
9. Should the farm's number text the breeder? Default: no automatic texts; draft notes only.

## 5. Showing beef cattle

Full report: [showing.md](design-requirements-2026-12-10/showing.md)

**Verdict on views:** One data model, two views: her full app, and a link or the barn wall screen for a helper. The report proposed no simple and full mode in the first build, with the device and the link deciding. The owner chose a saved Simple/Full setting (question 1): a paired kiosk shows the barn day, a link opens on Simple, and the calf owner's portal opens `/account/shows`.

### The work in brief

A show calf is on feed for about 270 days. The farm's breed and show circuit set the exact dates; show dates, deadlines, fees and class lists are expert judgment, unverified.

| Job or event | When | Where | What gets written down and why |
|---|---|---|---|
| Arrival | Day 0 | Pen | Arrival date; vaccines with lot and date; dewormer; treatments and withdrawal end. Legal record. The owner does not expect to quarantine new show cattle (2026-12-10), so no isolation step is scheduled; one can still be recorded as a move to a pen. |
| Identification and registration | Early, and before any interstate move | Chute | Tag numbers; registration number and association; DNA sample ID and date. |
| Halter breaking | Arrival, or about 2 weeks after weaning | Pen, barn | Date halter first on; first led; first set up. |
| Daily care and washing | Two or three times a day | Pen, washrack | Feed, rinse, weight if taken, unusual behavior. |
| Weights | When one can be taken; the farm has no scale (the owner) | Wherever a scale is | Weight, date, time of day, fasted or not. ADG (average daily gain) and weight class come from here, once two weights exist. |
| Show entry | 1 to 3 months before, by show | Office or phone | Show, classes, fee, deadline, confirmation. A missed deadline is a lost show. Shows are found and typed in mostly by hand; the farm or the calf's owner may make the entry. |
| Health papers for travel | 1 to 30 days before, by state | Vet, office | CVI (vet health certificate) number, issue date, vet, vaccines, tests, origin and destination state. |
| Show box and packing | One week before | Barn, truck | Supply count against the show-and-fitting list. |
| Show day | Show day | Ring | Class, placing, entrants, premium, judge's remarks, check-in weight. |
| Sale or exit | After the show, or program end | Barn, office | Buyer, price, date, final weight if one was taken, withdrawal status. The calf's owner sees the price. |

### What the twenty-something needs

- **First screen:** the show string. Each calf row shows swatch, name or tag, day number, steps left today, last weight (with ADG once there are two), next deadline and bill so far. A one-line strip of the next three deadlines sits above it. No summary block.
- **Entry:** tap first on the phone, keyboard first on the laptop. Enter saves and opens the next calf. A typed weight feeds the chart, bill and show entry without retyping.
- **Done by the app:** barn-day steps by date, season and weekend; bill running by days; withdrawal end on the calendar. Not built: deadline reminders at 14, 7 and 1 days. A weigh-in step and ADG alerts were proposed and are dropped: the farm has no scale.
- **What would make her distrust it:** a bill that does not match the program's days; a chart weight missing from the calf page; free-text results summed for a premium total; an export missing fields the owner sees; "Their owner" showing on a customer's calf.

### What the old hand needs

On this farm the old hand does not run the show barn; his work is the breeding business, the feed inventory and housesitting. This is the report's picture of a barn helper, and it shapes the barn wall screen that anyone uses.

- **Today:** a wall calendar, a notebook per calf, a whiteboard by the barn door, and phone calls. He knows the calf by her look.
- **Where a screen beats the notebook:** a tick board that does not get wiped; a weight, when one is taken, that is one number and one tap; a reminder 14 days before a deadline, through ntfy.
- **What makes him quit:** any login or PIN in the barn; small type or a summary he must scroll past; being asked the same fact twice; a form that will not save without a registration number he lacks; a bill that says "unpriced" when he knows the rate.
- **Constraints:** gloved, wet hands (44 px minimum, 56 px for the main tick); reading glasses (18 px body text on phone); bright barn door; patchy signal, so writes must survive a dead spot.
- **Non-screen options:** a no-login wall screen; a phone call that someone else types in. A printed barn-day sheet was proposed and waits until someone asks for it.
- **His words:** "calf," "rinse," "walk," "tie," "set up," "trailer," "went home," "bill," "show." Not "enrollment," "endedOn" or "RunningBill."

### Design

- **Shared underneath:** Animal; ProgramEnrollment (halter color, dates, packages, feed plan, daily rates, walks); TrainingLog (barn-day ticks, notes with `visibleToOwner`, milestones); WeightRecord; HealthRecord; ShowEntry (extended per SHOW-R1 and SHOW-R11); attachments. The barn tick and the phone tick write the same TrainingLog, so the bill, owner page and barn board agree.
- **Her view:** first screen is the show string. Flows:
  - A1 tick a barn-day step: 3 taps (4 for a whole part of day). The show string is a card inside one room, not a tab; the owner picks the room (decision 61 names none).
  - A2 enter a weight and see ADG: 4 taps.
  - A3 enter a show result: 3 taps and typing (today one free-text field, SHOW-R11).
- **The barn view** (whoever is in the show barn; not one of the old hand's jobs here)**:** first screen is the Today list, with what is due today and nothing above it. Flows:
  - B1 tick a step from the barn wall: 1 tap, no login.
  - B2 enter a weight when one is taken: 3 taps and a typed number, no optional fields, with no login and no PIN on the barn tablet.
  - B3 read what is due this week: 0 taps.
  - Hidden there: ADG, charts, bill breakdown, rates, export, entry form, class fields, photos. One tap under Show, never on the first screen.
  - On the wall: the barn-day grid on the kiosk (built). A printed show-day sheet (SHOW-R17) and a weekly list of due items wait until someone asks.

Her first screen, phone (390 px):

```
+------------------------------------------+
| Show string                   [search]   |
| Next: Entry Jan 12 (3 calves) · Papers 2 |
+------------------------------------------+
| (swatch) Calf 6001A     Day 84  ADG 2.6  |
|   3 steps left · Entry Jan 12 · $412     |
+------------------------------------------+
| (swatch) Hale 52        Day 31  ADG 2.1  |
|   Papers missing · Entry Jan 12 · $188   |
+------------------------------------------+
| [Today] [Animals] [Farm] [Business]      |
+------------------------------------------+
```

The barn view, phone (390 px):

```
+------------------------------------------+
| Today                                    |
+------------------------------------------+
|  Calf 6001A                              |
|  Halter. Rinse. Tie.                     |
|                         [ Done ]         |
+------------------------------------------+
|  Calf 6003B                              |
|  Halter check                            |
|  [ Done ]                                |
+------------------------------------------+
|  Next: entry due Jan 12                  |
+------------------------------------------+
```

### Requirements

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| SHOW-R1 | Show entry records deadline, fee, class and who enters it; the farm or the calf's owner may enter one (the owner). | Both | Must | Built 2026-12-12 (build step 11, spec decision 104): when entries close, the fee, her class and who enters her (asked only for a customer's calf). |
| SHOW-R2 | Deadlines, papers and withdrawal ends on Today, reminded 14, 7 and 1 days out through ntfy. | Both | Must | Missing for shows. Withdrawal rows exist (`cattle/src/domain/calendar.ts` 255–277). |
| SHOW-R3 | The calf's owner enters or requests a show in the portal, with fee and papers attached. | Both | Should | Missing. Portal store is read-only. |
| SHOW-R4 | Weight history on the calf page, with ADG and a chart once two weights exist. | Both | Should (no scale, so weights are occasional) | Built 2026-12-12 (build step 10, spec decision 103): the calf page carries her weights, gain a day once two exist, a bar a weighing, and Add a weight opened on her |
| SHOW-R5 | Dropped: a weigh-in barn-day step with a due reminder. The farm has no scale; a weight is entered on the calf page when there is one. | Both | Dropped | Dropped, and nothing built (checked 2026-12-12): no weigh-in step on the barn day |
| SHOW-R6 | Treatments record withdrawal days and end date; calf flagged for sale until it passes. | Both | Must | Partly. `withdrawalDays` exists (`health-record.ts` 77). |
| SHOW-R7 | Health paper per calf (certificate number, issue date, vet), attachable to a show entry. | Both | Must | Missing for show travel. |
| SHOW-R8 | Registration, association and DNA sample date on the calf page; exportable. | Both | Must | Partly. No DNA date field. |
| SHOW-R11 | Structured results: class, placing, entrants, premium, judge's remarks. | Both | Must | Built 2026-12-12 (build step 11, spec decision 104): placing out of the class size, the premium and the judge's words beside the free-text result; her owner sees them. |
| SHOW-R12 | Sale records buyer, price, final weight if one was taken, and withdrawal status; closes the bill; the calf's owner sees the price. | Both | Must | Have for a customer's calf (built 2026-12-11, spec decision 94; `leaving-form.tsx`, `program_enrollments.sale`). One of ours is sold on the cattle Sales screen. |
| SHOW-R14 | Daily feed and service rates; bill counts days inclusive, stops on go-home day. | Both | Must | Have (`billing.ts` 20–60). |
| SHOW-R15 | Owner sees marked notes, milestones, shows, results, photos and bill. | Both | Must | Have (`glxy-portal-store.ts` 36–110). |
| SHOW-R16 | Barn-day board works with no login and no PIN on a paired kiosk. | Both | Must | Have (2026-12-12; spec decision 99). No PIN anywhere on a paired screen; a step ticked says so with Undo. |
| SHOW-R17 | Barn day and show-day list printable. | B | Could (waits until asked for) | Missing or not checked. |
| SHOW-R19 | Every program write offers Undo for at least 10 seconds. | Both | Must | Have for the one-tap writes (2026-12-12; spec decision 99): a step, a note, a show added or changed, "went home" and "back on the program". The program details form saves with its own button and has no Undo. |
| SHOW-R20 | Owner's bill matches the farm's bill to the cent. | Both | Must | Have by construction (same `runningBill`); not run as a test. |
| SHOW-R21 | Clear empty state when no calves are on the program. | Both | Must | Partly. Audit C11. |
| SHOW-R22 | Calf page shows name or tag, never only a database id. | Both | Must | Have (`glxy.ts` 47–67). |
| SHOW-R23 | Interstate entry records CVI number and date, any TB or brucellosis test, any permit; warns when missing or outside the state window. | Both | Must (if the calf travels) | Missing. No CVI, test or permit fields (`health-record.ts`, `entities.ts` 250–272). |

Four further rows are in the full report (SHOW-R9, R10, R13, R18).

### Biggest gaps

| Rank | Gap | Hurts | Evidence | Smallest change |
|---|---|---|---|---|
| 1 | Show entries have no deadline, fee, class or entrant fields. | Both | `entities.ts` 250–275 | Add `entryDeadline`, `entryFee`, `classNumber`, `enteredBy`; show the deadline on Today. |
| 2 | No show reminders; calendar has withdrawal rows only. | Both | SHOW-R2; `calendar.ts` 255–277 | One calendar row per deadline and papers-due date. |
| 3 | Customers cannot enter a show. | A and owner | Spec §5.7 line 352; portal store read-only | "Request a show" form in `/account/shows` writing `ShowEntry` with `requestUsToShow: true`. |
| 4 | Results are one free-text string. | A; owner for premiums | `entities.ts` 268 | Add `placing`, `entrants`, `premium`; keep `result` for the remark. |
| 5 | No weight history and no ADG. | Both | `calf-screen.tsx` 182–186 | Keep every weight entered on the calf page; show ADG under the chart once there are two. No weigh-in step: the farm has no scale. |

The report ranks health papers (gap 6) and interstate papers (gap 11) lower, though the skeptic flagged both as legal exposure.

### Rules the app must know

| Rule | Value | Source (URL) or "unverified" |
|---|---|---|
| Interstate ID | Sexually intact cattle 18 months and older, all dairy, and any age going to shows or exhibitions. Tags applied before 5 Nov 2024 stay official. | https://www.govinfo.gov/content/pkg/FR-2024-05-09/html/2024-09717.htm (checked) |
| Interstate health certificate (CVI) | Required by origin or destination for most moves; 30-day window common; rules differ by state. | https://www.tahc.texas.gov/news/brochures/TAHCBrochure_FAQ_ExhibitionEvents.pdf (checked, search excerpts only) |
| TB (tuberculosis) test windows | Michigan 60 days; Missouri 30 days | unverified (search excerpts only) |
| Treatment record | Date, drug, dose, withdrawal end date | https://www.fda.gov/animal-veterinary/animal-health-literacy/adequate-records-help-prevent-illegal-drug-residues-and-ensure-food-safety |
| Withdrawal | Label time for label use; vet-set, often longer, for extra-label use; never to slaughter inside it. | unverified (FARAD excerpt) |
| Customer show cattle: ringing and departure | Bulls ringed by 8 months, gone by 10; heifers and steers gone by 12 | The owner, 2026-12-10: "the rules i have for customer show cattle". Spec §5.7 (client enrollments only; a farm rule, not a show rule) |
| Customer calf at drop-off | Under 6 months, weaned, tagged | Spec §5.7; enforcement not checked |
| Quarantine on arrival | Not expected: "we likekly wont quarantine new show cattle" | The owner, 2026-12-10 |
| Weigh-ins | None scheduled; the farm has no scale. A weight is optional | The owner, 2026-12-10 |
| Bill | Day she came counts; stops on the go-home day | `billing.ts` 20–60 |
| Feeding and gain | About 270 days; 2.0 to 3.0 lb/day (one source), 2.0 to 3.5 (another) | unverified (not opened) |

The rest, including halter timing and registration transfer, is in the full report, section 2.

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Who enters customer calves' show entries: the farm, or the owner in the portal? Default: owner requests; farm enters and pays the fee, which goes on the bill.
2. Weigh-in schedule and scale? Default: weekly on Friday, barn scale, pounds to one decimal.
3. Which vaccines and tests are required before travel? Default: the vet's list, stored once per farm and applied to each calf's health paper.
4. Does the owner see the sale price? Default: yes; farm records the sale; owner sees price and final weight.
5. Results by show, class or calf? Default: one entry per show per calf, so premiums total per year.
6. Which shows and associations? Default: list the circuit once in settings; enter deadlines and fees by hand from each rule book.
7. Do barn-day ticks feed the bill? Default: no; ticks stay internal and the bill counts days only.
8. The link or a per-person setting decides the view? Default: the link, with no per-person setting in the first build.
9. Which states do show cattle travel to? Default: record the destination state on each show entry, so the CVI window and test rule show per show.

## 6. Chickens: layers and meat birds

Full report: [poultry.md](design-requirements-2026-12-10/poultry.md)

**Verdict on views:** Two views on one data model, not two apps. Owners and members get the full admin, and a paired barn tablet gets the kiosk Today tile. The report proposed no per-person Simple setting in the first build; the owner chose a saved Simple/Full setting (Section 1; Q1). The old hand has no poultry view at all: he does not handle poultry.

### The work in brief

At this scale the laying flock is one daily job (eggs and water) plus a few seasonal ones: chicks in spring, molt (feather loss and regrowth) in fall, heat and freezes at the extremes. Meat birds are a batch in this phase (the owner). There is no processing plan yet, so a processor is assumed.

| Job or event | When | Where | What gets written down, and why |
|---|---|---|---|
| Chick or pullet arrival | Late winter to spring | Truck, then barn brooder (a heated box for chicks) | Count received, dead on arrival, breed, source, date. Hatchery claims are time-limited. |
| Daily brooder check | Weeks 0 to 6 | Barn brooder | Live count, chick-level temperature, water, feed. Early losses are usually heat or feed. |
| Move to coop | About weeks 6 to 8 | Barn to coop | Date, count, from which brooder, coop zone. |
| First egg (point of lay) | About 18 to 22 weeks | Coop | First-egg date per flock. Buyers ask for age at first egg. |
| Daily egg collection | Morning; evening in heat | Nest boxes, then kitchen | Count per coop, plus dirty, cracked and floor eggs. Cracked eggs stay out of kitchen stock; dirty eggs count (the owner). |
| Daily feed, water, predator door | Daily; door open at first light, closed at dusk | Coop, yard | Water check, feed top-up. A frozen waterer is a lost egg day. |
| Headcount change | As it happens | Coop | Reason, date, count. The reason decides loss, sale, or neither. |
| Egg gift or sale | Any time; most eggs are given away (the owner) | Kitchen, truck, maybe a farmers market | Date, count, who got them, price if sold, washed or ungraded. |
| Feed purchase | When run-out nears | Feed store | Feed type; keep the bag label, which may carry a medicated line. |
| Sick bird or medicine | As it happens | Coop | Signs, date, product, dose, withdrawal end, vet contact. |

Meat birds (this phase): the process (order, brooding, grow-out, processing, weights) is in `docs/design-requirements-2026-12-10/poultry.md`, section 1.10. No processing plan yet; assume a processor (the owner).

### What the twenty-something needs

- **First screen:** the egg round as one open item with the flock name, feed run-out and open chores. No overview block above the work.
- **Count entry:** +1 and +6 buttons, one save, Undo on the toast. About 3 taps. Each count shows who logged it, so two people on a peak day do not double count.
- **Lay rate** (eggs per bird per day): by flock and month, from the point-of-lay date (POULTRY-R6, R7).
- **Automatic:** the egg round, feed switch reminders, "owed from yesterday" carry-over, freeze warnings, eggs sent to KitchenHub.
- **Medicine:** a withdrawal end on each entry; an egg sale inside it is stopped unless the owner overrides with a reason (X-R11).
- **Would distrust:** a lay rate on the wrong day (audit A6, fixed for evening counts), a feed run-out that does not move after losses, a hen in the wrong flock after a move, a sale whose count and price do not add up.

### What the old hand needs

On this farm the old hand does not handle poultry (the owner, 2026-12-10), so nothing below is his. It is kept as the report's picture of a helper who collects eggs, and it shapes the kiosk egg tile that anyone uses.

- **Today:** a bucket to the coop, the count from the nest boxes, written on the feed receipt. Feed is judged by the sack. Sales are cash in a coffee can.
- **Where a screen beats the notebook:** a one-tap count that saves (notebooks lose pages); feed left as a number on the kitchen wall; a feed-switch reminder.
- **What he accepts:** a big count on a kitchen or barn tablet, a call from a helper, monthly totals for the tax preparer. A printed sheet on the coop door was proposed and is not wanted.
- **What makes him quit:** a login or password; small type, five tabs, an eleven-field form for one count; a "loading" screen with wet hands; a screen that loses yesterday's entry.
- **Constraints:** gloves and wet hands (large targets), reading glasses (body text 18 px on the phone, 20 px on the barn tablet), coop in full sun by 9 a.m., patchy signal (local first), one household login on shared devices.
- **His words:** "Eggs today", "Hens", "Feed bag", "Sold to". His reasons are died, taken, culled, sold. The skeptic adds "moved" (POULTRY-R5).

### Design

**Shared underneath:** flock, adjustment log (headcount), egg log and disposition, feed plan and feed type, health event with withdrawal (new), meat batch (new, this phase). Neither person gets a second data model.

**Her view:** first screen is a slim band (date, weather), the egg round card with count buttons, the feed line, then open chores. Frequent flows:

- Count one coop's eggs: 3 to 9 taps.
- Log a loss: 6 taps.
- Record a sale: 7 taps.

**The simple view** (the kiosk egg tile; not the old hand's on this farm)**:** first screen is the date in large type, the coop tile with the egg count and four big buttons (1, 6, 12, Other), the feed line in plain words, and "Done for today". Frequent flows:

- Count the eggs: 3 taps, no keyboard.
- Log a loss: 4 taps, no PIN (Gone, one of the plain words, the count, Save).
- Record a sale: 5 taps, no PIN, or a phone call to the other person.

Hidden there: lay rate, cost per bird, meat yields, export, reader technical state, reasons beyond the plain words, and all settings. On the wall: a barn wall screen with the egg round and feed line. Monthly totals for the tax file come from the full app. No coop sheet.

Her first screen, phone width:

```
+------------------------------------+
| Sat 6/13 · 84°F · 2 flocks         |
| EGG ROUND                    open  |
| Coop A · Layers · 14 hens          |
| [-1] [+1] [+6]      Count: 9       |
| [ Save ]      Undo after save      |
| FEED  Layer feed · out in 9 days   |
| [ Reorder ]                        |
| OPEN CHORES                        |
| ( ) Water check · owed from Friday |
+------------------------------------+
```

The simple view, phone width or kitchen tablet:

```
+------------------------------------+
|  SATURDAY JUNE 13                  |
|  HENS - COOP A                     |
|  Eggs today:  9                    |
|  [ 1 ] [ 6 ] [ 12 ] [ Other ]      |
|  [        SAVE EGGS        ]       |
|  [ GONE ] [ SOLD ]                 |
|  Feed: about 12 days left          |
|  Water: checked / not yet          |
|  [ Done for today ]                |
+------------------------------------+
```

### Requirements

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| POULTRY-R1 | Flock records purpose (laying or meat), arrival date, source. | both | Must | Built 2026-12-12 (build step 12, spec decision 105): what the flock is kept for, the day it came and where from. |
| POULTRY-R2 | Egg collection saves a count per coop, with cracked and dirty eggs. Kitchen stock leaves out the cracked ones only (the owner). | both | Must | Built 2026-12-12 (build step 6, spec decision 97): a collection carries cracked and dirty counts; cracked eggs are left out of the basket and the kitchen count, dirty eggs count. The kiosk's egg board still takes a count only. |
| POULTRY-R3 | Daily egg round stays open until counted, then closes. | both | Must | Have. `chores-screen.tsx:113`; spec 5.4. |
| POULTRY-R4 | Headcount changes carry reason, date, count; total re-derives. | both | Must | Have. `flock.ts` `headCountOn`. |
| POULTRY-R5 | Adjustment reasons add "moved to another flock" and "processed". | both | Should | Built 2026-12-12 (build step 12, spec decision 105): moved to another flock, which counts them in, and processed; neither is a loss. |
| POULTRY-R6 | Flock records a point-of-lay date; lay rate runs from it. | A | Should | Missing. |
| POULTRY-R8 | Eggs logged with no flock are saved, flagged, assignable later. | both | Must | Have. Spec 5.4; owner decision 2026-12-07. |
| POULTRY-R9 | Feed switches from starter or grower to layer on a set date, with a reminder. | A, both | Should | Built 2026-12-12 (build step 12, spec decision 105): the day is set on the flock (about 18 weeks from arrival is offered) and is on her due list until marked done. |
| POULTRY-R10 | Brooder log records chick-level temperature daily, with the target for that age. | both | Should | Built 2026-12-12 (build step 12, spec decision 105): a reading a day on the flock page, with the extension guide for weeks one to four beside it, shown and never flagged. |
| POULTRY-R11 | Chick batch records count received, dead on arrival, source, date. | both | Must | Built 2026-12-12 (build step 12, spec decision 105): chicks in the box and dead on arrival on the flock; a new flock's count starts from the live chicks. |
| POULTRY-R12 | Flock health event records a withdrawal end where the product has one. | both | Must | Built 2026-12-11 (spec decision 92): medicine on the flock, with the days the label holds the eggs. |
| POULTRY-R13 | Eggs leaving the kitchen record date, count, who got them, gift or sale, price if sold, graded or washed. Most are gifts (the owner). | both | Must | Built 2026-12-12 (spec decision 97): eggs sold or given may be marked graded and washed; eggs kept are asked neither. |
| POULTRY-R15 | Meat batch records chick order, dates, the processor, counts, live and dressed weight, yield. | A | Must (in this phase, the owner) | Built 2026-12-12 (build step 6a, spec decision 98), with POULTRY-R16 (cost a bird and a pound) and R17 (the plan worked back from the processing day): Meat birds on the Chickens strip keeps a batch from the order to what came back, and shows 77% for 430 lb live and 330 lb dressed. The feed figure is a planning figure and is not checked against the feeding plans. |
| POULTRY-R18 | Feed run-out derives from headcount and feed plan, with a reorder reminder. | both | Must | Have. Spec 5.3; `feed-plan.tsx`. |
| POULTRY-R19 | Each coop shows bird count and reader state, with stored reading and age when live is down. | both | Must | Have. Spec 5.4; decision 77. |
| POULTRY-R20 | Undo offered on every one-tap write (count, loss, sale, chore tick). | both | Must | Have (2026-12-12; spec decision 99): an egg collection, eggs sold or given, a headcount entry (a count, a loss, birds added) and a chore tick. Not built: Undo on attaching a flock photo. |
| POULTRY-R21 | Dropped: a printed daily coop sheet. Not wanted (he does not handle poultry, and his breeding sheet is the only sheet in the plan). | B | Dropped | Not built. |
| POULTRY-R22 | Chicken screens work with no signal; offline counts sync later. | both | Must | Have in principle. Spec 4.2; not tested for chickens. |
| POULTRY-R26 | A flock with zero birds is not counted in feed or the egg round. | both | Must | Have. `totalBirdsOn` in `flock.ts`. |
| POULTRY-R28 | Medicated feed carries its withdrawal and "do not feed to laying hens" into the flock and egg-sale check. | both | Must | Built 2026-12-11 (spec decision 92): the feed says so, and it holds the eggs of a flock whose plan feeds it. |

Nine further rows (POULTRY-R7, R14, R16, R17, R23, R24, R25, R27, R29) are in the full report.

### Biggest gaps

Ranked by harm to the current laying flock. The meat-bird entity (poultry full report, section 8, item 1) is not in this table, but the owner wants it in this phase (build step 6a).

| # | Gap | Hurts | Evidence | Smallest change |
|---|---|---|---|---|
| 1 | No health or withdrawal record for a flock | Both; legal risk | `flock-history.ts:110` | One "medicine given" entry with withdrawal date, stopping egg sales until it ends under the shared rule (X-R11). Most eggs here are gifts, so whether the check also covers gifts and the kitchen is still open |
| 2 | No cracked or dirty egg count | Both; kitchen stock counts cracked eggs | `eggs.ts`; `collect-panel.tsx:260` (text hint only) | Two optional fields; kitchen stock uses the total minus cracked eggs only (the owner: "cracked yes, dirty no") |
| 3 | Moves and processed birds logged as sold or culled | Both; corrupts sales and loss figures | `flock.ts` 21-27 | Add "moved" (neither loss nor sale) and "processed" reasons |
| 4 | No feed stages | A wants the switch; B forgets it | `feed-type.ts` 83-88; spec 5.3 | A switch-on date on a feed plan, with a reminder |
| 5 | No simple coop screen beyond the count | Whoever collects | Spec 7 route map; `kiosk/eggs/page.tsx` count only | The feed line and water check beside the kiosk count. No printed coop sheet: not wanted |

### Rules the app must know

| Rule | Value | Source (URL) or unverified |
|---|---|---|
| Brooder temperature, week 1 | 92 to 95 °F at chick level | https://extension.psu.edu/brooding-of-domestic-fowl (search snippet) |
| Brooder step-down | About 5 °F lower each week; the week-5 figure to be read from the source | https://extension.missouri.edu/publications/g8351 (search snippet) |
| Indoor space, laying hen | 3 to 4 sq ft per hen; about 10 sq ft in the run | https://pubs.ext.vt.edu/2902/2902-1092/2902-1092.html |
| Layer feed switch | About 18 to 20 weeks or first egg, whichever first. The 5 to 10 % and 50 % production triggers are unverified; do not code them. | https://poultry.extension.org/articles/feeds-and-feeding/feeding-chickens/ (search snippet) |
| Medicated chick feed | Stop by about 16 weeks for layers; some labels say not for laying hens | unverified (Missouri Extension; URL not captured); the bag label governs |
| Shell egg storage | 45 °F or cooler, a food-safety default only. Producers with 3,000 or fewer layers are exempt from 9 CFR 590.50. | https://www.fda.gov/food/training-resources/key-temperatures-egg-safety-food-service-operations-and-retail-food-stores |
| Texas egg license | None for ungraded eggs from a personal flock; required for graded eggs; DSHS or local permit for a market seller | https://texasagriculture.gov/Regulatory-Programs/Egg-Quality-Program |
| USDA producer exemption | Up to 20,000 birds a year; label carries "Exempted, P.L. 90-492" | https://www.law.cornell.edu/cfr/text/9/381.10 (eCFR body not fetched) |
| Withdrawal after any medicine | Set by the product label; the app reads the label | unverified (product label) |
| Kitchen stock | Cracked eggs left out; dirty eggs counted | The owner, 2026-12-10 |
| Where the eggs go | Mostly gifts; some may be sold ungraded at a farmers market. The market's permit rule is the seller's to check (see the license row) | The owner, 2026-12-10 |

The rest of the rules are in `docs/design-requirements-2026-12-10/poultry.md`, section 2.

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Is the meat-bird batch in this phase or later? Default: later, as its own record.
2. How many eggs are sold, and to whom? Default: ungraded sales from a personal flock, no egg license; warn on graded sales until confirmed.
3. Are meat birds processed under the USDA exemption or booked to a processor? Default: booked; record the processor and weights.
4. Should the old-hand view be the barn kiosk, a printed sheet, or both? Default: both.
5. Does a flock need a health and withdrawal record? Default: yes, one "medicine given" entry that blocks egg sales until withdrawal ends.
6. Is washing recorded? Default: a washed or ungraded flag per sale; no wash log.
7. Exclude cracked and dirty eggs from kitchen stock? Default: yes, once the fields exist.
8. Who may enter a phone-call count? Default: the owner or a member, marked "entered by phone" (spec 4.3: member is everything operational).
9. Store the Hive coop reader tag numbers as hen names? Default: no; the readers stay in Hive.
10. One withdrawal rule and one calendar across flock, pet and cattle? Default: yes, one shared mechanism owned by the cattle module.

## 7. Household pets

Full report: [pets.md](design-requirements-2026-12-10/pets.md)

**Verdict on views:** Two views on one set of pet records: a short Today list for whoever is caring for them (the sitter's list when the old hand housesits), and the full pet page and reminders for the twenty-something. The report proposed no per-person Simple switch in the first build; the owner chose a saved Simple/Full setting (Section 1; Q1). The sitter link always opens the sitter view. A printed card per animal waits until it is asked for.

### The work in brief

Dogs and cats run on a yearly cycle of shots and tests, a monthly parasite dose and daily feeding. Bites, poisonings and sitter trips arrive unannounced. The county, a boarder, the vet, an insurer and a buyer all ask for the same records.

The farm also keeps reptiles: a gecko now, snakes likely later (the owner, 2026-12-10). No report covered reptile care, so nothing below is sourced for a reptile. Its record holds what the owner types, and the app makes no rule from it.

| Job or event | When | Where | What gets written down, and why |
|---|---|---|---|
| Rabies booster | Vet's date, county or state rule | Clinic or barn | Date, product, lot, certificate, tag number, next-due. County, boarder, sitter and buyer ask. |
| Heartworm test and prevention | Test yearly; prevention monthly | Kitchen (pills), clinic (test) | Test date and result. A missed dose means a retest. |
| Annual exam, weight, dental | Vet's recall | Clinic | Weight trend. The next vet wants it. |
| Microchip registry | Any move or new phone | Office | Current registry entry, so a lost dog can be found. No dog here is licensed (the owner), so no license date is tracked. |
| Flea and tick control | Monthly, or spring to fall | Kitchen or barn | Product, date, next date. |
| Daily feeding and medicine doses | Daily; vet sets the medicine | Feed room, kitchen | Food, amount, time, dose. A missed dose is the vet's first question. |
| Poisoning, bite or injury | Any time | Yard, barn, pasture | Product or amount, time, vaccine status, treatment, bill. Insurance and animal control may ask. |
| Sitter handover | Each trip | Kitchen, then barn | Feeding, meds, numbers, what not to do. The list is the record of what was left. |
| Death or new animal | Rare | Clinic or home | Date, cause, disposal; for a new animal, exam, vaccines, microchip, license. |

### What the twenty-something needs

- **First screen:** "Pets, today," one row per item (due, overdue, sitter ticked). No totals, no chart.
- **Data in:** product type-ahead from the last dose; vet picked from contacts; tag and certificate number entered once; certificate photo; multi-select for bulk actions.
- **Automatic:** booster dates go to the calendar, and the sitter list and barn board come from one derivation. The app never invents a due date; the vet's date is the only one.
- **Wants:** a reminder 14 days before a due item, sent through ntfy (missing today), searchable history, CSV and PDF export, a weight line, and Undo on every one-tap write.
- **Would distrust it if:** it shows a due date nobody entered; a pet also appears as livestock; a mis-tap marks a cat dead with no Undo; the sitter link shows costs or full history.

### What the old hand needs

On this farm the old hand's part in pet care is housesitting now and then (the owner, 2026-12-10); the owner keeps the pet records. Read this as what he needs when he is the sitter.

- **Today:** he remembers the due month from the vet's last visit. The rabies certificate is in the truck's glove box. The sitter gets a list on a feed receipt taped to the fridge. He phones the vet and reads the date back.
- **Where a screen beats the notebook:** the sitter's list on his link; a barn wall screen in large type showing only today's medicines; an ntfy notice two weeks before a due date, only if he asks. A printed card per animal was proposed and waits until it is asked for. Routine texts are not sent.
- **What makes him quit:** a login he must remember; a screen that changes under him; small type; a Save he cannot find with gloves on; being asked what he already told the phone; an app that tells him how to feed a dog it does not know.
- **Hands, eyes, signal:** gloves, wet hands, reading glasses, bright sun, patchy signal in the barn. Targets 44 px at least, and he needs bigger; body text 18 px on the phone, 20 px on the barn tablet. No long press, no swipe. Today paints from the saved copy.
- **Words:** "shot," "wormer," "the pills." Never "treatment event," "care record" or "Log."
- **What he accepts:** his link, a wall screen he does not touch, or someone typing what he said. No personal login and no PIN on the barn device.

### Design

- **Shared underneath:** one Animal record; one HealthRecord for every shot, dose and check, with the cattle booster and withdrawal rules; one FeedingPlan; vet and emergency Contacts. Spec decision 46 lets dogs and cats be moved to a pen, pasture or the barn. Spec 5.8 still says "A pet has no zone"; which rule governs is the owner's call. New: microchip and rabies tag fields, and an optional license field that stays empty here (no dog is licensed); parasite prevention and heartworm test types. Reptiles use the same record (the app already has "reptile" as a kind of pet); a feeding plan must be able to repeat every so many days, since a reptile may not eat daily.
- **Her view:** first screen is Today, with Pets, Records and Sitter tabs.
  - Record a booster after a vet visit: 8 to 10 taps.
  - Log a monthly flea dose from Today: 1 tap, then Undo.
  - Make a sitter link for a trip: 3 taps.
- **His view** (the sitter's list when he housesits, and the barn tablet)**:** first screen is Today for the pets, one large check per due item, "Call the vet" at the bottom, the poison number always shown.
  - Mark the day's feeding: 1 tap per item, Undo on each (a listed kiosk board, spec 4.4). Medicine doses: 1 tap per item with Undo, no PIN on the barn tablet (the owner).
  - Record a vet visit he phoned in: about 3 taps, with a helper for typing. "Vet came" is proposed, not in the app.
  - Look up the next shot: 1 tap on the name; "Next shot" is the first line.
  - Hidden behind "More": history, costs, lot numbers, license, weights, photos, record editor, Log, accounts.
  - On the wall: a read-only barn board. A card per animal and a 14-day sheet were proposed; they wait until asked for.

Her first screen (phone width):

```
+----------------------------------+
| Pets, today                [+]   |
+----------------------------------+
| Biscuit                          |
|  ( ) Evening kibble, 1 scoop [>] |
|  ( ) Flea, monthly, due today[>] |
| Tabby                            |
|  (x) Morning kibble  7:02 Undo   |
|  ( ) Rabies booster in 12 days   |
| Smoke (barn cat)                 |
|  Colony: 4 cats, 2 fixed         |
+----------------------------------+
```

His first screen:

```
+----------------------------------+
|  TODAY: PETS                     |
+----------------------------------+
|  BISCUIT                         |
|  [ ]  Morning food, 1 scoop      |
|  [ ]  Heartworm pill             |
|  TABBY                           |
|  [ ]  Morning food, 1/2 can      |
|  [ Call the vet ]                |
|  Poison center 1-888-426-4435    |
+----------------------------------+
```

### Requirements

The full report has 26 rows. This table holds the 17 rows the report marked Must and the 3 Should rows that matter most. The owner's answers have since moved PETS-R14 to Could and changed PETS-R2 and R6. For: A is the twenty-something, B is the old hand.

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| PETS-R1 | Pet record: name, kind (dog, cat or reptile), sex, birth date or "about", photo | Both | Must | Have: `pet-panel.tsx:467-530` |
| PETS-R2 | Microchip number and rabies tag number; an optional license number with no reminder (no dog here is licensed, the owner) | Both | Must | Built 2026-12-12 (spec decision 95): microchip, rabies tag and an optional license on a dog's or cat's page, a microchip on a reptile's; nothing reminds about a license. |
| PETS-R3 | Booster: product, lot, date, next-due, certificate photo | Both | Must | Built 2026-12-13 (build step 13, spec decision 106): the lot was already kept; a vaccination for a dog or cat now keeps the certificate photo, added from the entry once it is recorded. |
| PETS-R4 | Never shows a due date the family did not enter | Both | Must | Have: `pet-health-panel.tsx:53-56` |
| PETS-R5 | Booster next-due must be after the shot date | Both | Must | Have: `health-record.ts:99-102` |
| PETS-R6 | Reminder 14 days ahead through ntfy and the Today card, animal's name first | Both | Must | Missing; calendar and in-app only. Channel answered: ntfy (section 12, Q4) |
| PETS-R7 | One-tap dose log from Today; Undo at least 10 seconds | Both | Must | Have (2026-12-12; spec decision 99): a medicine or a worming due shows on Today with Given, which logs today's date and the product from last time, with Undo. A vaccine is opened on the pet's page instead. |
| PETS-R9 | Parasite prevention: own product, date, next-due, on Today | Both | Must | Built 2026-12-13 (build step 13, spec decision 106): a worming dose says what it is against (heartworm, flea and tick, intestinal worms), and only a later dose against the same thing answers its reminder. |
| PETS-R12 | Sitter link: feeding, meds with doses, vet, emergency and poison numbers | Both | Must | Built 2026-12-12 (spec decision 95): the animal poison line closes "Who to ring" on every form of the guide whenever a pet is on it, and is on each pet's page. No fee is printed. |
| PETS-R13 | Every vet and emergency number tap-to-call | Both | Must | Built 2026-12-12 (spec decision 95): on the pet page, the sitter's page and the kiosk guide every number reads (940) 555-0142 and dials when tapped; the pet page lists each of the vet's numbers with its label. |
| PETS-R14 | Printed card per animal, 14 pt minimum, poison number on each. Waits until asked for (only the breeding sheet is in the plan) | B | Could | Partly: print in spec 5.10; per-card layout missing |
| PETS-R16 | A dead pet's chores and feedings end, or the sheet asks | Both | Must | Built 2026-12-13 (build step 13, spec decision 106): recording a death, from the Log or the pet's form, offers to end that animal's chores and feedings, on by default, with Undo; a plan left feeding nobody switches off; a dead, sold or gone animal's next dose leaves Today. |
| PETS-R21 | Changes keep history; mistakes undone from the record | Both | Must | Partly: audit A15 |
| PETS-R22 | New pet asks only for name, species, first care dates | B | Must | Have as a form; field count not checked |
| PETS-R23 | Sitter list and barn board show the same items | Both | Must | Have: `apps/web/lib/sitter-day.ts` (audit F2) |
| PETS-R24 | Pet page works with no signal; shows last saved time | Both | Must | Partly: time stamp not checked |
| PETS-R25 | Last rabies shot shown; under 4 months with none, "first shot due by 4 months" | Both | Must | Built 2026-12-12 (spec decision 95): a Rabies line on a dog's or cat's page and under the pet on every form of the guide. |
| PETS-R8 | Medicine to a pet logged from Log's Treatment form | B | Should | Built 2026-12-13 (build step 13, spec decision 106): checked in the browser; a dog's treatment from the Log lands on its page, and the form asks no withdrawal and says nothing about sale when every animal is a pet. |
| PETS-R10 | Warning if heartworm test is over 12 months old or prevention lapsed | Both | Should | Built 2026-12-13 (build step 13, spec decision 106): a dog's page warns when its last heartworm test, written on a check-up, is over a year old; a dog's or cat's when its heartworm dose is past the next-due day. Nothing shows without a record. |
| PETS-R19 | Barn cats and working dogs without a pen; colony count, neuter status | Both | Should | Missing; spec decision 46 covers moving pets; spec 5.8 is not yet amended |

Six further rows are in the full report: PETS-R11, R15, R17, R18, R20, R26.

### Biggest gaps

Ranked by harm, emergency first (the order in the pets full report, section 8).

| Rank | Gap | Who it hurts | Evidence | Smallest change |
|---|---|---|---|---|
| 1 | No poison number or after-hours line; vet numbers on the pet page are plain text | Both, most in an emergency | `pet.ts:159-166`; audit C15 | Fixed poison line on every pet page and sitter guide; `tel:` links on numbers |
| 2 | No rabies status and no 4-month rule | Both; a county or boarder asks | Tex. Health & Safety Code §826.021 | Last rabies date on each pet page; "first shot due by 4 months" for young animals |
| 3 | No microchip or rabies tag fields | Both | `animal.ts:220-275` | Optional fields for microchip, rabies tag and license. No license expiry on Today: no dog here is licensed. Notes until then |
| 4 | Pets missing from Log's Treatment form | B most | Audit lines 594-596 | Add pets to `apps/web/app/(admin)/admin/log/_components/who-step.tsx` |
| 5 | No reminder leaves the app | Both | `pet.ts:108` | One ntfy notice per due item, 14 days ahead, animal's name first (channel answered: ntfy) |

### Rules the app must know

| Rule | Value | Source (URL) or "unverified" |
|---|---|---|
| Texas rabies, dogs and cats | By 4 months of age; some local ordinances say 3 months | Tex. Health & Safety Code §826.021, https://statutes.capitol.texas.gov/docs/hs/htm/hs.826.htm (checked; interval not checked) |
| Booster next-due follows the shot | Strictly later date | app: `packages/modules/cattle/src/domain/health-record.ts:99-101` (checked) |
| Pets list look-ahead | 14 days | app: `packages/modules/pets/src/domain/pet.ts:108` |
| Pet page look-ahead | 365 days | app: `apps/web/app/(admin)/admin/pets/[id]/_components/pet-screen.tsx:108` |
| Poison center phone | 1-888-426-4435 | https://www.aspca.org/poison (checked) |
| Poison consultation fee | Do not print; sources say $95 or $89 | unverified |
| Feline primary series | 2 to 4 weeks apart; core kitten doses to 16 weeks (some AAHA material says 16 to 20) | https://www.aaha.org/resources/2020-aahaaafp-feline-vaccination-guidelines/faqs-5/ (checked) |
| Puppy heartworm start | No later than 8 weeks of age; antigen test no value under 7 months | https://heartwormsociety.org/images/pdf/Canine-Guidelines-Summary.pdf (checked; 2013-14 summary) |
| Heartworm test, dogs | Every 12 months, even on prevention | unverified (secondary summary citing AHS) |
| Dog license | None held; no reminder is built | The owner, 2026-12-10 |
| Reptiles | No rule. The record holds what the owner types | The owner, 2026-12-10; nothing sourced |

The full report has the rest, including dog license, bite reporting and withdrawal, all unverified.

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Are barn cats and farm dogs pets, or a separate group? **Default:** pets, with a colony count and a working flag; zone rule per the owner's ruling on spec 5.8.
2. Add microchip, license and rabies tag fields? **Default:** yes, optional.
3. Should a dead pet's open chores and feeding end? **Default:** yes, asked in the same confirm sheet.
4. Who gets text reminders? **Default:** email and the Today card to the owner. Text reminders wait for section 12, Q4 (no text channel in the first build). Customers never get automatic messages.
5. What does the sitter see of medical history? **Default:** meds with doses, next dues, feeding, emergency numbers; no costs or lot numbers.
6. Vet costs: household or farm expense? **Default:** household, not the farm ledger.
7. Poison number on every printed card? **Default:** yes, after checking the ASPCA page.
8. Old hand gets the simple view by default on the barn tablet? **Default:** yes, full view under "More."
9. Build shared mechanisms once (withdrawal, calendar, barn Today, feed shelf, sitter link)? **Default:** yes, owned by the cattle or feed module.

## 8. The kitchen garden

Full report: [garden.md](design-requirements-2026-12-10/garden.md)

**Verdict on views:** Two views on one shared data model. The report had the link or paired device decide; the owner chose a saved Simple/Full setting (Section 1; Q1). The old hand does not keep the garden (the owner: "not the hand"), so there is no old-hand garden view. The simple view here is "This week" for a helper or the sitter, and the owner keeps the record.

### The work in brief

The year runs in steps: winter planning, indoor starts, planting out on frost-date windows, peak harvest, preserving, then clean-up. The owner keeps the garden and its record; the old hand does not (the owner, 2026-12-10). The owner expects to garden in every season, so nothing here assumes an off season, and frost cover matters for winter beds. Each record should answer what went where, when, how much, and what went on it.

| Job or event | When | Where it happens | What gets written down and why |
|---|---|---|---|
| Plan beds and rotation | Late winter | Kitchen table | Family planted in each bed, by year. Drives rotation warnings |
| Seed order and inventory | January to March | Kitchen, phone | Variety, source, year packed, count. Old seed loses germination |
| Start seed, harden off | Weeks before last frost; 7 to 10 days before planting out | Windowsill, porch | Sow date, tray, harden start |
| Sow or transplant | Frost-date windows | Bed | Bed, date, method, count. Harvest timing starts here |
| Succession sowing | Every 2 to 3 weeks | Bed | Next sow date |
| Harvest | Every 1 to 3 days at peak | Bed, then kitchen | Planting, date, amount, destination. Feeds yield and sale disclosure |
| Scout and spray | Weekly in season | Bed | Problem, product, rate, date, pre-harvest interval (days from a spray to safe harvest). Sprays and manure are both used on food beds here (the owner); manure gets an interval too |
| Preserve | Peak weeks, then fall | Kitchen, canner | Method, date, jar count, shelf. The label is the only record |
| Feed soil and test | Fall and spring; test about every 3 years (unverified) | Bed | Compost or manure dates, pH, nutrients |
| Frost or storm | On forecast, then after | Porch, garden | What was covered or picked; losses for insurance |

### What the twenty-something needs

- **First screen:** today's jobs with an action button each, seven days ahead, a frost row and a pantry count. No overview block above the list.
- **Entry:** one picking across several beds, search over varieties and beds, photos, a catalog or CSV import, laptop shortcuts.
- **Automatic:** harvest dates from packet days, rotation warnings, frost and window alerts (built: planting.ts 192-241, garden-watch.ts), and a next-succession reminder.
- **Missing for her:** yield per bed per year (GARDEN-R13), CSV export (GARDEN-R26), bushels and pints (GARDEN-R1).
- **Distrust triggers:** a date that moves with no reason; a table value with no visible source (growing.ts 120-122); "Cherry tomato" twice in the seed box (audit line 2256); two counts for one thing (audit line 1449).

### What the old hand needs

On this farm the old hand does not keep the garden (the owner: "not the hand"), so nothing below is his. It is kept as the report's picture of a helper or sitter who waters and picks, and it shapes the "This week" list.

- **Today:** the calendar is in his head, backed by a wall calendar, a fridge sheet and a shed notebook. He reads the lilac and the soil, not the screen.
- **Where a screen wins:** a one-tap harvest tally; a "Frost tonight, cover it" card; "what did I put in the north bed last year."
- **What he accepts:** a bed list with two big buttons per row (Picked, Watered); a kitchen or porch wall screen; a call he answers in one word. A printed weekly sheet was proposed; the owner does not want one.
- **What makes him quit:** a login; update prompts; small type; a hidden menu; a save that fails with no signal; a lost note; being asked for facts the app has, or he cannot know (soil pH).
- **Constraints:** reading glasses; gloves or wet hands, so 56 px targets (expert judgment, unverified; 44 px is the floor); sun glare; no password, so the link is the login.
- **His words:** "Picked", "Watered", "Frost tonight", "Cover it", and bed names he uses, not "care entry" or "Bed 04".
- **Without a screen:** a call to the owner, who enters it that day. No printed sheet.

### Design

- **Shared underneath:** Bed, Variety and Crop, Planting, GardenCareLog, HarvestLog, PreservationLog, SeedInventory, PlannedPlanting (spec 5.5, lines 308-326). Frost and harvest dates derive from crop and zone. Rotation is warned, never blocked. Every one-tap write has Undo.
- **Her view:** first screen is Today. Flows, target taps (not measured):
  1. Log a picking: planting row, Harvest, amount, Save. 4 taps.
  2. Plan a succession sowing: Plan, variety, bed and method, Save. 4 taps; 2 if copying the last sowing.
  3. Put some by: Harvest, the picking, Put some by, method, Save. 4 taps.
- **The simple view** (a helper or the sitter; not the old hand on this farm)**:** first screen is This week (jobs in plain words, frost line, each bed row with Picked and Watered). Flows, target taps (not measured):
  1. Note a picking: Picked, then a preset ("1 bucket", "1 lb"). 2 taps, Undo for 10 seconds.
  2. Mark a bed watered: Watered. 1 tap, with Undo.
  3. Frost tonight: read the frost line at the top. 0 taps.
  - Hidden behind More: rotation warnings (shown on save), plant search, growing facts, season plan, calendar, pantry shelf logic, money and sale fields.
  - On the wall: a kitchen or porch screen showing This week, no input. No printed weekly sheet (the owner: "no").

The simple view, first screen:

```
+--------------------------------+
| This week                      |
| FROST TONIGHT. Cover tomatoes. |
+--------------------------------+
| North bed: tomatoes            |
|  [ PICKED ]     [ WATERED ]    |
| South bed: beans               |
|  [ PICKED ]     [ WATERED ]    |
| Left bed: peppers, squash      |
|  [ PICKED ]     [ WATERED ]    |
| More                           |
+--------------------------------+
```

Persona A, first screen:

```
+--------------------------------+
| Garden today           3 due   |
| Harden off peppers       [Do]  |
| Sow beans, south bed     [Do]  |
| Pick lettuce, 3 beds     [Log] |
+--------------------------------+
| Next 7 days                    |
|  Thu  transplant tomatoes      |
|  Sat  okra window opens        |
+--------------------------------+
| Frost Sun night 36 F           |
| Pantry 42 jars, 3 to use first |
+--------------------------------+
```

### Requirements

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| GARDEN-R1 | Harvest units include bushel, pint, gallon, dozen. | Both | Must | Built 2026-12-13 (build step 14, spec decision 107): a picking can be in dozen, pint, gallon or bushel as well as lb, oz, each, bunch and quart; units are never added across. |
| GARDEN-R2 | One tap per bed plus a preset amount, with 10-second Undo. | B (a helper or the sitter here) | Must | Built 2026-12-13 (build step 14, spec decision 107): checked in the browser; Garden Today lists what is ready to pick by bed, and Picked then one amount records it for today, with last time's amount offered first and Undo for 10 seconds. A picking inside a spray's interval is warned about and still records. |
| GARDEN-R3 | Today's jobs are the first row; no overview block above. | Both | Must | Have (checked): garden-today-screen.tsx 61-80 |
| GARDEN-R4 | Zone frost dates apply unless the farm sets its own; farm dates win. | Both | Must | Have: season-plan.ts 181-228 |
| GARDEN-R5 | A frost warning reaches someone who does not read email: a frost line on Today, This week and the kiosk, and an ntfy notice (section 12, Q4). No print. | Both | Must | Partly (checked): calendar and email (garden-watch.ts 153-217); no card and no ntfy notice |
| GARDEN-R6 | Rotation warning shows before a planting is saved. | Both | Must | Have: planting.ts 216-241 |
| GARDEN-R7 | A spray or manure application records product, rate, date and pre-harvest interval; app shows when harvest is allowed. It warns and never blocks. | Both | Must | Built 2026-12-12 (spec decision 97): a care entry carries a rate and pre-harvest days, "Spread manure" is an action, and the day harvest is allowed from shows on the form, the log and the bed's page; the harvest form warns and still saves. The days are typed from the label; no product table. Build step 16 (spec decision 109): sprays are a supplies category carrying their days before picking; a spray or fertilizer can come off the shelf on the care form, which fills the product and its days, and deleting the entry puts it back. |
| GARDEN-R8 | Preserved jars carry method, date, lot, count; low-acid (needs pressure canning) entries link to altitude process time. | Both | Must | Built 2026-12-12 (spec decision 97): a batch carries a lot; a canned batch marked low-acid links to process times (University of Minnesota Extension) and to pressure and time at altitude (NCHFP). No time, pressure or altitude is stored. |
| GARDEN-R14 | Garden viewable with no signal; entries kept and synced later. | Both | Must | Have by standing rule; garden screens not checked |
| GARDEN-R20 | Bed names match the grower's words; renaming keeps history. | Both | Must | Have: beds have ids (spec 5.5 line 308); naming not checked |
| GARDEN-R22 | Seed box shows each variety once, with one count, on every screen. | A | Must | Built 2026-12-13 (build step 14, spec decision 107): checked in the browser; the seed box lists each plant once with one amount added within a unit, a plant with several entries opens to them, and the chips, the stale count and the plants list count plants the same way. |
| GARDEN-R23 | Each tab name matches its page title; each section linked once. | Both | Must | Missing: plantings-screen.tsx 144, 178 |
| GARDEN-R24 | Every garden screen has empty, loading and error states with one next step. | Both | Must | Partly: garden-today-screen.tsx 84 |
| GARDEN-R9 | Refuse to record a sale of low-acid canned goods in Texas. | Both | Should | Missing: no sale record |
| GARDEN-R12 | Season plan copies from last season, dates moved forward. | Both | Should | Missing (checked) |
| GARDEN-R13 | Yield per bed and per year, and per square foot where bed size is known. | A | Should | Missing: planting.ts 248-260 sums by unit only |
| GARDEN-R15 | Dropped: a printed weekly sheet. The owner does not want one. | B | Dropped | Not built |
| GARDEN-R17 | Sitter guide has a garden section: water, pick, lock up. Wanted (the owner). | Both | Should | Built 2026-12-13 (build step 14, spec decision 107): checked in the browser; the guide has a Garden section, in print, on the sitter's phone, on the kiosk and in the board API: the beds to water and what is in them, trays hardening off, what is ready to pick, and the note written on the garden itself. |
| GARDEN-R18 | Soil test logged with date, pH, nutrients; next due in 3 years by default. | Both | Should | Missing in garden; pasture form exists (spec 5.1 line 199) |
| GARDEN-R26 | Harvest, pantry and planting history export as CSV. | A | Should | Missing (checked): lib/csv.ts |

Eight further rows (GARDEN-R10, R11, R16, R19, R21, R25, R27, R28) are in the full report, section 5.

### Biggest gaps

1. **The house sitter has no garden instructions.** Hurts both. Evidence: spec 5.10 line 384; the sitter list already has the frost-cover chore (sitter-store.ts about 432-446). Fix: a Garden section in the CareGuide.
2. **Frost warnings reach email and the calendar only.** Hurts whoever is not at a desk. Evidence: spec section 6 line 421; garden-watch.ts 192-197. Fix: frost line on Today, This week and the kiosk, and an ntfy notice. No printed sheet.
3. **Harvest units stop at lb, oz, each, bunch, quart.** Hurts both. Evidence: planting.ts line 129. Fix: add bushel, pint, gallon, dozen.
4. **No pesticide withholding.** Hurts both; a food-safety gap. Evidence: care actions hold a product string only (planting.ts 92-98, 116). Fix: withholding days, and a harvest-allowed date on the bed. Manure counts as a product (the owner uses both).
5. **The season plan does not carry to next year.** Hurts both. Evidence: no copy function found (checked); product spec, section 12, item 54. Fix: "Copy last season" moves windows forward and keeps beds.

### Rules the app must know

| Rule | Value | Source (URL) or "unverified" |
|---|---|---|
| Low-acid canning temperature | 240 °F; sterilize at 240 to 250 °F | https://nchfp.uga.edu/how/can/general-information/ensuring-safe-canned-foods/ |
| Canner gauge, sea level | 10 lb weighted or 11 lb dial to 1,000 ft; 15 lb weighted above (confirm bands on NCHFP) | https://extension.oregonstate.edu/mfp/pressure-gauge-canner |
| Texas cottage food | Low-acid canned goods: no sale. Acidified goods at pH 4.6 or lower allowed (confirm DSHS list) | https://agrilifeextension.tamu.edu/wp-content/uploads/2025/08/Selling-Food-at-Home-Texas-Cottage-Food-Law.pdf |
| FDA coverage floor | $25,000 average produce sales a year, inflation-adjusted; current figure unverified | https://www.fda.gov/food/food-safety-modernization-act-fsma/fsma-inflation-adjusted-cut-offs |
| FDA qualified exemption | Food sales under $500,000, and end-user sales above all others over three years; current figure unverified | https://www.fda.gov/food/food-safety-modernization-act-fsma/fsma-inflation-adjusted-cut-offs |
| Hardening off | 7 to 10 days (7 to 14 for greenhouse transplants); not below 45 °F or on windy days | https://www.canr.msu.edu/news/hardening-off-vegetable-transplants-is-easy |
| Rotation interval | 3 years default, kept by the owner; sources say 3 to 4 | https://hort.extension.wisc.edu/articles/using-crop-rotation-home-vegetable-garden-0/ |
| Frost warning, hard freeze | 36 °F, 28 °F (app defaults; the owner keeps 36 °F) | unverified (spec section 6 line 425; not sourced) |

The full report, section 2, has the other rules (zone frost dates, seed life, garlic window); most are unverified.

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Which frost dates: the zone table (8b: 3/15 and 11/20, unverified) or the farm's own? **Default:** zone table now; own dates after one season.
2. Is produce sold, or only given away? **Default:** record kitchen, gave away or sold on each harvest; no sales ledger until sales are real.
3. Are sprays or manure used on food beds? **Default:** log each product with its pre-harvest interval; warn, never block.
4. Should preserving include low-acid canning? **Default:** link to extension process times; store none as rules.
5. Who keeps the record? **Default:** owner keeps the record on the link; the other adult enters preserving and pantry in the full app.
6. Does the sitter need watering and picking instructions? **Default:** yes, one CareGuide section.
7. Is a printed weekly sheet wanted? **Default:** yes; one page, 16 pt, frost line on top.
8. Keep the 3-year rotation and 36 °F frost defaults? **Default:** yes; the owner can change both.
9. Should the sitter keep the frost-cover chore? **Default:** keep it; add watering and picking lines.

## 9. Farm equipment

Full report: [equipment.md](design-requirements-2026-12-10/equipment.md)

**Verdict on views:** Two views on one record set: the full view, and a thin barn view on the barn tablet for whoever fills a machine. The report had the link or home-screen icon decide; the owner chose a saved Simple/Full setting (Section 1; Q1). Machines are not one of the old hand's three jobs, so the thin view is not built around him.

### The work in brief

Work follows the seasons: late fall, spring and hay season carry most of it. The family does all of it (the owner: "family only"), recording in a notebook, a shoebox of receipts and phone texts. Machines were not named among the old hand's jobs; whoever fills a machine reads its meter (the owner, 2026-12-10).

| Job or event | When | Where it happens | What gets written down and why |
|---|---|---|---|
| Winterize tractor, mowers, ATV, generator | Late fall, before first freeze | Barn, shop | Notebook, sometimes nothing. Stale fuel and dead batteries cost a spring. |
| Fuel stabilizer or drain | Machine parked 30+ days | Shop, yard | Rarely. Gas can deteriorate in as little as 30 days. |
| Battery, tire pressure, hitch grease | Winter, monthly | Barn | Nothing. Battery age lives in the notebook. |
| Pre-season service | Spring, before first cut | Shop, field | Notebook and receipts. A breakdown in the hay window costs a cutting. |
| Registration and insurance renewal | Date on the card | Kitchen table | File folder. Lapsed registration stops the truck. |
| Hay-season hours and bale counts | Summer | Field, tractor seat | Notebook. Hours drive service; bale counts drive hay cost. |
| Pre-use check | Before each use | Yard | Almost never. Prevents a rollover or a trailer coming off the hitch. |
| Fueling with hour meter read | Every fill | Pump or bulk tank | Receipt, or nothing for bulk diesel. Every hour rule counts from this number. Whoever fills up reads the meter (the owner). |
| Breakdown | Machine stops in the field | Field | Phone call; receipt weeks later. Record per machine. |

### What the twenty-something needs

- **First screen:** "Due soon" with up to five rows, each with its reason and hours left; "Down" if any machine is down; the latest meter reading with its date and a "Read meter" button. Charts sit one tap down.
- **Entry:** one field per tap, numeric keypad, defaults from the last entry.
- **Automatic:** due dates come from readings and services; the count starts from the last service. Reminders go to the owner and Dad through ntfy and the Today card, not to the sitter.
- **Craft:** a new rule takes its interval from an uploaded manual or a default with the source shown. Part numbers link to the shelf.
- **Desk:** a sortable fleet table and a CSV export for the tax preparer.
- **Distrust triggers:** a cost per hour wrong because the fuel log has no hours; a due date that moves on reload; a service with no hours that resets the count; any figure she cannot trace to a row.

### What the old hand needs

Machines are not among the old hand's three jobs on this farm (the owner, 2026-12-10), though he stays on the reminder list. Read this as what anyone filling a machine needs at the barn tablet.

- **Today:** he knows the hour meter by heart and reads it at fueling. The oil and filter list hangs on the barn door, with the feed-store clerk's number.
- **Where a screen beats the notebook:** (1) fueling, one number field and one Save, gloves off; (2) the due list on the barn wall, larger than a notebook line; (3) in hay season, which part is on the shelf and the supplier's number; (4) tax time, a year sheet per machine, printed only if asked for.
- **What he accepts:** a wall screen, an ntfy notice, or a family member who types what he says. Paper sheets wait until asked for; routine texts are not sent.
- **What makes him quit:** a login or emailed code; menus; small type; "Do you want to update?"; engine hours versus clock hours; any entry that can erase his history; the word "asset."
- **Constraints:** gloves, 44 px minimum targets, 56 px main action, 18 px due list. Poor signal at the back pasture: entries save and say "saved on this phone." No login and no PIN on the barn tablet.
- **His words:** "Hours," "Oil change," "Due in 8 hours," "The truck papers." Machines by name: "the Ford," "the baler."
- **Non-screen options:** the due list on the barn wall screen; an ntfy notice or a call within 10 hours of service; a phone call to whoever enters readings. A card per machine and a Monday due sheet were proposed; they wait until asked for.

### Design

- **Shared underneath:** machines, meter readings, maintenance rules, service logs, fuel fills, repairs, attachments, candidates and the shelf. The views differ only in what shows first and how many taps an entry costs.
- **Her view.** First screen: Due soon, Down, a meter row with Read meter, and Log fuel and Record work buttons. Frequent flows (tap counts are design targets, not measured):
  1. Log fuel: 4 taps plus typing.
  2. Record a service: 4 taps plus typing; hours prefilled; Undo after save.
  3. Read a meter: 3 taps plus typing.
- **The barn view** (the barn tablet, for whoever fills up)**.** First screen: a machine list with hours and one plain due line per machine, each with a Read button. Frequent flows (design targets):
  1. Read and save a meter: 2 taps, typed on a number pad, no PIN (the owner). Meter readings are not on the kiosk whitelist today (spec 4.4), so that list grows by one.
  2. Mark oil done: 3 taps plus one number, no PIN.
  3. Check what is due: 0 taps on the wall screen.
  Hidden there: cost per hour, candidates, export, tax totals, rules editor, settings. On the wall: the barn kiosk due list. A card per machine and the fleet due sheet wait until asked for.

Wireframe, the barn view (phone width):

```
+------------------------------------+
| MACHINES                           |
| TRACTOR  408 hours                 |
| Oil and filter due in 4 hours      |
|                       [ READ ]     |
+------------------------------------+
| BALER    1,206 hours               |
| Overdue: belts                     |
|                       [ READ ]     |
+------------------------------------+
| saved on this phone                |
+------------------------------------+
```

Wireframe, her first screen (phone width):

```
+------------------------------------+
| Equipment       [Fleet] [Due 3]    |
+------------------------------------+
| DUE SOON                           |
| Tractor  oil + filter   4 h left   |
| Baler    belts          overdue    |
| Ford     tires check    6 weeks    |
+------------------------------------+
| Tractor 408.6 h   [Read meter]     |
| [Log fuel]        [Record work]    |
+------------------------------------+
```

### Requirements

| ID | Requirement | For | Priority | In the app today |
|---|---|---|---|---|
| EQUIP-R1 | Machine record with name, category, make, model, year, serial or VIN, status, purchase price, notes | both | Must | Have. equipment.ts `equipmentSchema` |
| EQUIP-R2 | Attachments on a machine (manual, receipt, title, registration card) | both | Must | Built 2026-12-13 (build step 15, spec decision 108): a machine's Papers tab holds photos of the manual, receipt, title and registration card, captioned, through the shared photo panel. |
| EQUIP-R3 | Hour and mile readings with date; latest shows on machine and fleet list | both | Must | Have. `latestReading` |
| EQUIP-R4 | Hour-meter entry in at most two taps from the fleet list and beside the fuel entry, screen locked to one machine. Whoever fills up reads it (the owner); no PIN on the barn tablet | both | Must | Built 2026-12-13 (build step 15, spec decision 108): a fleet row's meter button opens the reading with the box focused, so it is two taps; a fill with a higher hours or miles figure writes the reading beside it. |
| EQUIP-R5 | Maintenance rule on hour, mile or month trigger; due at whichever comes first | both | Must | Have. `maintenanceDue` |
| EQUIP-R6 | A service logged with no hours must not reset the next hour interval to zero | both | Must | Built (checked 2026-12-12, spec decision 97): a service with no hours counts from the meter reading nearest its day, never from zero; the form now leaves hours blank for back-dated work in place of today's meter. A rule never serviced still counts from zero. |
| EQUIP-R7 | Overdue hour or mile rule shows on calendar and due list even when a months date exists | both | Must | Built (checked 2026-12-12, spec decision 97): an overdue hour or mile rule comes first on the due list and the calendar takes the earliest day; the fleet list now names the overdue job first. |
| EQUIP-R8 | Maintenance due reminders through ntfy and the Today card, to the owner and Dad, on a set lead time. Email as well only if the owner wants it (open) | both | Must | Missing. No sender |
| EQUIP-R9 | Parts per service with part number and quantity, linked to a shelf item | both | Must | Built 2026-12-13 (build step 16, spec decision 109): a service picks its parts from the shelf, each a line with how many; it is refused before saving when the shelf is short, each part comes off the shelf against the service, and deleting the service puts them back, with Undo. The free-text parts line stays for what is not on the shelf. |
| EQUIP-R10 | Engine parts on the supplies shelf with reorder threshold (the owner: yes) | both | Must | Built 2026-12-13 (build step 16, spec decision 109): engine parts are a supplies category with a part number and the shelf's usual reorder line; the parts list shows the part number and what is on hand. |
| EQUIP-R11 | Bulk fuel fill distinct from pump; miles per gallon only with miles | both | Must | Partly. No source field |
| EQUIP-R13 | Registration, insurance and title expiry, reminded 30 days ahead | both | Must | Missing |
| EQUIP-R16 | Breakdown or repair record: symptom, cost; down until fixed | both | Must | Built 2026-12-13 (build step 15, spec decision 108): Broke down writes a repair with its symptom; the machine is down with the open repairs as its reason until the last is fixed or deleted. A machine set down by hand is left alone. |
| EQUIP-R19 | Undo after one-tap writes; machine deletion offers Undo | both | Must | Have (checked). equipment-screen.tsx; machine-removal.ts |
| EQUIP-R20 | Fleet, due list, fuel and cost readable with no signal; offline writes show as saved | both | Must | Have (local-first). Not checked on device |
| EQUIP-R21 | Loading state reserves space; empty state with one action | both | Must | Partly. Text "Looking…"; duplicate button (audit C11) |
| EQUIP-R22 | Fleet due list printable as one page with readings and dates. Waits until asked for (only the breeding sheet is in the plan) | B, both | Could | Missing |
| EQUIP-R24 | Candidate shows total acquisition cost and cost per mile and hour | both | Must | Have. equipment-candidate.ts |
| EQUIP-R25 | A purchase becomes an equipment record in one tap | both | Must | Have (spec 5.1). Not checked on device |
| EQUIP-R26 | Squeeze chute and handling gear as records with service and safety checks, linked to the tub and chute zone | both | Should | Built 2026-12-13 (build step 15, spec decision 108): handling gear is a machine category, kept at a place (the tub and chute), with its own pre-use check; the place lists the gear kept there. |

Nine further rows (EQUIP-R12, R14, R15, R17, R18, R23, R27, R28, R29) are in the full report.

### Biggest gaps

1. **No maintenance reminders leave the app.** Hurts: both. Evidence: `maintenance_due` is a type (packages/core/src/entities/notification.ts line 30); cron has only heat-check and weather. Smallest change: a daily job calling `maintenanceDue` and the existing notifier, sending through ntfy. (R8)
2. **A service with blank hours resets the hour count to zero.** Hurts: both. Evidence: equipment.ts line 286, `last?.hours ?? 0`. Smallest change: prefill from the latest reading; refuse an hour-rule service with no hours. (R6)
3. **Parts have nowhere to live.** Hurts: both. Evidence: free-text `parts`; spec 5.11 excludes engine-bearing equipment. Smallest change: an engine-parts shelf category and a part-number field on the service log. (R9, R10)
4. **Road papers have no fields.** Hurts: both. Evidence: equipmentSchema has no registration, insurance or expiry fields. Smallest change: a per-machine list of named expiry dates with a file, feeding the gap 1 reminder. (R2, R13)
5. **The calendar hides an overdue hour rule.** Hurts: whoever reads the calendar, which disagrees with the due list. Evidence: calendar.ts `dueOn` returns the months date first. Smallest change: use the earlier of the months date and any overdue meter. (R7)

### Rules the app must know

| Rule | Value | Source (URL) or "unverified" |
|---|---|---|
| Engine oil and filter interval | Set by manufacturer. Seen: Yanmar 50 h then 200 h; TYM 50 h then 100 h; Toro 5 h then 100 h. No 500 h source found. | https://www.yanmartractor.com/resources/tractor-tips/your-tractor-service-roadmap/ ; https://www.manualslib.com/manual/1152566/Toro-73542.html?page=22 (checked) |
| Air filter | Yanmar: clean at 100 h, replace at 300 h (external); clean at 200 h, replace at 600 h (internal). Toro diesel: 100 h or yearly. | Yanmar and Toro sources above (checked) |
| Stored gasoline | Can deteriorate in as little as 30 days | https://www.manualslib.com/manual/571601/Honda-Wx15.html?page=43 (checked) |
| Texas trailer exemption weight line | 7,500 lb, up from 4,500 lb (SB 1001, 2017). Current status unverified; confirm Transportation Code ch. 548. | https://capitol.texas.gov/tlodocs/85R/billtext/html/SB01001F.htm (checked); status unverified |
| Trailer tire age | Default 6 years from the DOT date code, editable; sooner if cracked | Unverified. Expert judgment; no URL recorded |
| Farm fuel storage, SPCC (federal fuel-spill plan) | Plan needed above 1,320 gal aboveground or 42,000 gal buried, if discharge to US waters is reasonable. Self-certify to 10,000 gal; engineer above. | https://www.epa.gov/sites/production/files/documents/spccfarms_fact_sheet.pdf (checked); confirm 40 CFR 112 |
| Tractor PTO (power shaft) master shield | Every PTO shaft guarded; rear master shield unless 29 CFR 1928.57(b)(1)(iii) allows removal | https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XVII/part-1928/subpart-D/section-1928.57 (checked) |
| Depreciation class | Unresolved: 7-year in one source, 5-year in another. Do not hard-code. | Unverified. IRS Pub 946 not opened |
| Who reads the meter | Whoever fills the machine, at that fill | The owner, 2026-12-10 |
| Employees | Family only; no employee records or rules | The owner, 2026-12-10 |

The full report holds the rest, including grease, battery and PTO-speed figures, which are expert judgment and unverified.

### Questions for the owner

**Answered 2026-12-10.** The owner's words are in "The owner's answers" near the top ("The chapter questions"), and they win over the defaults below.

1. Does the farm store more than 1,320 gallons aboveground? Default: no; record tank sizes anyway.
2. Who reads hour meters, and how often? Default: owner at each fill; dad in hay season.
3. Do machines have hour meters, odometers, or both? Default: record what each has.
4. Should engine parts be on the supplies shelf despite spec 5.11? Default: yes, with a reorder threshold.
5. Is there any employee besides family? Default: family only.
6. Should lending to neighbors be tracked? Default: yes, out-and-in record, no billing.
7. Who receives maintenance reminders? Default: owner and dad, by email and the Today card, not the sitter. No text: the app has no text channel today.
8. Should the barn tablet show the due list without a login? Default: yes, read-only.
9. Which trailers are farm-registered? Default: list each with its registration date; state the Texas rule only after TxDMV confirms.
10. Which depreciation class applies? Default: record price and purchase date only until the tax preparer names it.

## 10. Where the app stands

Counted from the requirement tables (section 5) of each full report (196 rows). Mixed rows count at their weakest stated status. "Not checked" rows (CATTLE-R29, CATTLE-R30, GARDEN-R22) count as Missing. CATTLE-R1 counts as Have from its row.

These are the reports' counts as written, before the owner's answers of 2026-12-10. The answers dropped three rows (SHOW-R5, POULTRY-R21, GARDEN-R15) and moved some priorities; each chapter's table marks its own. The table below was not recounted.

| Specialty | Must: Have / Partly / Missing | Should: Have / Partly / Missing | Could: Have / Partly / Missing | Total |
|---|---|---|---|---|
| Artificial insemination (AI) | 11 / 7 / 6 | 3 / 2 / 1 | 0 / 0 / 0 | 30 |
| Cattle ranching (CATTLE) | 12 / 6 / 2 | 3 / 2 / 5 | 1 / 0 / 0 | 31 |
| Showing beef cattle (SHOW) | 4 / 9 / 3 | 0 / 2 / 4 | 0 / 0 / 1 | 23 |
| Chickens (POULTRY) | 7 / 4 / 3 | 0 / 3 / 8 | 0 / 0 / 4 | 29 |
| Household pets (PETS) | 5 / 9 / 3 | 0 / 1 / 7 | 0 / 1 / 0 | 26 |
| Kitchen garden (GARDEN) | 5 / 5 / 3 | 0 / 4 / 8 | 0 / 1 / 2 | 28 |
| Farm equipment (EQUIP) | 7 / 5 / 7 | 1 / 3 / 4 | 0 / 0 / 2 | 29 |
| All seven | 51 / 45 / 27 | 7 / 17 / 37 | 1 / 2 / 9 | 196 |

Overall: 59 Have (30%), 64 Partly (33%), 73 Missing (37%). The app is strong in daily barn records and thin where a reminder, a print or a legal paper must reach a person.

### Safety and compliance first

| ID | What is missing | What can go wrong | Smallest fix |
|---|---|---|---|
| CATTLE-R8, CATTLE-R9, CATTLE-R31, AI-R23, SHOW-R7, SHOW-R23 | Official eartag, vaccine record, CVI, state tests | Animal crosses a state line without papers | Paper fields; interstate warning (Q2, Q19) |
| CATTLE-R6 (packer), CATTLE-R7, SHOW-R6 | Packer gate can be overridden with any reason; show-calf exits unchecked; blank treatments save | Slaughter inside withdrawal (report: illegal under FDA rules) | Packer date; no override on a packer delivery (the owner, Q7: a sale can be overridden, a packer delivery cannot); refuse blank treatments |
| AI-R5, AI-R6, AI-R7 | No nitrogen reading, alert or move-straws task | Tank warms or runs low; semen lost | Tank reading; Today alert (Q11). The owner checks quarterly and may add a sensor; see the caution in "The owner's answers" |
| AI-R8, AI-R20 | GnRH billed but not a protocol step | Money owed either way | GnRH step; bill from the log (Q10) |
| CATTLE-R5, AI-R10 | Pregnancy-check days disagree with extension sources | Bred cow read open is sold or rebred | The vet confirms the days for ultrasound and palpation, the lab for a blood test; early warning (Q6) |
| POULTRY-R12, POULTRY-R28 | No flock medicine withdrawal; medicated feed unflagged | Eggs eaten, given away or sold inside a withdrawal | Medicine entry; egg-sale check (Q9) |
| POULTRY-R2, R13, R14 | Cracked eggs count as good; no reminder to check a market's permit | Cracked eggs reach the kitchen; eggs sold at a market that wants a permit | Condition counts: cracked eggs left out of kitchen stock, dirty eggs counted (the owner); a reminder to check the market's permit (Q21) |
| POULTRY-R10, POULTRY-R27 | No brooder log; no freeze alert for coop water | Chicks chilled or overheated; birds short of water | Daily brooder reading; freeze chore |
| GARDEN-R7, GARDEN-R19 | No pre-harvest interval on sprays or manure | Produce picked or sold inside an interval | Interval per product; harvest-date warning (Q17) |
| GARDEN-R8, GARDEN-R9 | Jars not linked to altitude process time; no Texas low-acid rule | Under-processed low-acid food; unlawful sale | Process-time link; sale warning (Q3, Q17) |
| PETS-R2, PETS-R25 | No microchip or rabies tag; no rabies age line | Unmatched pet; young dog or cat unvaccinated by 4 months (Tex. Health & Safety Code 826.021) | Microchip and rabies tag fields, license optional (no dog here is licensed); "first shot due by 4 months" (Q13) |
| PETS-R12, PETS-R13, PETS-R14 | Poison number missing from the sitter link; pet page numbers not tap-to-call; no after-hours line | Slow call in a poisoning or vet emergency | Poison line once verified; tap-to-call on the pet page; after-hours field (Q14) |
| PETS-R9, PETS-R10, PETS-R26 | No parasite or heartworm type; no sitter emergency limit | Missed doses; sitter spends with no limit (limit is expert judgment, unverified) | Two types in the health list; owner sets limit (Q15) |
| EQUIP-R6, EQUIP-R7 | Blank hours reset the interval to zero; overdue rule hidden | Machine runs past service; engine damage | Require hours; calendar shows earlier due date |
| EQUIP-R2, EQUIP-R8, EQUIP-R13 | No maintenance reminder sender; registration and insurance expiry not stored | Missed service; lapsed registration or insurance | Daily reminder through ntfy; expiry rows with 30-day warning (Q4, Q20) |
| EQUIP-R15, EQUIP-R26, EQUIP-R29 | No pre-use checklist; chute unchecked; no ROPS record | Injury from rollover, PTO or chute | Pre-use checklist; ROPS (tractor rollover frame) flag (unverified) |
| EQUIP-R28 | No fuel-storage flag | Spill-plan duty missed above 1,320 gallons aboveground (EPA summary; applicability to confirm) | Record tank sizes; flag after Q20 |
| SHOW-R1, SHOW-R2, SHOW-R12 | No entry deadline, fee or show reminders; sale records only "went home" | Missed entry; sale closed without a price | Deadline and fee fields; sale dialog (Q23) |

AI-R22 is Have, but the US Lutalyse meat withdrawal is unconfirmed; show "check the label" until it is read (Q8).

## 11. Build order

Sizes follow the audit: S under half a day, M about a day, L several days. Audit groups 1 to 7 are done.

### Now

| Step | Requirement IDs | Who | Size | Depends on |
|---|---|---|---|---|
| 1. Built 2026-12-11. Reminder engine: one due list for Today, the calendar, the barn chores board and ntfy (one topic per kind of person), sent by an hourly job (`/api/cron/reminders`); nitrogen readings and alerts on the Tank tab; registration and insurance dates on a machine. A phone hears nothing until `OWNER_NTFY_TOPIC` is set on the site, and a low tank is flagged only once the minimum depth is entered in Settings, Watch list. | EQUIP-R8, R13; SHOW-R2; GARDEN-R5; AI-R5, R6, R7 | Both | L | none (Q4, Q11 answered: the nitrogen check is quarterly) |
| 1a. Built 2026-12-11 (`/breeder/groups`). His link sets up a breeding group: name and start day, then each owner with head count, protocol and notes (the owner's request, 2026-12-10). | AI-R18; spec 4.3 widened for his link | B | M | none |
| 1b. Built 2026-12-11. His Simple view on the link and barn board: breeding, feed inventory, and the sitter's list when he housesits. The saved Simple/Full setting. As built: his link page (`/breeder`) shows what needs him (tank rows, withdrawals), the breeding, feed on hand with a Count button, the house list on any day a trip says somebody is away, and Tank, Groups and Office at the foot. The barn feed room shows what is on hand, reading only. The setting is saved per person on each device (Settings, Display on this device): Simple sends Today to this view, and Full app on the view switches back. | His one simple view (section 1); no requirement ID | B | M | none (Q1 answered) |
| 2. Built 2026-12-11. Legal flags on the animal: official ID and papers; withdrawal at sale, packer, show sale, egg sale, feed. As built (spec decisions 89 to 92): a packer delivery inside a withdrawal is refused with no override, and a treatment keeps its product, lot and dose; official ID sits on the animal and Today says which cattle have none; travel papers sit on the animal, and a show or sale in another state says what she is short of (it warns, never blocks); a flock keeps the medicine it was given and a feed can be marked medicated, both hold the flock's eggs under the one withdrawal rule, eggs sold or given away on a held day need the one override with a reason, and the day the eggs clear is on the calendar, Today and the notices. Not built: scan upload of a paper, the state a customer's cattle come from at intake, a hold on eggs sent to the kitchen, a warning in the feeding-plan editor. | CATTLE-R6, R7, R8, R9, R26, R31; AI-R23; SHOW-R6, R7, R23; POULTRY-R12, R28 | Both | L | none (Q2, Q7, Q9, Q19 answered: no override at the packer) |
| 2a. Built 2026-12-11. Twins and flush records: two calves on one calving; a flush with its embryos (the owner: "yes, now"). As built (spec decision 93): twins are a second calf on the one calving, each live calf its own animal with its own tag, and a calf born dead keeps its sex; a second calf can be added to a calving later; a flush is a record with its embryos and where each went, on a Flushes tab of the Breeding screen; an embryo put in a cow on file is recorded on her ET breeding and read back by the flush; an ET calf's papers name the donor as its dam; each embryo keeps the number it was added with; a customer's cow is offered no herd tag for her calf; a calf left off its calving by a save that stopped part way is found again and marked, not added twice. Not built: triplets, embryo grade and stage, straws taken off the tank for a flush, embryo transfer in a customer's breeding group. | CATTLE-R3; flush and embryo records (cattle full report, section 8, item 7; no requirement ID yet) | Both | M | none |
| 3. Built 2026-12-11. Money closes: GnRH step, invoice lines from the log, sale closes the bill. As built (spec decision 94): GnRH is a step on day 0 with the CIDR, one tap ticks both, and the bill counts a Cystorelin for each GnRH ticked and each A.I.; a CIDR-in tick from before 2027 stands for the shot given with it; a group's draft also carries what the health log says the owner's cows were given here and a Blood sample for each pregnancy test by blood, each flagged to check; a calf leaves the program by going home or, a customer's calf, by being sold, with the price, the buyer, her last weight and the withdrawal she was sold under (a sale inside one needs a reason); the day she left can be a past day, the bill stops on it and is called final, and her owner sees Sold, the day and the price. Not built: the show entry fee and who pays it, the final weight on the owner's page (both still open), an eartag charge, feed and hauling on a group's bill; one of ours is sold on the cattle Sales screen (her program page then reads "Off the program", not "Went home"); the program's screens still say "she" of every calf, steers too. | AI-R8, AI-R20; SHOW-R12 | Both | M | none (Q10, Q23 answered; who pays a show fee is still open) |
| 4. Built 2026-12-12. Pet identity and emergency data: microchip and rabies tag (no dog is licensed, so no license reminder), poison and tap-to-call numbers, sitter limit. Reptiles are pets too. As built (spec decision 95): a dog or a cat holds a microchip, a rabies tag and an optional license number, a reptile a microchip, each with the day it was read off the animal, behind "Feeding, microchip and details" on its page; a Rabies line says the last shot on file with the tag number, or for one under four months with none the day the first shot is due by (Texas Health and Safety Code 826.021), on the pet's page and under the pet on the sitter's page, the kiosk guide, the printed guide and the board (a vaccination on file with no product is said as that, not as none); the ASPCA animal poison line, (888) 426-4435, closes "Who to ring" on all of them whenever a pet is on the guide and is on every pet's page, with no fee printed; vet and emergency numbers read (940) 555-0142 and dial when tapped, and the pet page lists each of the vet's numbers with its label, so an after-hours number is a second phone on the vet's contact; the owner may set an emergency vet limit on the guide, and only then does every form of it say what a sitter may spend without ringing first. Not built: a microchip registry or a lookup, a license reminder (by the owner's ruling), an "overdue" flag on a grown pet with no rabies shot on file (it says none on file and stops), a vet chosen per pet (every pet shows the first contact tagged vet), and the microchip number on the sitter's page. Every Call and Text link in the app now reads the phone box one way (audit C15, done). | PETS-R2, R12, R13, R25, R26 | Both | M | none (Q13–Q15 answered) |
| 5. Built 2026-12-12. His breeding sheet, one per owner: a photo of the filled sheet loads into the group; a blank one prints in his layout (group details on top, a row per cow for what was done) if he wants it. The other sheets (chute, sale packet, pet card, machine, show day) only when asked for. No coop sheet and no garden sheet. As built (spec decision 96): each owner's card in a group, and the farm's own cows there, has a Breeding sheet block; "Add sheet photo" keeps the photo on that owner's drop-off (on the group for ours), where it opens to be read, opens full size and is deleted with Undo; under it every cow bred in the group is listed with her bull, and "Enter the bull" opens the bull picker with the photo at the top of the same panel (it zooms), where a straw is picked or the bull is typed as the sheet has him; the tank follows the record (the straw named is drawn, the one replaced is put back, and a count that could not be saved is said as a warning); a blank sheet prints from `/admin/cattle/group/sheet`, one per owner on a landscape page, with the group's details on top, a row per cow with what tells her apart, a column per protocol step with its day ("at home" where the owner does it), then Heat seen, Bred, Bull and Notes, blank rows for head not yet named and two spare (a dozen cows fit a page; a longer herd runs onto the next with the column heads repeated); a group named in the address that is not on this device prints nothing; one template (`PrintSheet`, X-R4) stamps when it was made and when the device last synced. Not built: reading the photo by machine, his own layout line for line (until a photo of his sheet is seen), a photo from his link, a caption on a sheet photo, the owner's name on a sheet's second page, and the other sheets, which wait until asked for. | AI-R17 first; then, only if asked for, CATTLE-R17, R18; PETS-R14, R15; EQUIP-R22; SHOW-R17 | B | M, then L | none (Q5 answered) |
| 6. Built 2026-12-12. Food and machine records: egg condition (cracked eggs out of kitchen stock, dirty eggs in), spray and manure intervals, the low-acid canning link, hour rules. As built (spec decision 97): an egg collection takes cracked and dirty counts under the same fold as the breakdown and the note; cracked eggs are left out of the basket and the kitchen count, dirty eggs count; eggs sold or given may be marked graded and washed; a care entry takes a rate and pre-harvest days, typed from the label, and says the day harvest is allowed from; "Spread manure" is an action; an entry on a bed holds everything in it, an entry on a planting holds that planting, and the latest day wins; the harvest form warns inside an interval and still saves; a bed's page lists "Wait to pick" rows with a Held chip, does not call a held crop ready, and offers "Spray or manure"; a preserved batch takes a lot and, when canned, a low-acid mark that shows the two extension links; the service form fills in the meter only for work done today and says what a blank does; the fleet list names the overdue job first. Not built: condition on the kiosk's egg board (count only), a wash log, grade sizes, POULTRY-R14 (not asked for), a product shelf with intervals (step 16), the farm's altitude or any process time, and a first-service rule that counts from the machine's hours in place of zero. | POULTRY-R2, R13; GARDEN-R7, R8, R19; EQUIP-R6, R7 (POULTRY-R14, a Could row, only if wanted) | Both | M | none (Q3, Q17, Q21 answered) |
| 6a. Built 2026-12-12. Meat-bird batch: chick order, dates, the processor, counts, live and dressed weight (the owner: in this phase; assume a processor). As built (spec decision 98): Meat birds on the Chickens strip keeps one record a batch, written at the order, the arrival and the return from the processor, with only the name and the count required; the processor is picked from People tagged Processor; entering the count processed finishes the batch; the yield and the cost of a bird, a dressed pound and a live pound are worked out and never stored; with a processing day in, the form works back the day the chicks have to be here, the day they leave the brooder and the feed to order (8 weeks, 2 weeks and 15 lb a bird, Penn State Extension's figures, linked), and "Use these days" fills the blank days still ahead, and only where the days stay in order; the list shows what is not finished above what is, with the week a batch is in or "Past its day"; the batch's days are rows on the calendar. Not built: a notice or a Today row for the processing day; weekly weights, feed fed, pen moves and the brooder temperature log (POULTRY-R10); a check of the feed figure against the feeding plans; feed withdrawal and on-farm processing rules; a link to a flock; a lead time for the chick order. | POULTRY-R15, R16, R17 | A | M | none (Q29 answered) |
| 7. Built 2026-12-12. Barn writes for the old hand: no login and no PIN on the barn tablet (the owner, 2026-12-10; replaces the PIN rule of spec 4.4), Undo on one-tap writes, a confirm step on a death or a delete, 44 px targets, forms with no more than five choices (CATTLE-R29). Dad's link is not read-only: see step 1a. As built (spec decision 99): the PIN is gone from the barn tablet, from Settings and from the confirm dialog, and unpairing from the tablet is one confirm; every one-tap write answers with an Undo that stays ten seconds, on the barn screens (chores, the feed room, the barn day), the owner's screens (ticks, a calf's steps, notes and shows, headcounts, eggs, plantings, breedings planned, group check-ins) and Dad's link (a heat, a breeding with its straw, a bull plan, a count, a tank reading, a board line); a run of ticks is one toast; on Dad's link the farm checks an Undo and allows it for ten minutes; a death is asked about once, in place, before it saves, for cattle and pets; a customer types a cow's tag or color to take her off their list; nothing on a barn screen or Dad's link is under 16 px, by one rule in the theme, with the small tag on a face the one exception, and nothing anywhere under 12 px; on Dad's breeding page a button waits only on its own write, a write's answer closes only the sheet it came from, a later read that fails keeps what was on the screen under a line that says so, and a second tap on Save or on the pairing form writes nothing; a toast closed by a tap no longer leaves the one beside it up for good; a pet's medicine is logged from Today in one tap with the product from last time, and a reminder leaves when the next dose is logged, a few days early included, though not on a record nearer the last dose than the due day; a pen or a step un-ticked on another screen reads so on the feed room and the barn day; Dad's three pages link to each other; a test holds the old hand's fixed lists to five. Not built: Undo on a tank scale's "Filled", on attaching a flock photo and on reviewed forms saved with their own button; a 44 px check of every owner screen. | AI-R18 (audit G4), AI-R30, CATTLE-R29, R30, PETS-R7, POULTRY-R20, SHOW-R19; audit C5, C6, D1 | B | M | none (Q32 answered) |
| 8. Built 2026-12-12. Offline and words: every screen opens offline and says so; empty states; one name per page. As built (spec decisions 100 and 101): barn taps with no signal are kept on the screen and sent later, every barn board and the breeder's pages open with no signal, and each says "as of" when offline; one name per page and one copy of each link; the empty state owns the add button; the feed shed's three verbs, Goal and Step, Pedigree, Rest and Graze for pastures, list tools from six rows; waiting screens keep their space and say when the device cannot read; eleven empty states link to where the fix is; 62 buttons that are off say why, on hover, to a screen reader and after a tap. Not built: a button off only while saving gives no reason; the `/admin/cattle/ancestors` address stays; the hay panel's "Used" stays as a fourth verb; the six-row rule is browser-checked on short lists only. | PETS-R24; GARDEN-R14, R23, R24; POULTRY-R22; CATTLE-R21; EQUIP-R20, R21; AI-R25; audit J1, J2, C10, C11, C19 | Both | M | none |
| 9. Built 2026-12-12. Heat and catch list from one source; tank screen with search; pregnancy window; one-tap cull. As built (spec decision 102): the tank lists two lines a sire with a search, on the admin tank and his tank sheet; the farm sets the vet's check method and each method's day, an early check is flagged; an open cow goes to the re-breed or cull list in one tap and the choice is kept; Business says the steps and pick-ups due beside the cows to breed. Not built: the catch list on his link (his view is the cows to breed only), and Q6's days stay the defaults until the vet's are known. | AI-R1, R2, R4 (audit B11), R10; CATTLE-R5, R14 | Both | M | Q6 (the day for each method) |
| 10. Built 2026-12-12. Weights when there is one: no weigh-in day (the farm has no scale), gain per day once two weights exist, both adjusted weights labeled. As built (spec decision 103): the adjusted 205-day weight beside the unadjusted one from 160 to 250 days, its dam found from her profile or her calving; the calf page shows her weights with Add a weight. Not built: sex adjustments beyond the age-of-dam table, and a breed association's own factors. | SHOW-R4, R5; CATTLE-R10 | Both | S-M | none |
| 11. Built 2026-12-12. Show entries, typed in by hand: deadline, fee, class, results, box checklist. As built (spec decision 104): each entry takes when entries close, the fee, her class and who enters her, then the placing out of how many, the premium and what the judge said; the show box is a packing list ticked as it goes in, starting from the farm's list, with lines added and taken off. Not built: a reminder before entries close, and the box counted against supplies on the shelf. | SHOW-R1, R10, R11 | Both | M | none (Q23, Q28 answered) |
| 12. Built 2026-12-12. Flock basics: purpose, arrival, moved and processed reasons, feed switch, brooder log. As built (spec decision 105): a flock says what it is kept for, the day it came, where from, the chicks in the box and the dead on arrival; birds moved to another flock are counted in there, and deleting a flock takes both sides of a move; the layer feed day is on her due list, the calendar and the kiosk until marked done; the brooder log shows the guide for weeks one to four and never flags a reading. Not built: a brooder log for a meat batch, and the guide past week four until the source is read. | POULTRY-R1, R5, R9, R10, R11 | Both | M | Now 2 |
| 13. Built 2026-12-13. Pet day: parasite and heartworm types, vaccine certificate photo, pets in Log, dead-pet chores end. As built (spec decision 106): worming says what it is against and a check-up can carry the heartworm test; the dog's page warns on a test over a year old or a lapsed heartworm dose; a vaccination keeps its certificate photo; the Log's treatment asks no withdrawal for pets; a death offers to end the animal's chores and feedings with Undo. Not built: the printed cards (PETS-R14, R15), and the worming kind on the Log's treatment form. | PETS-R3, R8, R9, R10, R16 | Both | S-M | none |

### The look, beside the steps above

The look was settled on 2026-12-11 ("The look, settled 2026-12-11"). Its stages run beside the Now steps: one look stage, then the next build step. No stage is done until the non-cattle screens it names have it.

| Stage | Covers | Size |
|---|---|---|
| K1. Built 2026-12-11. The frame: a navy bar across the top with Ask one tap away, four tabs at the bottom (Today, Animals, Places, Log), and ear tags shaped like real cattle tags wherever a tag is drawn. As built: the Farm room is named Places; on a phone, Business, Settings and Share are in the More menu on the bar. | Every screen: cattle, breeding, shows, coop, garden, pets, machines, house | L |
| K2. Built 2026-12-11. Today: left and done in one line, the next seven days across the top, a small plan with a red mark where something is late, jobs under the place they happen, yesterday's leftover first in red, finished jobs folded into one gray line, the rest of the week under today. As built: a job with no one place is under "Around the farm"; late chores are in the red job list and no longer rows in Needs you; a late chore finished today stays on today's sheet, ticked; the week list leaves out chores that come round every day; the small plan opens the map until K4 gives the plan its own tab. | Jobs of every kind: cattle, coop, garden, pets, machines, house | L |
| K3. Built 2026-12-11. Animals: the species switch, a search box that is always showing, three filter buttons, ear tags grouped by where the animals are, our herd as a grid with the name first, customers' cattle in the owner's color. As built: the switch is one row of cells with a count each (Cattle, Horses, Chickens, Pets, All) on every animal page, in place of the title menu and the herd cards; dogs, cats and reptiles share the Pets cell and are spelled out on a pet page; the cattle page opens on All as ear tags by place, with Ours and Customers' beside it, and List and Papers as the other views (under the herd on a phone); an owner's color is worked out from the owner's record, since a person has no color on file yet, and is a band with the last name under the tag, which keeps its own color; the strip on a tag is for a withdrawal, a handling warning, a calving due or an animal that has left; Treat, Weigh, Move and Heat and the glance sit under the herd; a pasture with nobody on it is not listed here (K4's plan shows it). | Cattle, flocks, pets | L |
| K4. Built 2026-12-11. Places: the plan on its own tab with a head count on every pasture and pen; a place page with its jobs first, who is there now, one log for everyone and what happened lately. As built: tapping a place on the plan opens its jobs, its animals as ear tags and its log button under the plan, and the place picked is kept in the address so Back returns to it; under the plan every place is a line (areas with their pens, a barn with its stalls set in, places away last), with its count or Empty, what is late or to do, and a handling level of 3 or more; a 0 or a name is left off the plan where small pens crowd; machines are listed on Places with a down or overdue one first, since a machine has no place on file, and the shop is whichever building is named so; a coop's one log is Collect eggs; an empty place offers Move animals in, with the place already picked in the Log; Lately here shows moves, pasture care, each finished job once and the last egg count; stock counts by the head, poultry by the bird, pets not at all, and a cow counts once, in her pasture; Today's small plan opens Places and Today's Around the place fold is gone (its counts and handling levels are here). | Pastures, pens, coops, garden beds, the shop and the machines | L |
| K5. Built 2026-12-11 (a cow, a horse, a pet, a flock, a machine and a garden bed). As built: no pen and boarding are not news, and a customer's animal says whose it is under its name; a handling level of 4 or 5 is the chip by the name; the details are chips under the story, closed until tapped (Pedigree, Registrations, Genetics, Money, Details, Weights, Breeding, Photos); the buttons answer "What happened?", five and More; Edit sits in the navy block; a horse leads with Farrier, a pet with the care due next, a flock with Eggs collected, a machine with Meter read (Serviced when a service is overdue); the machine page's tabs became chips; a garden bed has a page of its own, where Watered, Weeded and Fed are one tap each with Undo, Planted and Picked open their forms, and Picked leads once something is ripe; each page paints once, after every read from the device has answered. One animal: the name and the big news in one navy block, her story in sentences, where she is with Move her, what's coming above her history, six buttons with the likely one first, the history as a line, and her details (pedigree, genetics, registrations) one tap away. | A cow first (CATTLE-R32); then a flock, a pet, a garden bed and a machine take the same shape | L |
| K6. Built 2026-12-11. As built: Ask is the search box grown up, one sheet for a question, a search or a line that says what happened; six questions to tap (late, due to calve, on withdrawal, eggs this week, ready to pick, needs service) and "Where is" anyone; the answers are worked out on the device from its own records, with no AI service, so they come back with no signal; a line that says what happened opens the Log's last step filled in (Check and save), and Ask saves nothing itself; a line it cannot read is a search; no entry is offered over an open Log (spec decision 86). Ask: slides up over any screen, a few questions to tap, one box to ask or to say what happened, the entry shown before it is saved, answers that link to the animal. | Every screen | L |
| K7. Built 2026-12-11. The other surfaces take the look. As built: the helper's page (`/sitter`) gets the navy bar with the farm's mark, the guide's title and the day on one line, left, late and done in one line, finished jobs folded into one gray line, a ticked row that stays where it was, no clock times on jobs, and slab headings. The barn screens, the breeder's page and the customer portal already had the navy bar and needed nothing; the barn screens and the breeder's page keep the condensed face (spec decision 32). | Helper's page, barn screens, breeder's page, customer portal | S |

### Next

| Step | Requirement IDs | Who | Size | Depends on |
|---|---|---|---|---|
| 14. Built 2026-12-13. Garden day, all year: harvest units, one-tap picking, one seed count, sitter garden section. Her screens only; he does not keep the garden. As built (spec decision 107): dozen, pint, gallon and bushel join the harvest units; Garden Today has a Picking list, two taps and Undo; the seed box shows each plant once with one amount; the care guide has a Garden section everywhere it is read. No migration. | GARDEN-R1, R2, R17, R22 | A | M | none (Q32 answered) |
| 15. Built 2026-12-13. Equipment day: two-tap meter entry, breakdown record, pre-use checklist, chute as machine, machine attachments. | EQUIP-R2, R4, R15, R16, R17, R26 | Both | L | none (Q30 answered: whoever fills a machine reads its meter) |
| 16. Built 2026-12-13. One shelf for sprays and engine parts, with intervals and reorder. | EQUIP-R9, R10; GARDEN-R7 | Both | M | Now 6 (Q17, Q30 answered) |

### Later

| Step | Requirement IDs | Who | Size | Depends on |
|---|---|---|---|---|
| L1. Export engine: one CSV per report. | AI-R28; CATTLE-R26; GARDEN-R26; EQUIP-R23; POULTRY-R25; PETS-R20 | Both | M | none |
| L2. Garden history and egg lay rate: yield per bed, copy last season, germination, soil test; point of lay. | GARDEN-R11, R12, R13, R18, R21, R25; POULTRY-R6, R7 | A | L | none |
| L3. Customer side: request a show; portal fixes. | SHOW-R3; audit H2, H3, H4, I2, A12 | Both | L | none (Q23 answered) |
| L4. Depth: pet weights, vet totals, calf ration, DNA dates. Twins moved to step 2a; per-group protocol timing is not needed (batches on the 12-hour rule). | PETS-R11, R18; SHOW-R8, R13 | Both | M | none (Q12, Q24, Q29 answered) |
| L5. Could items: read-only share link, garden kiosk tile, lending, tires, fuel source. | POULTRY-R23; GARDEN-R16, R28; EQUIP-R11, R14, R18, R28 | Both | S-M | none (Q20, Q29 answered) |

### Not now

- **Wait:** text messages to family (PETS-R6, SHOW-R18, EQUIP-R8): reminders go out through ntfy (Q4), and a text to the breeder only for something that cannot wait; herd-book photo import (CATTLE-R25); the chute sheet and sale packet (the owner: "maybe"); euthanasia, carcass, controlled-drug, pet travel and bite rules (PETS sections 1 and 8), which are not checked against a source.
- **Refuse:** messages to customers without a tap (AI-R16, CATTLE-R23; decision 2026-12-07); parsing "12 eggs, 1 dirty" from a text, since a wrong parse writes a wrong count; depreciation and holding-period tax rules until the tax preparer answers (Q25); egg-wash, light-hour and brooder ranges as rules until sourced (Q21; POULTRY-R10); a printed garden sheet and a coop sheet (the owner: "no", and he does not handle poultry). (Barn tablet writes without a PIN were refused here; the owner has since chosen no login and no PIN on the tablet, build step 7.)

## 12. Questions for the owner

32 questions after merging. The top five are the questions that unblock the most work. **All 32 were answered on 2026-12-10**: the top five first, then the rest through each chapter's list. The owner's words, and what each answer changes, are in "The owner's answers" near the top. The Default column below is what this document proposed before the answer.

### Top five (answered 2026-12-10)

| # | Question | Why | Default | Unblocks |
|---|---|---|---|---|
| 1 | One view per person, chosen by link or device, or a saved Simple/Full setting? (all seven) | Shapes every old-hand screen; reports split 5 to 2. | Link or device decides; a More control reaches the full view. No saved setting yet. **Answered: a saved Simple/Full setting.** | Now 7 (and the old-hand screens it shapes) |
| 2 | Does any animal cross a state line? Which are intact and over 18 months? (CATTLE, AI, SHOW) | Sets official tags, CVIs and tests. | Official eartag for all; flag intact animals over 18 months without one; record destination state. **Answered: yes, animals cross a state line.** Which are intact and over 18 months is still open. | CATTLE-R8, R9, R31; AI-R23; SHOW-R7, R23 |
| 23 | Who enters customer show entries and pays the fee? Does the calf's owner see the sale price and final weight? (SHOW) | Sets the portal flow and the bill. | The calf's owner requests; the farm enters and pays; the calf's owner sees price and final weight. **Answered: the farm or the owner enters; the owner sees the sale price.** Who pays the fee is still open. | SHOW-R1, R3, R12 |
| 4 | Which reminder channel, and who gets it? (PETS, EQUIP, AI, SHOW) | No text channel exists. | Email, web push and the Today card now; both channels are built, and the spec's "push later" is out of date. Text only after a provider is chosen. Sitter gets none. **Answered: ntfy, one topic per kind of person, open to anyone on the farm.** | Now 1; PETS-R6; SHOW-R18 |
| 5 | Which of the five printed sheets (barn day, coop, garden week, machine, pet cards), from one layout? (CATTLE, POULTRY, GARDEN, EQUIP, PETS) | One layout is the largest shared build. | Yes: all five; 16 pt sheets, 14 pt pet cards; printed from the last synced copy. **Answered: only his own breeding sheet, one per owner; filled sheets are photographed and loaded. The garden and coop sheets are not wanted; the rest wait until asked for.** | Now 5; nine print rows |

### Compliance and records

| # | Question | Why | Default | Unblocks |
|---|---|---|---|---|
| 3 | Which products leave the farm for money or as gifts? (POULTRY, GARDEN) | Decides sales, grade and license warnings. | Ungraded eggs from a personal flock; produce and jars given away until sales are real. **Answered: eggs are mostly gifted and may be sold ungraded at a farmers market; produce is mostly given away and some may be sold. Whether a market sale needs a permit is not confirmed.** | POULTRY-R13, R14; GARDEN-R9 |
| 6 | Which pregnancy-check method and day does the vet use? (CATTLE) | A wrong day reads cows wrong. | Ultrasound about 30 days, palpation 40 to 45; vet's day wins. **Answered: three methods (blood test, ultrasound, palpation).** The day for each is still open. | CATTLE-R5; AI-R10 |
| 7 | The packer already blocks a delivery under withdrawal, with the sale's override. Keep an override for packer deliveries? (CATTLE) | Slaughter inside withdrawal is illegal (FDA, per report). | No override at the packer; owner to confirm. **Answered: no override at the packer.** | CATTLE-R6; SHOW-R6 |
| 8 | Which Lutalyse withdrawal number applies to US meat? (AI) | Only UK and Australian labels found. | "Check the label" until the US label is read. Look up first. **Answered: the default.** | AI-R22 |
| 9 | Does a flock need a withdrawal record, and is medicated feed flagged? (POULTRY) | Egg sales depend on it. | Yes, both. One withdrawal rule and calendar for cattle, flock and pets, owned by the cattle module. **Answered: yes, both; one shared rule and calendar.** | POULTRY-R12, R28 |
| 10 | Is GnRH a step at CIDR in, as billed? (AI) | Billing and catch list disagree. | Yes. **Answered: yes (the default protocol).** | AI-R8, AI-R20 |
| 11 | Liquid nitrogen minimum and check interval? (AI) | Sets the alert; 6-inch figure unverified. | Check every 3 days in heat season, weekly otherwise. Alert when the level is below the higher of 6 inches and the maker's minimum. Look up first. **Answered: checked quarterly; a sensor may come later. The minimum level was not given: the maker's number for this tank wins. The chapter's sources say weekly to every few days, so the tank's holding time should be on record.** | AI-R5, R6, R7 |
| 12 | Breed at the batch time, or as soon as seen? (AI) | Beef 12-hour rule unverified. | Keep batch time; "as soon as seen" per group. **Answered: batches, about 12 hours after heat is seen. No per-group "as soon as seen".** | AI-R14 |
| 13 | Which pet identity fields; are barn cats and working dogs pets? (PETS) | Sets the pet record. | Microchip, license, rabies tag, optional. Cats by colony count; dogs by working flag; zone per the owner's ruling on spec 5.8. **Answered: the default. No dog is licensed, so no license reminder. Reptiles are pets too (a gecko now, snakes likely).** | PETS-R2, R19 |
| 14 | Confirm the poison-center number and fee on the official page; print it? (PETS) | Fee sources conflict ($95, $65). | Print the number once confirmed; no fee unless verified. **Answered: the default.** | PETS-R12, R14 |
| 15 | Do a dead pet's chores end? What may the sitter see, and is there a spending limit? (PETS) | The sitter acts on pet records. | Chores end, offered on the confirm sheet. Sitter sees meds, due dates, feeding, emergency numbers. Limit only if owner sets one. **Answered: the default.** | PETS-R16, R12, R26 |
| 16 | Who may write treatments, and who sees withdrawal details? (CATTLE) | Customers must not see others' animals. | Anyone at the farm writes; customers see their own animals only. **Answered: the default.** | CATTLE-R6, R26 |
| 17 | Sprays, fertilizer or manure on food beds? Low-acid canning? (GARDEN) | Sets pre-harvest and process rules. | Log each product's label interval; warn, do not block. Link canning to extension process times. **Answered: yes to sprays and manure; yes to low-acid canning. The defaults stand.** | GARDEN-R7, R8, R19 |
| 18 | Frost dates: zone table or own? Keep the 3-year rotation and 36 °F defaults? (GARDEN) | Drives every planting window. | Zone table now (8b: 3/15, 11/20, unverified); own dates after a season. Keep both defaults. **Answered: the zone table; keep both defaults. The owner expects to garden in every season.** | GARDEN-R4, R6 |
| 19 | Which vaccines and tests must an animal have before it travels? (SHOW) | Sets the health paper. | The vet's list, stored once per farm. **Answered: the default. The owner does not expect to quarantine new show cattle.** | SHOW-R7, R23; CATTLE-R31 |
| 20 | Fuel above 1,320 gallons aboveground? Which vehicles and trailers are farm-registered? (EQUIP) | Decides SPCC duty and expiry rows; TxDMV status needed first. | Assume no fuel duty; record tank sizes. List each vehicle's registration date. **Answered: the default.** | EQUIP-R28, R13 |
| 21 | State egg-wash and light rules? Keep cracked and dirty eggs out of kitchen stock? (POULTRY) | Wash and light rules are unverified; stock is food. | No rules until a state source confirms. Look up first. Exclude cracked and dirty eggs. **Answered: cracked eggs are kept out of kitchen stock; dirty eggs are not. Wash and light rules: the default.** | POULTRY-R2, R13 |
| 22 | Show adjusted weights for sale or the registry? (CATTLE) | Buyers may ask. | Show both, labeled; adjusted only for ages 160 to 250 days. **Answered: show both.** | CATTLE-R10 |

### Money

| # | Question | Why | Default | Unblocks |
|---|---|---|---|---|
| 24 | Are pet vet costs household or farm? Is the straw storage charge shown before buying? (PETS, AI) | Keeps the farm ledger clean. | Pet costs household; storage rate kept and shown first. **Answered: the default for both.** | PETS-R18; AI-R21 |
| 25 | Who names the depreciation class and holding period? (EQUIP, CATTLE) | Sources disagree. | Record price and dates; the tax preparer names the rule. Look up first. **Answered: yes, track the holding period: the app keeps the dates and shows how long an animal was held. The tax preparer still names the rule and the depreciation class.** | None |
| 26 | Do barn-day ticks feed the owner's bill? (SHOW) | Ticks are internal. | No. The bill counts days only. **Answered: the default.** | SHOW-R14 (kept) |

### People, devices and scope

| # | Question | Why | Default | Unblocks |
|---|---|---|---|---|
| 27 | Who enters phone-call counts, and are they marked "entered by phone"? (POULTRY, GARDEN, AI) | Keeps who-entered-what honest. | Owner or member enters with a note; the other adult enters preserving and pantry. **Answered: the default. The garden record is hers, not the old hand's.** | GARDEN-R27 |
| 28 | Weigh-in day and scale; which shows and associations; results by calf or by class? (SHOW) | Sets the weigh step and entry records. | Weekly, Friday, barn scale, pounds to one decimal; one entry per show per calf. **Answered: no scale, so no weigh-in day; a weight is optional. Shows are mostly found and typed in by hand. One entry per show per calf.** | SHOW-R1, R4, R5, R9, R11 |
| 29 | Which later items are in scope? (POULTRY, CATTLE, EQUIP) | Each adds a record set. | Meat birds and twins later; lending as a simple out-and-in record; family only. **Answered: the meat-bird batch is in this phase (assume a processor); twins and flush records now; lending as the default; family only.** | POULTRY-R15 to R17; CATTLE-R3; EQUIP-R18 |
| 30 | Who reads hour meters, and how often? Engine parts on the shelf? (EQUIP) | Sets meter entry and the shelf. | Owner at each fill, dad in hay season; engine parts as a shelf category. **Answered: whoever fills a machine reads its meter; engine parts go on the shelf.** | EQUIP-R4, R9, R10 |
| 31 | Carrier codes TH, PHA, DS at intake: warn or block? Keep the Hive tag list in Hive? (AI, POULTRY) | Codes affect the herd; decision 74 (2026-12-07) sets the breeding rule. | Warn at intake. Carriers of ours in pairings or breeding are blocked (decision 74). Leave tag readers in Hive. **Answered: all three codes count, a carrier is not allowed in the farm's herd at all (refuse, not warn), and customers' cattle get no carrier fields. Tag readers stay in Hive.** | None (decision 74) |
| 32 | Which pages can Dad, the sitter and the barn tablet see without a login? Does the sitter get garden instructions? (AI, EQUIP, CATTLE, GARDEN) | Sets read-only access and the sitter guide. | Dad sees heat watch, not money. Barn tablet reads without login; writes need the PIN. Sitter gets garden section and frost chore, no reminders. **Answered: Dad sees heat watch, not money, and his link may also set up a breeding group and add its owners. The barn tablet reads and writes with no login and no PIN. The sitter gets the garden section and the frost chore.** | AI-R18; EQUIP-R22; GARDEN-R17 |

## Appendix: what the fact-checkers changed and could not confirm

Three skeptics checked the seven reports: one took cattle, the AI business and showing; one took chickens and pets; one took the garden and equipment. They checked farm facts against extension services, rule books and regulations, and every claim about the app against the code. The full reports beside this file already carry their corrections. This appendix lists the ones that matter most, then everything that is still unconfirmed.

### Corrections that changed a rule or a requirement

| Specialty | First draft said | Corrected to |
|---|---|---|
| AI business | The federal eartag rule was a pending proposal. | In force since 5 November 2024. AI-R23 raised to Must. |
| Showing | Show calves under 18 months were exempt from the eartag rule. | Show cattle are covered at any age. SHOW-R23 added for interstate calves. |
| Cattle | Pregnancy check at 35 days (ultrasound) and 45 days (palpation). | Extension sources say about 30 days after conception for ultrasound and about 40 for a skilled palpator. Whether the count starts at breeding or conception is flagged for the vet. |
| Cattle | A processing record checks withdrawal. | It does not, in processing-record.ts. The Processing tab on the sales screen does check it, with an override (sales-screen.tsx, ProcessingTab, about lines 780 to 800). Sales and packer deliveries both check it (CATTLE-R6). The owner has since ruled that a packer delivery takes no override (2026-12-10). |
| Cattle | Brucellosis calfhood vaccination ages from several states. | Federal 4 to 12 months confirmed. Two unsourced state claims marked unverified. |
| Chickens | Brooder at 90 to 95 °F in week one. | 92 to 95 °F, then about 5 °F lower each week. |
| Chickens | Switch to layer feed at 5 to 10 % or 50 % production. | No source confirmed those triggers. Extension guidance is about 18 to 20 weeks or the first egg. |
| Chickens | Eggs must be stored at 45 °F by federal rule. | FDA's egg rule covers farms with 3,000 or more layers that sell to the table market; USDA's 9 CFR 590.50 exempts producer-packers with 3,000 or fewer. For this flock 45 °F is a food-safety default, not a legal duty. |
| Chickens | The app has no chick starter feed type. | It has starter feed and oyster shell. What is missing is the switch by age. |
| Pets | Start heartworm prevention before 7 months. | Start no later than 8 weeks. A test has no value before 7 months. |
| Pets | Rabies vaccination by 3 months. | Texas law says by 4 months (Health and Safety Code 826.021). Some local rules are stricter. PETS-R25 added. |
| Pets | The sitter page has a "Vet came" button. | That is a proposal, not something the app has. |
| Garden | Dial-gauge canner at about 10.5 psi at sea level. | 11 lb dial or 10 lb weighted up to 1,000 ft; 15 lb weighted above. |
| Garden | One FDA produce exemption test. | Two tests: a $25,000 coverage floor, and a separate qualified exemption under $500,000 with most sales direct to end users. Current adjusted figures not confirmed. |
| Garden | Frost warnings are missing (GARDEN-R5), and the sitter gets nothing from the garden (GARDEN-R17). | Both Partly. Frost already writes a calendar event, an email and a frost-cover chore on the sitter's list. What is missing is a frost line on Today and the kiosk, and an ntfy notice. No print is wanted (the owner). |
| Equipment | Engine oil every 200 to 500 hours. | Makers' schedules found: 50 then 200 hours, 50 then 100, 5 then 100. The manual for each machine governs. |
| Equipment | Texas removed trailer inspection in October 2025. | Removed as unconfirmed. A 2017 law moved the exemption line from 4,500 to 7,500 lb. Current status must be checked before the app states a rule. |
| Equipment | Trailer tires last 5 to 6 years by federal guidance. | There is no fixed federal rule. Automakers say about 6 years, tire makers up to about 10. |
| Equipment | The barn tablet can show machines. | The kiosk has no equipment page. A barn "Machines" view is a new screen. |

The skeptics also corrected about forty code references and requirement statuses (line numbers, a status of Missing that should be Partly, an audit item called fixed that is still open). Those corrections are already in the reports and in the counts in this document.

### Still unconfirmed

Nothing in this list should be built in as a rule until someone reads the source named.

**Cattle, AI business and showing**

- Pregnancy-check days: read from search excerpts of the extension guide, not the guide itself. The vet's day wins. No source was read for a blood test, which the farm also uses; the lab's day wins there.
- Calving-ease score definitions differ by breed association.
- The US meat withdrawal for Lutalyse: only foreign labels were found. Read the US label.
- The 12-hour AM/PM breeding rule for beef, 7-day CO-Synch timing, and the minimum nitrogen depth in inches.
- Tax holding periods for breeding stock (the IRS farm guide was not read).
- State entry rules per destination: sampled, not surveyed. TB test windows for two states came from excerpts.
- Show-calf feeding, gain and halter-breaking figures: sources named but not opened.

**Chickens and pets**

- Brooder ranges and the 16-week stop for medicated chick feed: search snippets only. The feed label controls.
- Texas egg wholesale terms from a 2025 bill: enactment not confirmed.
- Egg-wash water temperature, light hours, molt, pasture density and meat-bird growth figures.
- Withdrawal days for any poultry medicine: label only.
- Texas disease reporting for poultry and the national flock-health program for chick sources: not checked.
- The poison-control fee: third-party sources disagree. The number itself is confirmed.
- Canine core vaccine list and booster intervals: secondary summaries only.
- County rules for dog licenses, bites and rabies quarantine: not checked. No dog here is licensed (the owner), so no license reminder is built.

**Garden and equipment**

- Seed life by crop, germination-test conditions, watering depth per week, soil-test frequency: expert judgment.
- North Texas planting windows and the zone used for frost dates: the source documents were not opened.
- Pre-harvest intervals for sprays, and manure or compost intervals on food beds: product labels and the produce rule were not read.
- The 36 °F and 28 °F frost thresholds are app defaults, not sourced.
- Oil and filter intervals beyond the three makers' pages; air-filter replacement hours; gasoline stabilizer life.
- Texas trailer inspection and farm-trailer registration: current law not read.
- The depreciation class for farm machinery: sources disagree. The tax preparer names it.
- Whether farm safety rules for rollover protection and PTO guards apply to a family farm with no hired help.
- The fuel spill-plan thresholds are confirmed, but a later change to who they apply to was not checked.

### What no report covered

These came up in the fact-check as real duties or risks that none of the seven reports resolved. None is in the requirements.

- Euthanasia and carcass disposal rules, for stock and for pets.
- Controlled-substance medicines and their logs.
- Health certificates for a pet crossing a state line.
- Water testing for irrigation on produce that is sold, and label rules for sold jars.
- Insurance and liability when a machine is lent, and training duties if anyone outside the family runs one.
- Customer vet records in the portal, and withdrawal checks for show calves that go home.
- Trichomoniasis and TB test fields on the cattle record.
- Reptile care. The farm keeps a gecko and expects snakes (the owner, 2026-12-10); the record holds what the owner types.
- How long this nitrogen tank holds between fills. The owner checks it quarterly; the reports' sources say weekly to every few days.
