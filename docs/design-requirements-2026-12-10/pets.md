# Household pets (dogs and cats, farm dogs and barn cats): processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: reptiles are in scope (a gecko now, snakes likely); no dog is licensed; reminders go out through ntfy; printed cards wait until asked for.

Scope: the dogs and cats of one family farm. Reptiles exist in the app (spec 5.8, `packages/modules/pets/src/domain/pet.ts:38`) and are out of scope except where they share screens. Horses, cattle and poultry are out of scope.

Evidence labels: "app" means a file path is cited. "Source" means a URL is cited. "Expert judgment, unverified" means I did not check it against a source.

## 1. The work itself

### Who lives where

- House dogs and cats go where the family goes. The spec says a pet has no zone and no pen (`docs/galaxy-farm-spec.md` 5.8; `packages/modules/pets/src/domain/pet.ts:52-78`).
- Scope check (checked): the doc comment in `packages/modules/pets/src/domain/pet.ts` lines 15-17 and spec §5.8's first line say dogs and cats, but `PET_SPECIES` at `pet.ts:38` is `dog | cat | reptile`, and spec §5.8's bold Pet entry also says `dog | cat | reptile`. The spec is internally inconsistent on reptiles; this report keeps reptiles out of scope.
- Farm dogs (guardian or working dogs) and barn cats are the exception. They live on the place, sleep in a barn or on a porch, and are not tied to a pasture in any record. The spec says nothing about them. Pets are defined as dogs and cats of the household (`pet.ts:15-17`). Barn cats and working dogs have no path in the app today (not checked beyond the spec and pet code).

### The yearly cycle

| Process | Trigger | Who | Standing where | Written down, and what it feeds | Paper today |
|---|---|---|---|---|---|
| Rabies booster | Date from the last shot or the county's cycle | Vet comes out or the family takes the animal in | Barn or clinic | The certificate and the tag number. The county license, a boarder, a sitter and a buyer all ask for it. Vaccine label and lot number go on the certificate. | Certificate in a folder, tag on the collar, date on the wall calendar |
| Core vaccines (distemper-type for dogs, FVRCP for cats) | Vet's schedule | Vet | Clinic or barn | Vet's record. Boarders and some sitters ask for the dates. | Vet card in the glove box |
| Heartworm test and prevention renewal | Annual test; prevention given monthly all year | Family gives it; vet tests | Kitchen for pills, clinic for the test | Test date and result. A missed dose needs a retest (see section 2). | Pill box, a sticky note on the fridge |
| Annual exam, weight, dental | Vet's recall | Vet | Clinic | Weight trend, dental, findings. The vet and the next vet want the trend. | Paper visit summary |
| Dog license renewal | County or city date | Owner | Office | License number and expiry. Required by many local ordinances (expert judgment, unverified). | Tag and a receipt |
| Microchip registry | Move, new phone number, new owner | Owner | Office | Registry account and number. A lost dog is found only if the number is current. | Microchip card |
| Deworming and fecal check | Vet's protocol, often twice a year for barn cats and yearly for dogs | Family or vet | Barn | Vet's record | Vet card |
| Flea and tick control | Spring to fall, or year-round in warm regions | Family | Kitchen or barn | Product, date, next date. Parasite products are often given on the same day each month. | Calendar or the box |
| Spay or neuter | Litter plans or a new barn cat | Vet | Clinic | Surgery date. Barn cat neutering is part of trap-neuter-return practice (expert judgment, unverified). | Clinic invoice |

### The legal rabies duty (checked)

