# Farm equipment management: processes, requirements and design for two personas

> **Read this first.** This report was written before the owner answered its questions on 2026-12-10. Where it disagrees with "The owner's answers" in [the main document](../design-requirements-2026-12-10.md), the main document wins. Nothing below was rewritten. The main changes: whoever fills a machine reads its meter; reminders go out through ntfy; the barn tablet has no PIN; printed cards and sheets wait until asked for; machines are not one of the old hand's jobs.

Scope: the fleet (tractor, implements, gooseneck trailer, hay bale buggy, trucks, ATV or UTV, mowers, chainsaws, generator, squeeze chute and handling gear), parts on the shelf, fuel, road paperwork, lending, and what to buy next. Read-only research. Repo facts are cited by file. Anything not checked is marked "not checked".

## 1. The work itself

What the farm runs, from the spec and the code. Spec 5.6 seeds a gooseneck cattle trailer and a hay bale buggy, and an equipment roadmap with a truck (need, ASAP), a tractor (want) and an ATV (want) (docs/galaxy-farm-spec.md lines 330 and 336). The decisions note says the bale work is mostly round bales with some square bales of hay and alfalfa (memory note project-eli-decisions-2026-12-07, "Bale screen"). The cattle side is a breeding and show-calf operation with a barn, a tub and chute, pens and pastures (docs/property-layout.md, Tub/Chute row). The squeeze chute is not an equipment record. It is a zone of type `working_facility` (docs/property-layout.md line 28; spec 5.1), so its service, its bolts and its pinch points have no home in the equipment module (not checked beyond this file).

Who does the work is the owner, his dad, and the sitter when the family is away. The chores module has no equipment link (grep of packages/modules/chores and admin/chores found none; not checked deeper).

### Yearly cycle

| When | Process | Trigger | Who | Where they stand | Written down today | Why it matters |
|---|---|---|---|---|---|---|
| Late fall (before first freeze) | Winterize tractor, mowers, ATV, generator, chainsaws | Calendar and first cold snap | Owner | Barn, shop | Pocket notebook, sometimes nothing | Stale fuel and dead batteries cost a spring; a missing record makes the next owner guess |
| Late fall | Fuel stabilizer in gas machines; drain or treat fuel in idle diesel | Machine parked for 30+ days | Owner | Shop, yard | Rarely | Gas fuel deteriorates in as little as 30 days (see table, Section 2) |
| Winter | Battery check and charge; tire pressure on trailer and truck; grease the gooseneck hitch and axles | Freeze or monthly | Owner | Barn | Nothing | Cheap prevention; the notebook is where a battery's age lives |
| Spring | Pre-season service: oil, filters, grease, belts, PTO shield check, hitch and safety chains, implement pins | Calendar (first mowing or hay cut) | Owner and dad | Shop, field | Notebook; receipts in a shoebox | Breakdown in the hay window costs a cutting; oil and filter sizes go on the shelf list |
| Spring | Registration renewal, insurance renewal, road inspection (if any applies) | Expiry date printed on the card | Owner | Kitchen table, office | File folder | Lapsed registration stops the truck or trailer on the road; insurer and buyer ask for proof |
| Summer | Hay season: baler, rake, bale buggy, tractor hours climb fast | Hours and weather | Owner and dad | Field, truck, seat of the tractor | Pocket notebook: bales per load, hours | Hours drive service; bale counts drive hay cost and feed projection |
| Fall | Pasture care equipment: drag, seeder, sprayer calibration | Fall overseeding window (spec 5.1 pasture care) | Owner | Field | Pasture care log in app, plus paper | Input cost per acre |
| Any time | Buy or replace decision | Roadmap item, a want that outlasts a season | Owner, dad, sometimes a neighbor | Phone in the truck, dealer lot | Phone photos and texts | Total cost (not sticker price) decides it |

### Weekly and daily jobs

| Job | Trigger | Who | Where | Written down | Why |
|---|---|---|---|---|---|
| Pre-use check: fluids, tires, lights, hitch pin, PTO shield, chains | Before each use | Whoever runs it | Yard | Almost never | Safety; a cheap check that prevents a rollover or a trailer coming off the hitch |
| Hour meter read | At fueling or after a job | Driver | Seat or yard | Notebook, if anywhere | Every hour-based rule counts from this number |
| Fueling | Every fill | Driver | Pump or bulk tank | Receipt, or nothing for bulk diesel | Miles per gallon and cost of operation; bulk fills have no price |
| Grease points | Per manufacturer; often every 10 hours on tractors and implements (expert judgment, unverified) | Owner | Field or shop | Nothing | Bearings are cheap to grease and expensive to replace |
| Clean and inspect air filter | Dusty hay work, often daily in season | Owner | Field | Nothing | Engine life |

### Events

- **Breakdown.** Trigger: the machine stops in the field. Who: owner, then the mechanic or dealer by phone. Standing: in the hayfield with a cracked phone. Written today: a phone call, and a receipt weeks later. Feeds: the repair history, the cost of ownership, and the decision whether to keep the machine. Breakdowns cluster on the same machines, so the record has to be per machine, not per invoice.
- **Sale or purchase.** Trigger: a listing, a visit, a title. Who: owner and dad. Standing: the seller's lot. Written today: texts and a photo of the VIN. Feeds: a title, a bill of sale, the purchase price for depreciation, and the insurance schedule.
- **Accident or injury on a machine.** Trigger: any. Who: whoever was hurt, then owner. Written today: nothing. Feeds: insurance claim, and the safety review of the machine. The app has no incident entry (not checked; no field found in the equipment module).
- **Lending to a neighbor.** Trigger: a neighbor asks for the post-hole digger or the trailer. Who: owner. Standing: the driveway. Written today: nothing, or a text. Feeds: whether the machine came back and in what state, and who to ask about damage. The app has nothing for this (not checked; no loan or lending entity in packages/modules/equipment).
- **Sick or lame animal loaded on the trailer.** Trigger: a vet visit. Who: owner. Written today: the vet's invoice. Feeds: trailer use history for the animal health record; trailer cleaning is a biosecurity step (expert judgment, unverified).

### Records a buyer, a lender, an insurer, a tax preparer or an inspector can ask for

- Title and registration for the truck and trailer; a bill of sale on any used machine.
- Maintenance log per machine with the hour or mile reading at each service, and receipts. A buyer prices a tractor on its hour meter and its service history.
- Fuel and repair totals per machine for the tax year. Farm equipment is depreciated (Section 2); the depreciation class is unresolved in the sources.
- Spill-prevention plan if on-farm fuel storage crosses the federal thresholds (Section 2).
- Proof of insurance for road vehicles and trailers.
- Pre-operation and PTO-guard checks for any employee working the machine. Whether any employee exists here is not checked; the family-only exposure is a question for the owner (Section 9).

## 2. Numbers and rules the app must know