- Texas: the owner of a dog or cat must have it vaccinated against rabies by four months of age and at the intervals a DSHS rule sets (Tex. Health & Safety Code §826.021; statute text at https://statutes.capitol.texas.gov/docs/hs/htm/hs.826.htm, read via search snippets). §826.022 makes a violation an offense. Some local ordinances say three months (a city ordinance found in search); the county or city rule wins for that place. Fort Worth's ordinance treats a dog or cat over four months without a rabies shot as an offense (amlegal, via search).
- The app must show the rabies status and the age at which the first shot is required, from the family's own dates, not a rule it invents for the vet's schedule. The state's 4-month rule is a fact the app may state with its source.

### Weekly and daily

| Process | Trigger | Who | Standing where | Written down | Paper today |
|---|---|---|---|---|---|
| Feeding amounts and times | Every day, twice for most dogs and cats | Whoever is home, or the sitter | Feed room, kitchen | Food type, amount, time. Feeds the sitter's list and the household's feed budget. | Feed-room whiteboard or the bag |
| Medicine doses | Scheduled by the vet, daily or monthly | Family or sitter | Kitchen | Dose, product, date given. A missed dose is the question the vet asks first. | Pill box and a notebook |
| Weight check | Weekly for a sick or growing animal, otherwise at the vet | Family | Scale in the kitchen or the vet's scale | Weight and date. | Vet card |
| Check for injury, lameness, cuts, ticks | Daily, and after a day of working cattle | Owner | Barn or pasture | Only when something is found. | Nothing |
| Litter and water (cats) | Daily | Family | Barn or porch | Nothing | Nothing |
| Grooming, nails, ears, teeth | Monthly or as needed | Family | Kitchen or barn | Only if a vet or a groomer asks | Nothing |

### Events

| Event | Trigger | Who | Standing where | Written down, and what it feeds | Paper today |
|---|---|---|---|---|---|
| Bite or scratch | Any bite to a person or another animal | Owner, then the vet and sometimes animal control | Wherever it happened | Date, animal, vaccine status at the time. Local rules may require a report and quarantine (expert judgment, unverified). Insurance asks for the same facts. | Phone call and a sheet of paper |
| Poisoning (antifreeze, rodent bait, xylitol, chocolate, grapes) | Animal is seen eating or drinking something | Owner, then poison control or the vet | Barn, kitchen or yard | Product, amount, time. The poison center and the vet need the product label. | The product bottle is carried to the vet |
| Injury (hit by a vehicle, kicked by cattle, cut on wire) | Accident | Owner, then the vet | Pasture or road | Date, treatment, the vet bill. Insurance and a dispute with a neighbor both ask. | Vet invoice |
| Sudden sickness (vomiting, no urine in a male cat, seizure) | Animal is ill | Owner, then the after-hours vet | Barn or kitchen | Symptoms, time, what was given. | Phone call from the car |
| Sitter handover | Owners leave | Owner writes the list, sitter follows it | Kitchen, then the barn | Feeding, meds, vet and emergency numbers, what not to do. The list is the legal record of what was left. | A printed sheet on the fridge |
| Death | Euthanasia or natural death | Owner and vet | Clinic or home | Date, cause, disposal method. Disposal rules differ by state (expert judgment, unverified). | Vet's certificate |
| New animal | Adoption, a found cat, a gift | Owner | Barn or kitchen | Vet exam, vaccines, microchip, license. | Adoption paper |

### Records a third party can ask for

- **The county:** rabies certificate with the vaccine name and lot, license number, dog's name and owner.
- **A boarder, a sitter's agency or a kennel:** vaccine dates, parasite prevention dates, a current weight, medicines and doses.
- **A vet:** the full history, the last dose of every medicine, weights over time, allergies.
- **An insurer or a claim:** vet invoices, dates, what was treated and when.
- **A buyer or new owner:** vaccine history, microchip number, the vet's name.
- **A travel check:** health certificate and rabies certificate (expert judgment, unverified).

## 2. Numbers and rules the app must know

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| Rabies booster interval for dogs | "As required by law" per AAHA core table. No fixed interval. | Dogs | https://www.aaha.org/aaha-guidelines/2022-AAHA-Canine-Vaccination-Guidelines/ (read from search snippet; full PDF not fetched) |
| Canine core vaccines | Rabies and the core list; leptospirosis added as core in the 2024 update. Not confirmed in this pass: the PubMed link was not opened, and the 2022 AAHA guideline text was not read. Verify the core list before the app shows it. (checked; unverified) | Dogs | https://pubmed.ncbi.nlm.nih.gov/39480742/ (not opened) |
| Rabies booster interval for cats | 3-year labeled vaccine where local law allows | Cats | https://aaha.org/felinevaccination (2020 AAHA/AAFP guidelines, read from search snippet) |
| Feline primary series spacing | Minimum 2 weeks, maximum 4 weeks between doses in the primary series; core kitten doses start no earlier than about 6 weeks and repeat every 2 to 4 weeks until 16 weeks (some AAHA material says 16 to 20 weeks, because of maternal antibody). Source gives the 16-to-20 range too. (checked) | Kittens | https://www.aaha.org/resources/2020-aahaaafp-feline-vaccination-guidelines/faqs-5/ (checked via search snippet) ; https://www.AAHA.org/globalassets/02-guidelines/feline-vaccination-guidlines/resource-center/corevaccinesforpetcats-table.pdf (checked via snippet) |
| Feline core vaccines | FHV-1, FCV, FPV (FVRCP), rabies, and FeLV under 1 year | Cats | https://aaha.org/felinevaccination |
| Heartworm test | Every dog every 12 months, even on prevention | Dogs | https://www.akc.org/expert-advice/health/4-tips-to-protect-your-dog-from-heartworm/ (secondary summary of AHS guidance) |
| Heartworm prevention | Year-round, 12 months a year | Dogs | https://ebusiness.avma.org/files/productdownloads/MCM-ClientBrochures-20-Heartworm.pdf (AVMA brochure citing AHS) |
| Heartworm retest after a missed dose or a product switch | Retest | Dogs | https://www.akc.org/expert-advice/health/4-tips-to-protect-your-dog-from-heartworm/ (secondary; newest AHS document not fetched) |
| Puppy heartworm start and testing | AHS: start preventive as early as possible and no later than 8 weeks of age (some labels allow from 4 weeks). A puppy started later: test 6 months after the first dose, then annually. AHS: an antigen test has no value under 7 months. The earlier "start under 7 months" wording was wrong. (checked) | Puppies | https://heartwormsociety.org/images/pdf/Canine-Guidelines-Summary.pdf (checked via search snippet, 2013 to 2014 summary; newest AHS text not fetched) |
| Poison control phone | 1-888-426-4435 (ASPCA Animal Poison Control). Confirmed on the ASPCA poison pages in search results. (checked) | Everywhere | https://www.aspca.org/poison (checked via search snippet); https://www.avma.org/resources-tools/pet-owners/petcare/household-hazards (earlier source, not reopened) |
| Poison control consultation fee | $95 per case in GoodRx and a June 2026 Embrace article. The ASPCA page says a fee "may apply" and the amount was not read on it. Pet Poison Helpline charges $89. Unverified until the ASPCA page shows the figure; do not print a fee. (checked) | Poisoning | https://www.aspca.org/poison (checked via snippet) |
| Toxic foods | Xylitol (causes low blood sugar and liver failure in dogs), chocolate, grapes and raisins, onion, garlic, chives, macadamia nuts, yeast dough | Dogs and cats (list is written for dogs) | https://www.aspca.org/pet-care/animal-poison-control/people-foods-avoid-feeding-your-pets |
| Safety levels | 1 Safe for anyone; 2 Basic caution; 3 Confident handlers only; 4 Owners only; 5 Do not handle | Every animal | app: `packages/core/src/value-objects/safety-level.ts:33-37` |
| Pet care lead time on the pets list | 14 days | Pets list | app: `packages/modules/pets/src/domain/pet.ts:108` |
| Pet page look-ahead | 365 days | One pet's page | app: `apps/web/app/(admin)/admin/pets/[id]/_components/pet-screen.tsx:108` |
| Booster must come after the shot | Strictly later date | Every health record | app: `packages/modules/cattle/src/domain/health-record.ts:99-101` (checked) |
| Texas rabies vaccination | By 4 months of age, then at intervals a DSHS rule sets. Some local ordinances say 3 months. | Dogs and cats | Tex. Health & Safety Code §826.021 (https://statutes.capitol.texas.gov/docs/hs/htm/hs.826.htm, checked via search snippet). Interval: DSHS rule, not checked. (checked) |
| Withdrawal period | Pets are not food animals. Withdrawal periods do not apply. A withdrawal days field on a pet record would still project onto the calendar. | Pets | app projection: `packages/modules/cattle/src/domain/calendar.ts:270-282`. Pet rule: expert judgment, unverified. |
| Dog license and bite reporting | Set by county or state | Dogs | Expert judgment, unverified. Not checked. |
| Feeding amounts | Set by the food label and the vet | All | Expert judgment, unverified. The app stores the amount the family writes. |
| Trap-neuter-return for barn cats | Neuter, vaccinate, ear-tip, return | Barn cats | Expert judgment, unverified. Not checked. |

## 3. Persona A at work (the twenty-something)

**Goals.** Keep one list of every dog and cat's care so nothing is in a notebook. Get the due dates to a phone without asking. Give a sitter a link that is always current. Export a vaccine history for a boarder in one step. Know which animal got which dose and when, with a record that cannot be silently edited.

**Normal day.** Her phone shows what is due today for the dogs and cats, one line each: "Biscuit, evening kibble, 1 scoop" and "Tabby, monthly flea, due today". She taps a line to log it. Everything else is out of the way. A weekly check shows what is coming in the next 14 days. She does not want to open a pet to feed it.

**Peak-season day.** Travel week and calving season overlap. The sitter is on the way. She needs a sitter link with feeding times, today's meds, the vet's number, the poison number and the barn cat's status. She also needs to see which chores the sitter has ticked from her own phone. She wants to bulk-set "booster due in one year" for all three cats after a clinic visit.

**First screen.** A list titled "Dogs and cats, today". Rows only: what is due, what is overdue, what the sitter did. No totals block. No chart. A tab for the pets, one for records, one for the sitter's link.

**Data entry.** She wants:
- Type-ahead on products, pulled from the last time a product was given.
- Vet picked from contacts (the app already tags a vet contact, `packages/core/src/entities/contact.ts:14`).
- The rabies tag and certificate number entered once and kept.
- A photo of the certificate attached to the record (the pet record has photo storage, `packages/core/src/entities/animal.ts:233`).
- Multi-select on the pets list for a bulk action.
- Keyboard shortcuts on the laptop.

**What she expects the app to do.** Remind her by phone a fortnight before a booster and on the day. Keep a history she can search by product or date. Export a CSV and a PDF. Show weight as a line. Refuse to save a booster earlier than its shot, and say why. Undo any one-tap write.

**What would make her distrust it.**
- A "due" date the app made up. The codebase is already careful about this: the next-due date is the vet's, not the app's (`apps/web/app/(admin)/admin/pets/_components/pet-health-panel.tsx:53-56`). She will want that rule written in the UI too.
- A pet that is also listed as livestock or a cattle record.
- Data that cannot be searched or exported.
- A cat that disappears because it was marked dead by a mis-tap with no Undo. The Death action now asks first and offers Undo (`docs/ux-audit-2026-12-09.md` A15, fixed 2026-12-10).
- A sitter link that shows her costs or her full history.

## 4. Persona B at work (the old hand)

**How he does this today.** He does not keep a record in the sense the app means. He knows when the dog's shot is due because the vet told him last time and he remembers the month. The rabies certificate is in the truck's glove box. The worming and flea products are in a box on the feed-room shelf. The sitter gets a list written on the back of a feed receipt and taped to the fridge. The vet's number is on the fridge, and the poison number is on the wall by the door. He calls the vet and reads the due date back to the receptionist. He does not want a reminder that nags him about a dog he has known for ten years. (checked) The text in "The few moments" item 4 is one text about a due date he has been told, not a per-dog nag; section 9 question 4 sets the default that he gets it only if he asks.

**The few moments where a screen could beat his notebook.**
1. **Before a trip.** A printed card for the sitter, one per animal, with the feeding times, the meds, the vet's number and the poison number. The card is printed from the same record, so the sitter and the fridge agree.
2. **Standing in the barn at 6 a.m.** A wall screen in the barn, the big type, that shows the medicines due today and nothing else. It replaces a whiteboard he has to keep wiping.
3. **On the phone with the vet.** The vet says the next shot is due in March. He wants a text message that reads "Biscuit's shot due March 14, Dr. Lee's office" so he does not have to find a pencil.
4. **Two weeks before a due date.** A single text to his phone that says what is due and for which dog. Not a notification for each dog. Not an app to open.

**What he will accept.** A printed sheet. A wall screen he does not touch. A text message. Someone else typing for him, as long as what they type is what he said.

**What makes him quit.**
- A login he has to remember.
- An update that changes the screen.
- Small type on a phone he cannot see without his readers.
- A "Save" he cannot find with gloves on.
- Being asked a question he already answered on the phone.
- Being told how to feed his dog by an app that does not know the dog.

**His constraints.**
- **Hands.** Gloved, wet, or holding a halter. Touch targets must be at least 44 px (product rule), and he will want bigger. Nothing that needs a long press or a swipe.
- **Eyes.** Reading glasses, bright sun in the barn. Body text at least 18 px on the pet's own page for him, no grey text on white.
- **Signal.** Patchy in the barn and the back pasture. The Today list must paint with no network (product rule, and `docs/galaxy-farm-spec.md` 4.2 local-first).
- **Shared devices.** A tablet on the barn wall, one phone shared with his dad. No personal login on the barn device.
- **Words.** He says "shot", "wormer", "the pills", "dog food". Never "treatment event", "care record", "health record" or "Log". The app's own labels today include "Vaccination", "Treatment", "Check-up", "Worming" (`pet-health-panel.tsx:62-70`). "Worming" and "Shot" are the right words. "Vaccination" is the vet's word.

**What he needs said in his words.** Show the dog's name and the next thing it needs. Show "Shot due Mar 14" not "booster_due". Show the poison number as "Poison center" with the number written out.

**Non-screen options.** Print. Wall screen. Text message. A phone call to the person who enters it. The laminated card per animal on the feed-room wall. The sitter sheet at the back door.

## 5. Requirements

Columns: ID, requirement, for, priority, how to test it, in the app today.

| ID | Requirement | For | Priority | How to test | In the app today |
|---|---|---|---|---|---|
| PETS-R1 | A pet record holds name, species (dog or cat), sex, date of birth or "a guess", and photo. | Both | Must | Create a dog with an estimated birth date; the page shows "about" | Have: `pet-panel.tsx:467-530`, `animal.ts:233` |
| PETS-R2 | A pet record holds a microchip number, a license number with expiry, and a rabies tag number. | Both | Must | Enter three values; each shows on the page and on the sitter card | Missing: no field in `animal.ts:220-275` or `pet-panel.tsx`. Stored in notes only, if at all. |
| PETS-R3 | A booster or vaccine record holds product, lot number, date given, next-due date and a certificate photo. | Both | Must | Record a shot with a photo; the next due shows on Today | Partly: product, date, next-due, cost, notes, vet exist (`health-record.ts:60-97`). Lot number and certificate photo are missing. |
| PETS-R4 | The app never shows a due date the family did not enter. | Both | Must | Record a shot with no next-due date; no due item appears | Have: `pet-health-panel.tsx:53-56`, `pet.ts:15-30` |
| PETS-R5 | A booster next-due date must be after the shot date. | Both | Must | Enter a next-due date before the shot; the form refuses | Have: `health-record.ts:99-102` |
| PETS-R6 | Reminders for due and overdue care go to a phone as a text message, 14 days ahead by default, with the animal's name first. | B | Must | Set a booster for 14 days out; a text arrives that day with the dog's name | Missing for text. Pets list lookahead is 14 days (`pet.ts:108`). Calendar and in-app only. |
| PETS-R7 | A medicine dose can be logged in one tap from Today, and the log can be undone for at least 10 seconds. | Both | Must | Tap "Fed" on a dog; Undo appears; tapping Undo removes the entry | Partly: Feeding and medicine go through records; Undo on Death exists (`ux-audit` A15). Tap-to-log on Today: not checked. |
| PETS-R8 | A medicine given to a pet is logged from the Log screen, not only from the pet's page. | B | Should | Open Log, choose Treatment, pick the cat; the cat appears in the list | Missing: `docs/ux-audit-2026-12-09.md` line 594-596 |
| PETS-R9 | Parasite prevention has its own product, date and next-due date and shows on Today. | Both | Must | Record a monthly flea dose; next month's item appears | Partly: a treatment record with next-due date works; no parasite-specific type. `health-record.ts:26-32` has treatment and deworming only. |
| PETS-R10 | The app warns if a heartworm test is more than 12 months old, or if prevention lapsed. | Both | Should | Record a test dated 13 months ago; a warning appears | Missing. No heartworm type. |
| PETS-R11 | A weight is recorded per pet with a date and shown as a line over time. | A, vet | Should | Record three weights; the page shows a trend | Missing for pets. Cattle weight records exist; reuse not checked. |
| PETS-R12 | The sitter link shows feeding times, current meds with doses, the vet and emergency numbers, and the poison number, and nothing else. | Both | Must | Open the sitter link as a sitter; check the sections against the list | Have for feeding and emergency contacts: `sitter-screen.tsx` lines 285 to 289 (vet and emergency numbers), `docs/galaxy-farm-spec.md` 5.10. Poison number: missing. |
| PETS-R13 | Every vet and emergency number is a tap-to-call link, including the after-hours line. | Both | Must | Tap the vet number on a phone; the dialer opens | Partly: pet page shows plain text (`docs/ux-audit-2026-12-09.md` C15). After-hours line: missing field. |
| PETS-R14 | The guide can be printed as one card per animal, with type at least 14 pt and the poison number on every card. | B | Must | Print the guide; check each card for name, feeding, meds, numbers | Partly: print-perfect PDF is in spec 5.10 (`docs/galaxy-farm-spec.md` 5.10). Per-card layout and the poison number: missing. |
| PETS-R15 | Feeding for a pet shows food type, amount, times and receptacle, and prints once per plan, not once per animal. | Both | Should | Two cats share a plan; print shows the plan once | Missing: cats care page prints each plan twice (`docs/ux-audit-2026-12-09.md` line 2240). Receptacles for dogs and cats exist (`packages/core/src/entities/feeding-plan.ts:87-94`). |
| PETS-R16 | A dead pet's chores and feedings end, or the sheet asks whether they should. | Both | Must | Mark a cat deceased; the sitter list no longer shows her feeding | Partly: Death asks first and has Undo (A15 fixed). Whether chores end is still open (`docs/ux-audit-2026-12-09.md` A15 step 7). |
| PETS-R17 | A visit form offers only the pet visit types (vaccination, treatment, check-up, injury, worming). Horse-only types do not appear. | Both | Should | Open the visit form on a dog; no Farrier or Dental | Partly: `pet-health-panel.tsx:62-70` labels include Farrier and Dental. Whether the form offers them: not checked. |
| PETS-R18 | Every pet visit can be attached to a vet contact, and the vet's invoice total is shown per pet and per year. | A, owner | Could | Attach two visits to one vet; the year total shows | Partly: `vetContactId` and `cost` exist (`health-record.ts:70-71`). Totals per pet: not checked. |
| PETS-R19 | Barn cats and working dogs can be recorded without a pen, with a colony count and a neuter status. | Both | Should | Add a barn cat with "colony" status; it appears in a count | Missing. Spec 5.8 places pets on no zone. Barn cats are not addressed. |
| PETS-R20 | A new owner or a boarder can be sent a vaccine history as a PDF or CSV in one step. | A, owner | Should | Export one dog's history; open the file; dates match | Missing for pets. Cattle exports: not checked. |
| PETS-R21 | Every change to a pet's record keeps its history, and a mistake can be undone from the record. | Both | Must | Change a pet's status to deceased; history shows the change; Undo puts it back | Partly: Status and Died on exist in pet-panel; the history line is A15. |
| PETS-R22 | The setup of a new pet asks only for name, species and the first care dates, and the rest is optional. | B | Must | Add a pet with four fields; it saves and shows on Today | Have as a form; the number of required fields: not checked. |
| PETS-R23 | The sitter's list and the barn board show the same items for the same day. | Both | Must | Compare the two screens at one time | Have: one derivation in `apps/web/lib/sitter-day.ts` (`docs/ux-audit-2026-12-09.md` F2, fixed 2026-12-10). |
| PETS-R24 | Each pet page works with no signal and shows the last saved state with the time it was saved. | Both | Must | Turn off the network; open a pet; the page paints with the last saved time | Partly: local-first is the product rule (`docs/galaxy-farm-spec.md` 4.2). Pet page time stamp: not checked. |
| PETS-R25 | A dog or cat record shows the last rabies shot and, for an animal under 4 months with none, "first shot due by 4 months" (Texas statute; a county rule may be earlier). | Both | Must | Add a 10-week-old puppy with no rabies record; the page shows the 4-month line with its date. A dog with a shot dated last year shows the date, and nothing is invented. | Missing. Rabies appears only as a sample product hint (`pet-health-panel.tsx:455`) and in comments (`pet-screen.tsx:106`, `pet.ts:24`). No age rule found. (checked) |
| PETS-R26 | The owner can write an emergency treatment authorization and spending limit for the sitter, shown on the sitter link. | Both | Should | Set a limit of 300; the sitter link shows it; the sitter view has no other money. | Missing. Expert judgment, unverified; the sitter link content is spec §5.10 and `sitter-screen.tsx` lines 285 to 289. (checked) |

## 6. Design

### 6.1 What both personas share

The same records sit under both views. Nothing is duplicated.

- **Animal** with species `dog` or `cat`, name, sex, date of birth, photo, handling level, instructions, notes (`packages/core/src/entities/animal.ts:220-275`).
- **HealthRecord** for every shot, dose, check-up, injury and worming. It holds product, dose, route, given by, vet contact, cost, booster date and notes (`packages/modules/cattle/src/domain/health-record.ts:60-97`). Pets reuse it so there is one booster rule and one withdrawal rule (`pet-health-panel.tsx:49-52`).
- **FeedingPlan** with receptacle and amount (`packages/core/src/entities/feeding-plan.ts:87-94`).
- **Contact** with the tag `vet` or `emergency` (`packages/core/src/entities/contact.ts:14-23`, `:78-79`).
- **Pets are never placed on a pen or zone.** The rule is spec 5.8 (checked: spec §5.8 says pets are absent from everything that joins an animal to ground). In code, `penAssignments` begins at `packages/modules/pets/src/domain/pet.ts:72`; the filter body was not read (checked).

Two new records are needed under both views: a microchip and license record, and a parasite prevention type. The rest is a view question.

### 6.2 The view for Persona A

**Screens.**
1. **Today** (first screen). Due, overdue and done for every dog and cat, one row each.
2. **Pet page.** One animal: the briefing at the top (name, handling level, meds, feeding), then Coming up (365-day look-ahead), History, photos, and details.
3. **Records.** Every health record for pets, filterable by type, animal and year. Exportable.
4. **Vet and contacts.** The vet, the after-hours line, the poison number, linked to the contacts module.
5. **Sitter link.** One button to copy a link, with a preview of what the sitter will see.

**First screen.** A list titled "Dogs and cats, today". Rows: "Biscuit — evening kibble, 1 scoop" (tap to log), "Tabby — monthly flea, due today" (tap to log), "Rabies booster for Tabby, due in 12 days" (tap to open). No totals block. No chart.

**Flow 1. Record a booster after a vet visit.**
1. Open the app (home screen icon, 0 taps beyond opening).
2. Tap Dogs and cats (1 tap, or it is already the first screen).
3. Tap the pet (1 tap).
4. Tap Record shot (1 tap). Date defaults to today.
5. Type or pick the product (1 to 2 taps; product list from the last shot).
6. Pick the vet (1 tap; the vet is the default from the last visit).
7. Enter the next-due date (1 tap to open the picker, 2 taps to set).
8. Tap Save (1 tap). An Undo toast appears for 10 seconds.
Total: about 8 to 10 taps, with fewer for a repeat visit.

**Flow 2. Log a monthly flea dose from Today.**
1. Tap the row on Today (1 tap). It logs today's date and the product from last time.
2. An Undo toast appears (no tap needed).
Total: 1 tap.

**Flow 3. Make a sitter link for a trip.**
1. Open Housesitter (1 tap).
2. Choose the trip (1 tap).
3. Tap Copy link (1 tap).
Total: 3 taps. The link shows feeding, meds, vet, poison number, and the sitter's own list.

### 6.3 The view for Persona B

**Screens.** As few as possible. One screen for the animals of the day, one printed card per animal, and the barn wall screen.
1. **Today for the dogs and cats.** Everything due, big type, one tap per row.
2. **One animal, one card.** Name, what it eats, what it is on, the vet's number, the poison number. This is printed.
3. **Wall board (barn tablet).** Today's medicines and feedings only, read-only, large type.

**First screen.** "Today: Biscuit, Tabby, Smoke." Under each name, the things due, each with a large check. Nothing else. The vet's number is a plain button at the bottom, labeled "Call the vet". The poison number is printed in the same list, always.

**Type and target size.** Body text 18 px minimum on the phone and 22 px on the barn tablet. Tap targets 56 px high and full-width. Contrast at least 7:1 for the body text (expert judgment, unverified target for a glare-prone barn).

**Flow 1. Mark the day's feeding and meds.**
1. Open Today (1 tap; it is the front page of the app for him).
2. Tap the check beside each due item (1 tap per item).
Total: 1 tap per item. Undo on each.

**Flow 2. Note a vet visit he phoned in.**
1. Ask the other person to enter it, or:
2. Tap "Vet came" on the pet card (1 tap). The button does not exist in the app today; it is a proposed control (not checked against any screen).
3. Type or speak the shot's name and the next date (2 taps). Speech input on a barn tablet with gloves on is not tested.
Total: 3 taps with a helper for the typing. (checked: "Vet came" is new)

**Flow 3. Look up when the next shot is due.**
1. Tap the pet's name (1 tap).
2. The first line says "Next shot: Mar 14" (no tap).
Total: 1 tap.

**What is hidden from him.** History, costs, lot numbers, the license number, the weight line, the photos, the record editor, the Log, the people's accounts. He can see them if he taps "More". They are not on his first screen.

**What is printed or shown on the wall.**
- Laminated card per animal, hung in the feed room and by the back door. Name, photo, what it eats and when, what it is on, the vet number, the poison number.
- One printed sheet of the next 14 days of due items, reprinted each Monday.
- The barn wall board: today's medicines and feedings, large, read-only.

### 6.4 Verdict

**One view or two?** Two views on one set of records. The old hand must not see a list of forms, and the twenty-something must not be limited to a card. Both can run on the same data without a second model.

**What decides the view.**
- **Role.** Owner and adult family see the full view. A helper (a sitter or a hired hand) sees the simple view and the sitter link, never the history.
- **Device.** The barn tablet and the kitchen wall screen show the simple view. A laptop shows the full view.
- **A setting.** A "Simple" switch on each person's account, which the owner can set for his dad. Default off for adult family members, on for the sitter.
- **The link.** A sitter link opens the sitter view. A printed card is the simple view on paper.

**Why not one view with a mode?** A simple mode in one view still shows every field to the old hand, and he will not find the simple mode. Separate screens keep the first screen short (product rule) and let the old hand's view be the default on the barn tablet.

### 6.5 Wireframe sketches (phone, about 360 px wide)

Persona A, Today:

```
+--------------------------------------+
| Dogs and cats · today          [+]   |
| [Today] [Pets] [Records] [Sitter]    |
+--------------------------------------+
| Biscuit                              |
|  ( ) Evening kibble, 1 scoop     [>] |
|  ( ) Flea, monthly, due today    [>] |
+--------------------------------------+
| Tabby                                |
|  (x) Morning kibble   done 7:02 Undo |
|  ( ) Rabies booster in 12 days   [>] |
+--------------------------------------+
| Smoke (barn cat)                     |
|  Colony: 4 cats, 2 fixed             |
+--------------------------------------+
```

Persona B, Today (large type, one thing per row):

```
+--------------------------------------+
|  TODAY: DOGS AND CATS                |
+--------------------------------------+
|  BISCUIT                             |
|  [ ]  Morning food, 1 scoop          |
|  [ ]  Heartworm pill                 |
+--------------------------------------+
|  TABBY                               |
|  [ ]  Morning food, 1/2 can          |
+--------------------------------------+
|        [ Call the vet ]              |
|        Poison center 1-888-426-4435  |
+--------------------------------------+
```

## 7. Running it

**Who enters what, and when.**
- The twenty-something enters the first setup for every animal, the product list, and the booster dates from the vet's paper.
- The old hand tells the vet's visit and the next date to whoever types it, or uses "Vet came" on the card.
- The twenty-something enters the records and reviews the Today list each morning.
- The sitter ticks off the feeding and meds on the sitter link, which writes back.

**Set-up and defaults.**
- Species default is `dog` (`apps/web/app/(admin)/admin/pets/_components/pet-panel.tsx:116`). A cat needs a manual pick. A barn cat needs a new kind of record (PETS-R19).
- Handling level default: not checked.
- Vet contact tagged `vet`, emergency contact tagged `emergency` (`packages/core/src/entities/contact.ts:78-79`).
- Poison center number: a fixed value in the guide, not typed by the family. Verify the fee and the number first.

**What the app does by itself.**
- Turns each booster date into a calendar item (`packages/modules/cattle/src/domain/calendar.ts:284-295`).
- Lists outstanding care 14 days ahead on the pets list (`packages/modules/pets/src/domain/pet.ts:119-152`).
- Carries a pet's feeding into the sitter's list and the barn board, from one derivation (`docs/ux-audit-2026-12-09.md` F2).
- Does not compute a due date. The vet's date is the only one (`pet-health-panel.tsx:53-56`).
- Does not set a reminder by text message today (PETS-R6).

**No signal.** The Today list, the pet page and the sitter's last-saved list must paint from the device's copy (product rule; `docs/galaxy-farm-spec.md` 4.2). Writes queue and sync later. The poison number and the vet number must be on the printed card, because a phone call is the only way out in an emergency with no signal.

**First five minutes.**
- **Twenty-something.** Opens the app, adds a dog, sets the vet, records the last booster and the date, sees Today.
- **Old hand.** Gets a printed card for each animal, sees the barn wall board, and hears "Tap the check when you feed". He is shown one check, and the first tap is his.

**What the two personas hand to each other.**
- He phones the vet's date to her. She logs it. He confirms it on the card.
- She prints the next-14-days sheet on Monday. He works from paper all week.
- She sets the sitter link. He hands the sitter the printed card. The sitter ticks the link, and she sees it at night.

## 8. Gaps against the app today

1. **No microchip, license or rabies tag fields.** Missing from `packages/core/src/entities/animal.ts:220-275` and `pet-panel.tsx:467-590`. Hurts both. Smallest change: three optional text fields on the pet record with an expiry date on the license, shown on the sitter card. Until then, store them in notes.
2. **No poison number or after-hours line in the pet briefing.** The briefing carries only vet name and phone (`pet.ts:159-166`). Whether the guide's emergency section carries a poison number: not checked in `guide-builder.tsx`. Hurts both, and it is the emergency that matters most. Smallest change: a fixed poison center line on every guide and card, and an optional after-hours phone on the vet contact. Verify the number and fee first (section 2).
3. **Pets are missing from Log's Treatment form.** `docs/ux-audit-2026-12-09.md` lines 594-596. Hurts B most, because he uses Log for everything else. Smallest change: add the pets to the who-step list in `apps/web/app/(admin)/admin/log/_components/who-step.tsx`.
4. **Vet phone is not a link on the pet page.** `docs/ux-audit-2026-12-09.md` C15 (finding at line 1406; the pet page row at line 2243). Hurts B in an emergency. (checked) Smallest change: wrap the number in a `tel:` link and make it a 56 px button.
5. **Dogs and Cats pages show tools above one animal, and the "Who lives here" tab repeats the list.** `docs/ux-audit-2026-12-09.md` C19 and C10 (lines 2237-2238). Hurts both. Smallest change: remove the repeated tab and move the tools below the first animal.
6. **Cats care prints each shared feeding plan once per cat.** `docs/ux-audit-2026-12-09.md` line 2240. Hurts B on the printed sheet and the sitter. Smallest change: group the print by plan.
7. **No parasite prevention type and no heartworm test type.** `packages/modules/cattle/src/domain/health-record.ts:26-32`. Hurts both. Smallest change: two new types in the existing list, with the next-due date rule already in place.
8. **No text message reminders.** Reminders are in-app and calendar only (`pet.ts:108`). Hurts B, and A in the field. Smallest change: one text message per due item, 14 days ahead, to the family's phone, with the animal's name first. Needs the notification channel decided (section 9).
9. **No weight history for pets.** No weight field on the pet record (`animal.ts:220-275`). Hurts A and every vet. Smallest change: reuse the cattle weight record with species dog or cat if the module allows (not checked).
10. **Barn cats and working dogs have no path.** Spec 5.8 puts pets on no zone and calls them house animals (`docs/galaxy-farm-spec.md` 5.8). Hurts both. Smallest change: a colony count and a neuter status on a pet record, with no zone. Needs an owner decision (section 9).
11. **No Texas rabies duty on the record (checked).** The app has no age-based rabies rule for a dog or cat (see PETS-R25). Evidence: Tex. Health & Safety Code §826.021 (section 1, "The legal rabies duty"). Smallest change: a status line on each pet page showing the last rabies date, and "first shot due by 4 months" for a young animal. Hurts both; a county or a boarder will ask.
12. **No bite record type (expert judgment, unverified).** A bite needs a report and sometimes a quarantine under local rules. The pet health types are vaccination, treatment, check-up, injury, worming, farrier and dental (`PET_HEALTH_LABELS`, `pet-health-panel.tsx` lines 62-70); there is no bite type. Smallest change: a bite record type with date, animal, vaccine status and a free-text "reported to" field. Not checked against any county rule. (checked)

## 9. Questions for the owner

1. **Are the barn cats and the farm dogs pets in the app, or a group?** Default: pets, with a colony count for cats and a "working" flag for dogs. No zone, as the spec already says.
2. **Add microchip, license and rabies tag fields to the pet record?** Default: yes, optional, with the license expiry shown on Today.
3. **Should a dead pet's open chores and feeding plans end?** Default: yes, and offer it in the same confirm sheet. This is the open step 7 in `docs/ux-audit-2026-12-09.md` A15.
4. **Do family members get a text message reminder, and to which phone?** Default: text to the owner's phone and to the old hand's phone only if he asks. Customers never get automatic messages (`project-eli-decisions-2026-12-07.md`, decision 1). Pets are not customers, but the same caution applies.
5. **What does the sitter see of the medical history?** Default: current meds with doses, next due dates, feeding and emergency numbers. Not costs, not the full history, not lot numbers.
6. **Are pet vet costs a household expense or a farm business expense?** Default: household, shown on the pet page, not on the farm's ledger.
7. **Is the poison center number printed on every card?** Default: yes, after checking the official ASPCA page for the number and any fee.
8. **Does the old hand get the simple view by default on the barn tablet?** Default: yes, with the full view one tap away under "More".
9. **Overlaps with the other cluster reports (checked).** (a) The health record with a withdrawal is shared with the poultry report (`HealthRecord` in `health-record.ts`): one withdrawal rule for pets, flocks and cattle. (b) One calendar for boosters, withdrawal ends and feed switches, with the species on each item. (c) The barn kiosk Today: pets and poultry both want a wall tile; one Today with species rows. (d) Feed: dog food and layer feed share the supplies shelf (spec §5.3). (e) The sitter link: poultry egg round and pets' meds on one link if the sitter needs both. Default: one shared mechanism for each, owned by the cattle or feed module.