| Rule or number | Value | Where it applies | Source |
|---|---|---|---|
| Engine oil and filter interval | Set by the manufacturer. Schedules found in this pass: Yanmar first change at 50 hours, then every 200 hours; a TYM checklist gives 50 hours first, then 100 hours; a Toro manual gives 5 hours first, then 100 hours. No source found gave 500 hours. | Each tractor and engine | https://www.yanmartractor.com/resources/tractor-tips/your-tractor-service-roadmap/ ; https://www.manualslib.com/manual/1152566/Toro-73542.html?page=22 (checked by search summary). The VT BSE-327 and Wisconsin links in the first draft were not opened, so the 200 to 500 hour range is removed. Manufacturer manual wins. (checked) |
| Calendar backstop for service | If an hour interval is not reached within a year, change oil, fuel filter and air filter | Tractors, any engine used little | Koenig Equipment guidance: change oil every 200 hours or yearly, whichever comes first (https://support.koenigequipment.com/how-often-should-i-replace-parts-on-my-compact-tractor-and-wheres-the-best-place-to-get-them, checked by search). The Grit link in the first draft was not opened. |
| Air filter | Yanmar: external element cleaned every 100 hours and replaced every 300; internal element cleaned every 200 and replaced every 600. Toro diesel: replace every 100 hours or yearly. Dusty work calls for more often | Tractors in dusty hay work | Yanmar and Toro sources above (checked); manufacturer governs. The "replace at 500" figure in the first draft is not confirmed. |
| Stored gasoline | Honda's manual warns fuel deterioration can occur in as little as 30 days (https://www.manualslib.com/manual/571601/Honda-Wx15.html?page=43, checked by search). Ethanol blends may last longer; that is a marketing claim. Stabilizer shelf life of 12 to 24 months is a product claim, not checked. | Any gas machine parked 30+ days | Honda manual (checked); retailer pages from the first draft not opened. (checked) |
| Diesel stored | Needs a diesel-specific stabilizer; gas stabilizer is not for diesel engines | Diesel tractor, truck, generator | Same retailer source. Diesel treatment: expert judgment for the specific product. |
| Texas trailer annual safety inspection SB 1001 (85th Legislature, 2017) changed the weight line in the trailer inspection exemption from 4,500 lb to 7,500 lb (enrolled text checked). Farm trailers appear in a separate subsection, which was not read in full. The "October 2025 TxDMV update removed trailer inspection sections" claim in the first draft was not confirmed and is removed. | Gooseneck and utility trailers | https://capitol.texas.gov/tlodocs/85R/billtext/html/SB01001F.htm (checked); https://content.govdelivery.com/accounts/TXDMV/bulletins/1b39af8 (checked by search). Current status must be confirmed against Texas Transportation Code chapter 548 and TxDMV before the app states anything. (checked) |
| Trailer registration | Required for non-farm trailers on public roads | Any trailer on the road | TxDMV trailers page (https://www.txdmv.gov/motorists/buying-or-selling-a-vehicle/trailers) |
| Trailer tire age Several automakers say replace tires six years after the production date; tire makers say up to about 10 years. Age from the DOT date code: last four digits, week then year (checked by search). Sooner if cracked. | Trailer and truck tires, including spare | NHTSA has no fixed age rule and defers to manufacturers (search summary; NHTSA page not opened). A 6-year default in the app is expert judgment, editable. (checked) |
| Farm fuel storage, federal SPCC plan | Farm is covered if more than 1,320 gallons aboveground (containers of 55 gallons or more count at full shell capacity) or more than 42,000 gallons buried, and could reasonably discharge to US waters | Bulk diesel tank, gas tanks, drums | EPA farm fact sheet (https://www.epa.gov/sites/production/files/documents/spccfarms_fact_sheet.pdf), thresholds checked by search. The fact sheet says the WRRDA update changed applicability and self-certification, so confirm 40 CFR 112 and the WRRDA fact sheet before use (not opened). (checked) |
| SPCC self-certify | 1,320 to 10,000 gallons aboveground, with good spill history, may self-certify; above 10,000 gallons a professional engineer certifies | Same | Same EPA source (checked by search summary; WRRDA caveat above) |
| Single-container 660-gallon trigger | Appears in older EPA guidance; not confirmed for current farm rule | Single large tank | Not confirmed. Do not build on it. Check 40 CFR 112 before using. |
| Tractor PTO master shield Every PTO shaft (rear, mid or side) guarded by a master shield or other protective guarding. Tractors carry a rear master shield unless (b)(1)(iii) permits its removal. Warning signs: not checked | Tractors and PTO implements | 29 CFR 1928.57(b)(1) (https://www.ecfr.gov/current/title-29/subtitle-B/chapter-XVII/part-1928/subpart-D/section-1928.57), checked by search excerpts; the eCFR text controls. OSHA coverage on small farms is limited (not checked); the standard is still the right check. (checked) |
| Farm machinery depreciation class | Sources conflict: 7-year class for farm machinery; another source says most farm machinery placed in service after 2017 and new to the taxpayer is 5-year | Purchases | Rural tax and Michigan State extension sources (https://extension.msstate.edu/publications/understanding-farm-asset-depreciation-and-tax-implications); IRS Pub 946 (https://www.irs.gov/publications/p946). Unresolved (IRS Pub 946 not opened in this pass). Do not hard-code. |
| Hour and mile due logic | Rule with two triggers is due at whichever comes first | Any rule | App: packages/modules/equipment/src/domain/equipment.ts, `maintenanceDue` |
| Cost per hour and per mile of a candidate | Total acquisition cost divided by hours or miles | Candidates | App: packages/modules/equipment/src/domain/equipment-candidate.ts lines 72 and 82 |
| Miles per gallon | Tank-to-tank method; first fill excluded | Road vehicles | App: packages/modules/equipment/src/domain/equipment.ts, `fuelEfficiency` |
| Grease interval | Often every 10 hours on tractors and implements | Tractors, implements | Expert judgment, unverified. Use the manual. |
| Battery | Check and charge over winter; replace by age and test | Every machine | Expert judgment, unverified. |
| PTO speed | 540 rpm common in US tractors | PTO implements | Expert judgment, unverified. Check the implement label. |

Note for the builder: the app treats a missing "hours at the time" on a service as zero (equipment.ts line 286, `maintenanceDue`: `last?.hours ?? 0`; checked). A service logged without hours makes the next hour interval count from zero, which makes the rule look overdue at once on a machine with many hours. The service form allows the field to be blank (equipment-forms.tsx, "Hours at the time").

## 3. Persona A at work (the twenty-something)

**Goals.** Know what is due on every machine without opening each one. Stop paying twice for the same part. Compare a used truck with a new one on one number. Give the dad and the sitter a read-only view that needs no explanation. Export everything to a spreadsheet for the tax preparer.

**A normal day.** Opens the phone at the kitchen counter. The first screen shows three things: machines due in the next 14 days, machines down, and the hour meter of the tractor last read. A quick tap logs fuel from the pump. Nothing else is needed. At a desk in the evening, the laptop shows the fleet table with columns for hours, miles, last service, next due, cost to date and cost per hour of use, sortable. Keyboard shortcut to add a service. CSV export of maintenance and fuel for the year.

**A peak-season day (hay).** Logs bales per load on the phone from the field, with the tractor hour meter read off the dash in one photo. Sees that the baler passed its 100-hour mark at lunch and that a belt is on the shelf. Bulk-edits the day's fuel fills if the dad forgot. Wants an alert when the tractor is 10 hours from a service so the part is ordered before Saturday.

**First screen wants.** Due and overdue, with the reason ("every 200 hours, 14 hours left"). Machines down. Latest meter reading with its date. A single "read the meter" action. Not a dashboard of charts; she wants the due list first and charts one tap down.

**How she enters data.** Phone-first, one field per tap, numeric keypad, defaults from the last entry (the last hour reading, today's date, the last fuel price). Photos of the dash and the receipt, read by OCR into fields. She wants to paste a dealer's service invoice and have the parts list split out.

**What she expects the app to do.** Carry the craft: when she adds "Engine oil and filter" for a Kubota-class tractor, the app offers the manufacturer interval from a manual she uploads, or from a default with the source shown. Track part numbers per machine (oil filter, air filter, fuel filter, hydraulic filter, belts, tires) and link them to the shelf. Pull the warranty field. Send the reminder to her phone and the dad's phone, not to the sitter. Put registration and insurance renewals on the calendar 30 days ahead.

**What would make her distrust it.** A cost per hour that is wrong because the fuel log has no hours. A due date that moves every time the page loads. A service logged without an hour reading that quietly resets the count to zero. A machine that shows "in service" while its tire is cracked and nobody recorded it. Any figure she cannot trace to a row. A tax total that leaves out bulk diesel with no note of why.

## 4. Persona B at work (the old hand)

**How he does it today.** He knows the hour meter on the tractor by heart and checks it when he fuels. He keeps a pocket notebook for the year: the date, what he did, the hours. The truck registration is on the visor. The oil and filter for the tractor are on a list stuck to the barn door, with the number of the feed-store clerk who knows the part. The insurance card is in the glovebox. A wall calendar in the kitchen says "tags" and "trailer papers". He calls the mechanic and the dealer. He keeps the good receipts in a coffee can. He knows which machine is trouble.

**The few moments where a screen could beat his notebook.**

1. Fueling. The pump is by the barn. He types the hour meter and gallons on a phone that is already in his shirt pocket, with gloves off, in one screen. Faster than the notebook only if it is one tap for the number and one for save.
2. The due list at the start of the day. A printed sheet on the barn wall, or a kiosk tablet, saying "Tractor: oil and filter due at 412 hours, you are at 408." He reads it while the coffee brews. It must be bigger than a notebook line.
3. Hay season, when the baler has to be serviced in a hurry. The app says which part is on the shelf and the number of the supplier.
4. Tax time. He does not want to do this. A printed year sheet per machine, which his tax preparer or a family member can read, is worth more to him than any export.

**What he will accept.** A paper sheet, a wall screen, a text message, and a phone number that a family member answers and types for him. A single number field with a big "Save". A list he can read from the seat of the truck in full sun.

**What makes him quit.** A login or a code sent to an email he does not check. Any screen that asks him to pick from menus. Small type. A "Do you want to update?" prompt. Having to know the difference between an engine hour and a clock hour. Any entry where a mistake costs him his notebook history. Anything that calls his tractor "asset".

**Constraints.**

- Hands: work gloves, grease, dust. Targets at least 44 px, large numbers, a field that accepts a dictated or spoken entry if possible.
- Eyes: reading glasses. Type at least 18 px for the due list. High contrast.
- Sun: a cracked phone in bright light. A dark-on-light sheet print is readable; a glare screen is not.
- Signal: poor at the back pasture and the north pen. The entry must save with no signal and show "saved on this phone" in plain words.
- Shared devices: a barn tablet used by the dad and the sitter. No logins on the barn tablet. Each person's entry carries a name chosen from a short list.
- Logins: none on the barn screen. A link he opens once.

**What he needs said in his words.** "Hours", not "engine hours". "Oil change", not "maintenance event". "Due in 8 hours", not "maintenance window". "The truck papers", not "registration renewal". "Saved", not "synced". Use the names on the machines ("the Ford", "the gooseneck", "the baler") rather than IDs or model codes.

**Non-screen options.**

- Print: a one-page sheet per machine with the rules, the last service, the next due and a blank line for the next reading. Reprinted at each service. Fits in the glovebox.
- Wall screen: the due list on the barn kiosk, large type, with the date and hours shown.
- Text message: the app sends one text to the dad's phone when a machine is within 10 hours of service. The dad answers "done 412" and the entry is made by the dad.
- Phone call: he calls the family member who enters the hour reading. The persona A user enters, he confirms.

## 5. Requirements

| ID | Requirement | For | Priority | How to test | In the app today |
|---|---|---|---|---|---|
| EQUIP-R1 | A machine record holds name, category, make, model, year, serial or VIN, status, purchase date and price, and notes. | both | Must | Create a machine with each field; reload offline; all fields show. | Have. packages/modules/equipment/src/domain/equipment.ts (`equipmentSchema`). |
| EQUIP-R2 | A machine record holds attachments (manual, receipt, title, registration card) with a date and a type. | both | Must | Attach a PDF to a machine; open it offline. | Built 2026-12-13 (build step 15, spec decision 108): a machine's Papers tab holds photos of the manual, receipt, title and registration card, captioned, through the shared photo panel. |
| EQUIP-R3 | Hour and mile readings are logged per machine with a date, and the latest reading of each meter is shown on the machine and the fleet list. | both | Must | Log two readings; the newer one is the current value on the list. | Have. equipment.ts `latestReading`; equipment-screen.tsx meters tab. |
| EQUIP-R4 | A one-number entry for the hour meter takes at most two taps from the fleet list and works with the screen locked to one machine. | B | Must | Time the tap count on a 390-pixel phone; under 2 taps. | Built 2026-12-13 (build step 15, spec decision 108): a fleet row's meter button opens the reading with the box focused, so it is two taps; a fill with a higher hours or miles figure writes the reading beside it. |
| EQUIP-R5 | A maintenance rule takes an hour, mile or month trigger, or any combination, and is due at whichever comes first. | both | Must | Rule with 100 hours and 6 months; reading at 101 hours shows overdue on hours. | Have. equipment.ts `maintenanceDue`. |
| EQUIP-R6 | A service logged with no hour reading must not reset the next interval to zero. The form must ask for the hour reading or prefill it from the latest reading. | both | Must | Log service with hours blank on a machine at 300 hours with a 100-hour rule; next due must not show as 100. | Missing (checked). equipment.ts line 286 `(last?.hours ?? 0)`; equipment-forms.tsx "Hours at the time" optional. |
| EQUIP-R7 | A rule that is due on hours or miles appears on the calendar at the day it becomes overdue and also on the due list before then with the hours left. | both | Must | Rule overdue on hours but with a months date in the future still shows on the calendar and due list. | Partly (checked). Due list does. packages/modules/equipment/src/domain/calendar.ts `dueOn` (about lines 62-74) returns the months date whenever the rule has a months interval, so an overdue hour rule is hidden. Confirmed. |
| EQUIP-R8 | Maintenance due reminders reach the owner and members by email or push on a set lead time, per trigger, as the notification settings promise. | both | Must | Set a 10-hour lead time; with a rule within 10 hours, a notification is sent. | Missing. `maintenance_due` exists as a type (packages/core/src/entities/notification.ts line 30; settings screen) but no sender was found (checked: apps/web/app/api/cron has heat-check and weather only, and the weather route sends garden and calving alerts; no maintenance sender in apps/web/lib). Spec section 6 line 421 lists maintenance due as a default trigger. |
| EQUIP-R9 | Parts for each machine are recorded per service with part number, quantity and where it came from, and link to the shelf item when one exists. | both | Must | Record an oil filter with part number on a service; the shelf shows one filter less after a use. | Built 2026-12-13 (build step 16, spec decision 109): a service picks its parts from the shelf, each a line with how many; it is refused before saving when the shelf is short, each part comes off the shelf against the service, and deleting the service puts them back, with Undo. The free-text parts line stays for what is not on the shelf. |
| EQUIP-R10 | Engine parts (filters, belts, oil, hydraulic fluid) can be stocked on the supplies shelf with a reorder threshold. | both | Must | Add oil filter with threshold 1; using one triggers low stock. | Built 2026-12-13 (build step 16, spec decision 109): engine parts are a supplies category with a part number and the shelf's usual reorder line; the parts list shows the part number and what is on hand. |
| EQUIP-R11 | Fuel fills record gallons, date, meter, and optional cost, and a bulk-tank fill is distinct from a pump fill. Miles per gallon is shown only for fills with miles. | both | Must | Log a bulk fill with no cost; cost of operation excludes it and says so. | Partly. FuelLog (equipment.ts) has gallons, cost optional, hours or miles; no fuel type or source field (checked: equipment.ts 130-155; the cost comment explains bulk fills). |
| EQUIP-R12 | Each machine shows total cost of ownership for a chosen year, split into service and fuel. | A, both | Should | Export a year total; equals the sum of logs. | Have. equipment.ts `costOfOwnership`. Year filter not checked. |
| EQUIP-R13 | Registration, insurance and title expiry dates are stored per road vehicle and trailer and reminded 30 days ahead. | both | Must | Set a registration date; a reminder appears 30 days before. | Missing (checked). equipmentSchema (equipment.ts 30-60) has no expiry, registration or insurance fields. |
| EQUIP-R14 | Tire age (from the DOT date code) and tire condition are recorded per tire position with a warning when past the set age. | both | Should | Enter a DOT code; warning at the set age. | Missing. No tire fields. Candidates have a free-text tires field only (equipment-candidate.ts 44; checked). |
| EQUIP-R15 | A pre-use checklist per machine can be ticked from the phone with a date and a name, and a failed item opens a repair entry. | both | Should | Tick all items; record one failure; a repair line is created and linked. | Built 2026-12-13 (build step 15, spec decision 108): a machine carries a pre-use check, one item a line; each is ticked OK or Problem with a name and a day, a problem is a repair linked to the check, and the machine goes down unless that is unticked. Undo takes it all back. |
| EQUIP-R16 | Breakdowns and repairs are a record with date, machine, symptom, who fixed it, cost, and whether the machine is down until fixed. | both | Must | Mark a machine down with a reason; the fleet list shows "down" with the reason. | Built 2026-12-13 (build step 15, spec decision 108): Broke down writes a repair with its symptom; the machine is down with the open repairs as its reason until the last is fixed or deleted. A machine set down by hand is left alone. |
| EQUIP-R17 | Contacts for dealer and mechanic are linked to machines and used for repair records. | both | Should | Pick a mechanic from contacts on a repair; the contact shows on the machine. | Built 2026-12-13 (build step 15, spec decision 108): dealer and mechanic are contact tags, picked on the machine and shown with tap-to-call; a repair names who is fixing it, the machine's mechanic first. |
| EQUIP-R18 | Lending: a machine or tool lent to someone is recorded with who, when, when due back, and the condition on return. | both | Could | Lend the post-hole digger; it shows "out" on the list until returned. | Missing. |
| EQUIP-R19 | Every machine record and each reading or log can be undone once after a one-tap write, and deletion of a machine offers Undo. | both | Must | Delete a reading; Undo appears and restores it. | Have (checked). equipment-screen.tsx about 257-260 (reading delete Undo); machine-removal.ts 224-228 (machine removal Undo). |
| EQUIP-R20 | Fleet, due list, fuel and cost are readable with no signal, and a write made offline is saved and shows as saved on the phone. | both | Must | Airplane mode; log a meter reading; it shows and syncs later. | Have (local-first design, spec section 2). Not checked on device. |
| EQUIP-R21 | Fleet first load shows a loading state that reserves space, and an empty state with one action. | both | Must | Cold load; no blank screen; empty machine list names one action. | Partly (checked). fleet-screen.tsx line 298 is a text line ("Looking…"), not reserved space. Line 302 is the empty state with one action. Audit C11 says the header and empty-state buttons duplicate ("Add machine"), status not closed (docs/ux-audit-2026-12-09.md line 1361). |
| EQUIP-R22 | Any machine's due list, fleet and cost can be printed as a one-page sheet with the reading date and the hour meter. | B, both | Must | Print the fleet; one page per 30 machines; readings and dates visible. | Missing as far as checked. Spec section 5 CareGuide prints; spec section 6 says reports export to CSV. No equipment print view found (not checked). |
| EQUIP-R23 | Export CSV of maintenance, fuel and cost per machine for a chosen year, with dates and amounts. | A, both | Should | Export; totals match the screen. | Partly. Spec section 6 says all reports export to CSV; equipment export not checked. lib/csv.ts is used by reports-screen.tsx only (checked). |
| EQUIP-R24 | A candidate shows total acquisition cost, price per mile and per hour, with the sticker price shown secondary. | A, both | Must | Enter price, hours and additional costs; per-hour value equals total divided by hours. | Have. equipment-candidate.ts lines 72 and 82; candidate-panel.tsx. |
| EQUIP-R25 | A purchase can be turned into an equipment record in one tap, carrying price, seller and photos. | both | Must | Mark candidate purchased; equipment exists with the price. | Have per spec section 5.1 and candidates screen; not checked on device. |
| EQUIP-R26 | The squeeze chute and handling gear are equipment records with service and safety checks, and link to the tub and chute zone. | both | Should | Add the chute as a machine with a 12-month check. | Built 2026-12-13 (build step 15, spec decision 108): handling gear is a machine category, kept at a place (the tub and chute), with its own pre-use check; the place lists the gear kept there. |
| EQUIP-R27 | The sitter guide lists the machines that need care and the quirks of each, read-only. | both | Should | Open the sitter guide; the tractor's start procedure is listed. | Partly (checked). Spec section 5.10 (galaxy-farm-spec.md line 384) lists equipment quirks. The housesitting module has an equipment_quirks section key (packages/modules/housesitting/src/domain/care-guide.ts 48). Whether the text is pulled from equipment records is not checked. |
| EQUIP-R28 | Fuel storage above the federal threshold is flagged with a note to keep an SPCC plan. | both | Could | Enter a 2,000-gallon tank; flag shows. | Missing (checked). No SPCC or fuel-storage term in packages/modules/equipment or apps/web/app/(admin)/admin/equipment. |
| EQUIP-R29 | Each tractor and ATV or UTV records whether it has a roll-over protective structure (ROPS) and a working seat belt, and a used-machine candidate shows it as a condition line. | both | Should | Mark a used tractor with no ROPS; the candidate shows the flag before the decision. | Missing (checked): no ROPS or seat-belt field in equipmentSchema (equipment.ts 30-60) or in equipment-candidate.ts. Added in this pass; the need is expert judgment, unverified in the sources checked. (checked) |

## 6. Design

### 6.1 What both personas share

The same records under both views: machines, meter readings, maintenance rules, service logs, fuel fills, repairs, attachments, candidates and the shelf. Neither view gets its own copy. The owner's entries and the dad's entries land in the same table. The data model is already in place for most of this (packages/modules/equipment/src/domain/equipment.ts). What changes between the personas is what they see first and how many taps an entry costs.

### 6.2 The view for Persona A

Screens:

- Fleet: a table with sort, filters (due, down, in service), and columns for hours, miles, next due, cost per hour of use.
- Machine page: tabs for Meters, Maintenance, Service log, Fuel, Parts, Documents, Details.
- Due list: all machines, sorted by hours left.
- Candidates and roadmap, as now.
- Shelf (supplies), with engine parts category added.
- Export and reports.

First screen on the phone: "Due soon" (up to five rows, each with the reason and hours left), "Down" (if any), and a single row "Tractor 408.6 h, read today" with a "Read meter" button. Charts are one tap down.

Three frequent flows:

1. Log fuel at the pump. Open app (1 tap from home screen), tap "Fuel" (1), pick machine from recent (1), type gallons (keypad), tap save (1). Total 4 taps plus typing. Target: 4 taps.
2. Record a service. Tap machine in due list (1), tap "Record work done" (1), pick rule "Engine oil and filter" (1, prefilled hours from latest reading), type cost, tap save (1). Total 4 taps plus typing. Undo appears after save.
3. Read a meter during hay. Tap "Read meter" on the phone (1), choose machine (1), type hours (keypad), save (1). Total 3 taps plus typing.

### 6.3 The view for Persona B

Screens (as few as possible):

- Barn sheet: one screen, the "Machines" tab on the barn tablet and a phone link named "Machines". Lists each machine with name, current hours, and "due in N hours" or "overdue" in plain words. Each row has a single "Read" button that opens a number pad only.
- Machine card: one page per machine with the rules and last service in large type, and a Print button.
- Done button for a service with a plain checkbox list of what was done, then a number pad for hours, then Save.

First screen for him: a list of machines with the hours each one is at and whether it needs something. No menus. No charts. No totals. The dad or the sitter sees the same list with a link.

Three frequent flows:

1. Read and save a meter at the pump. Open the Machines link from a saved home-screen icon (1), tap the machine (1), type hours on the number pad (keypad), tap Save (1). Total 3 taps. Saves offline with a line "saved on this phone".
2. Mark oil done. Tap the machine (1), tap the job "Oil and filter" (1), confirm hours (keypad or preset from last reading), tap Done (1). Total 3 taps plus typing a number.
3. Check what is due this week. Open Machines (1), read the list. Zero taps if the sheet is printed and on the barn wall.

Type size and target size: body 18 px minimum, numbers 28 px, labels 16 px at minimum, targets 56 px for the main action and 44 px minimum for every other tap target. Contrast at least 7:1 on the due list. No gold, brass, or light grey text on white.

Hidden from him: cost per hour, miles per gallon, the candidates and roadmap, the export, the tax totals, the rules editor, attachments, and any setting. He can reach them, but nothing on his path needs them.

Printed or shown on the wall: one sheet per machine (rules, last service, next due, blank line for the next reading); the fleet due sheet, reprinted each Monday in hay season or on the first of the month in winter; the barn kiosk showing the due list with hours.

### 6.4 Verdict

Two views, one record set. Reason: the work is the same, but the person standing at the machine is different. Persona A records at a desk and a phone with a keyboard; Persona B records in a glove with a number pad and a printout on the wall. Putting both in one dense table makes him quit and bores her. A single view with a "simple" toggle still shows him the full menus under the toggle, which he will not use. Two thin views on top of one data model avoids duplicate entry.

What decides which view a person gets:

- The link or home-screen icon they open. The barn tablet and the "Machines" link open the simple view. The main app opens the full view.
- A role setting per member, default full for the owner and the dad, simple for the sitter, and simple for any person added with a "barn" role.
- Not the device alone. A phone in a shirt pocket may carry either view depending on the link. Let the person choose once on their own phone.

### 6.5 Wireframe sketches (phone width, 390 px)

Persona A, first screen:

```
+----------------------------------------+
| GalaxyFarm           Equipment    [+]  |
| [ Fleet ]  [ Due 3 ]  [ Down 0 ]        |
+----------------------------------------+
| DUE SOON                                |
| Tractor  oil + filter   14 h left  [>]  |
| Baler    belts          overdue   [>]  |
| Ford     tires check    in 6 weeks [>]  |
+----------------------------------------+
| METERS                                  |
| Tractor 408.6 h   read today  [Read]    |
| Ford    182,400 mi        [Read]        |
+----------------------------------------+
| [ Log fuel ]        [ Record work ]     |
+----------------------------------------+
| Charts, costs, candidates, export  >    |
+----------------------------------------+
```

Persona B, first screen (phone link or barn tablet):

```
+----------------------------------------+
|  MACHINES                               |
+----------------------------------------+
|  TRACTOR                                |
|  408 hours                              |
|  Oil and filter due in 4 hours          |
|                          [ READ ]       |
+----------------------------------------+
|  BALER                                  |
|  1,206 hours                            |
|  Overdue: belts                         |
|                          [ READ ]       |
+----------------------------------------+
|  FORD                                   |
|  182,400 miles                          |
|  Truck papers in 38 days                |
|                          [ READ ]       |
+----------------------------------------+
   saved on this phone    no signal ok
```

Text sizes: names 22 px, numbers 28 px, lines 18 px. Read button 56 px high.

## 7. Running it

Who enters what and when:

- Owner: meter readings at fueling, service entries, fuel fills, purchases, registrations.
- Dad: meter readings and service entries in hay season; receives the text when a machine is close to service.
- Sitter: reads the due list and the sitter guide; does not enter meter readings unless asked, and an entry from the sitter is shown as "sitter" on the record.
- Owner or dad: reviews the due list on Monday in season.

Set-up and defaults:

- Start with the machines, not the rules. Each machine gets one meter (hours for tractors and engines, miles for road vehicles).
- Ship with empty machine list and one prompt: "Add the tractor" with the category pre-set to vehicle.
- Rule templates for common jobs (oil and filter, air filter, fuel filter, grease, belts, tire check, registration) with an editable interval and a source label. A rule cannot be saved without a trigger (equipment.ts already refuses this).
- Default lead time: 10 hours for hour rules, 14 days for dates, 30 days for registration and insurance.

What the app does by itself:

- Calculates due from readings and services. Carries over: the count starts from the last service, so no manual reset.
- Puts due rules on the calendar (today only for overdue meter rules as now; see R7 for the change).
- Sends reminders (not present today; see R8).
- Drafts a parts reorder line when a shelf item goes below threshold (proposed; the supplies module has the low-stock check, notification sender not checked).
- Does not message any neighbor. Lending reminders go to the owner only.

What happens with no signal: every entry saves on the phone and shows as saved on this phone. The due list is computed from local data. Reminders wait for a signal and then send. The barn tablet shows the last synced time in words ("as of Tuesday 6 a.m.").

How each persona is brought on board in their first five minutes:

- Persona A: opens the app, adds the tractor, types the hour meter, adds one rule from a template, and sees the due list. Learns the fleet table from the laptop later.
- Persona B: the dad or the sitter opens the Machines link on the barn tablet, reads the list, and types the hours for the tractor. The owner sets the rule once. Hand the old hand a printed sheet on day one, not a login.

What the two personas hand to each other:

- He phones in the hour reading; she logs it, and the number is on her screen the same evening.
- She prints the due list for the week; he works from paper and calls with the readings.
- He tells the mechanic what he sees; she records the repair and the cost with the contact attached.
- She sends him the text "Tractor oil due in 4 hours"; he answers with the reading or with "done".

## 8. Gaps against the app today

1. No reminders leave the app for maintenance due (both). Evidence: `maintenance_due` is a type (packages/core/src/entities/notification.ts line 30) and a settings label, but the only cron routes are heat-check and weather (apps/web/app/api/cron). Smallest change: a daily job that calls `maintenanceDue` and sends the existing notifier an email for items within the lead time. (EQUIP-R8)
2. A service with blank hours resets the hour count to zero (both). Evidence: packages/modules/equipment/src/domain/equipment.ts, `maintenanceDue` (`last?.hours ?? 0`); equipment-forms.tsx "Hours at the time" optional. Smallest change: prefill from the latest hour reading and refuse save with no hours on an hour rule. (EQUIP-R6)
3. Parts have nowhere to live (both). Evidence: maintenance rule and log hold a free-text `parts` string (equipment.ts); spec 5.11 excludes engine-bearing equipment; SUPPLY_CATEGORIES has no parts category (packages/modules/supplies/src/domain/supply-item.ts). Smallest change: add an "engine parts" category to supplies and a part number field to the service log. (EQUIP-R9, R10)
4. Road papers have no fields (both). Evidence: equipmentSchema (equipment.ts) has VIN, purchase, photoKeys, notes; no registration, insurance, title or expiry. Spec 5.6 names attachments, which the schema also lacks. Smallest change: an expiry-date list per machine (name, date, file) and the reminder in gap 1. (EQUIP-R2, R13)
5. The calendar hides an overdue hour rule when a months date exists (A). Evidence: packages/modules/equipment/src/domain/calendar.ts `dueOn` returns the months date first. The due list shows the right answer, so the two disagree. Smallest change: make `dueOn` use the earlier of the months date and any overdue meter. (EQUIP-R7)
6. The old hand has no barn view of the fleet (B). Evidence: the fleet is one route, /admin/equipment (spec 7 line 514), behind the admin shell; the kiosk reads equipment only for the calendar (apps/web/app/(kiosk)/kiosk/calendar/calendar-board-screen.tsx). Smallest change: a "Machines" card on the kiosk showing name, hours and due in plain words, with a Read button. (EQUIP-R4, R22)
7. Empty equipment page has two buttons for one action (both). Evidence: docs/ux-audit-2026-12-09.md item C11 (no "fixed" line in the audit at line 1361); equipment roadmap and candidates are empty in real data (audit rows 2251 to 2253). Smallest change: hide the header button when the list is empty, per audit C11. (EQUIP-R21)
8. No breakdown or repair record (both). Evidence: status `down` only (equipment.ts EQUIPMENT_STATUSES); no reason, no repair, no contact link. Smallest change: a repair entry with symptom, date, cost and contact, and "down" pointing to it. (EQUIP-R16, R17)
9. Fuel has no source (bulk or pump) and no fuel type (both). Evidence: FuelLog in equipment.ts. A bulk fill with no price is excluded from cost silently (comment in equipment.ts says so). Smallest change: a "where" choice (pump or bulk) and a fuel type field, plus a note on the cost line saying how many fills have no price. (EQUIP-R11)
10. Chute and handling gear are not equipment (both). Evidence: the tub and chute is a `working_facility` zone (docs/property-layout.md line 28), so its inspections have no record. Smallest change: allow a machine record in the "tool" category to name the zone it lives in, starting with the squeeze chute. (EQUIP-R26)

Not ranked, noted: the depreciation class is unresolved in the sources (Section 2), so the app should not hard-code a class until the tax preparer confirms it. The lending and tire-age features are "Could" and "Should" and not in the top ten.

## 9. Questions for the owner

1. Does the farm store more than 1,320 gallons of fuel aboveground, in one place or in total across the place? Default: assume not and record the tank sizes anyway, so the flag can be turned on when the answer is yes.
2. Who reads the hour meters, and how often? Default: the owner reads at each fill; the dad reads in hay season; no daily reading is required.
3. Do the tractor and the other machines have hour meters, odometers, or both? Default: record whichever the machine has, and let the rule use hours for engines and miles for road vehicles.
4. Should engine parts (oil, filters, belts) be on the supplies shelf even though spec 5.11 leaves engine-bearing equipment out? Default: yes, as a parts category, so the shelf count matches the service log.
5. Does the farm have any employee besides the family? Default: family only; the pre-use and PTO checklists are still recorded for the sitter and any hired help.
6. Should lending to neighbors be tracked? Default: yes, as a simple out and in record with no billing.
7. Who should receive the maintenance texts: the owner, the dad, both? Default: both, with the sitter excluded.
8. Should the barn tablet show the fleet due list without a login? Default: yes, read-only, with the Machines link on the kiosk home, as the kiosk already reads other records.
9. Which road vehicles and trailers are on the farm, and which are registered as farm vehicles? Default: list each with its registration date and mark farm trailers so the Texas inspection rule is not shown where it does not apply. TxDMV confirmation is needed first (Section 2).
10. Keep the depreciation class open until the tax preparer names it. Default: record purchase price and date only.

**Overlaps with the other reports in this cluster (checked)**

- One calendar: maintenance rows already project onto the unified calendar (packages/modules/equipment/src/domain/calendar.ts), and frost and planting rows do too (garden-watch.ts). The calendar fix in R7 and the garden frost rows must use one calendar code path.
- Supplies shelf: engine parts (R9, R10) and garden sprays (GARDEN R7) both need a shelf category and a withholding or interval field. Spec 5.11 excludes engine-bearing equipment. Decide once, in the supplies module, for both.
- Tub and chute: a working_facility zone (docs/property-layout.md line 28) is also where the cattle reports put handling records. The chute as a machine (R26) and the cattle handling records should point at the same zone id.
- House sitter: the CareGuide equipment_quirks section (housesitting care-guide.ts 48) and the garden and animal sections of the same guide. One guide, not one per report.
- Printed weekly sheet: R22 (equipment) and GARDEN R15 want one page for the barn wall and the fridge. One print layout with sections.
- Staff and lending: "who entered it" uses the same actor id as garden and cattle entries (equipment-screen.tsx and garden-today-screen.tsx both pass an actor). Keep one actor list.
