# Herd records mapping

Every column of the old herd sheets (`docs/GLXY Herd Info.xlsx`, `docs/ZNT Herd Info.xlsx`) mapped to the app's data model. Nothing is imported; this records where each fact lives and how it shows.

Status key, as of this change:

- **modeled + shown**: stored and visible on the cow page, herd list, or calf record.
- **modeled, buried**: stored, but only reachable behind a disclosure or on another screen. Now surfaced.
- **missing**: not stored, or only as free text. See the notes for what was added or what is still open.

"Now" means after the papers work: migration `0065_cattle_papers.sql`, `herd-papers.ts`, the Papers card, the Papers table, and the by-year breeding history.

## Cow Info and Bull Info

| Sheet column | App field | Before | Now | Notes |
|---|---|---|---|---|
| Herd ID | `Animal.tagNumber` (`tagColor` for the tag) | modeled + shown | modeled + shown | Papers card and table lead with it. |
| Registered Name | `CattleProfile.registrations[].registeredName` | modeled, buried | modeled + shown | Was behind "Pedigree, papers, genetics, money". First paper carrying a name wins. |
| AMAA Reg. # | `registrations` where association is `Maine-Anjou` | modeled, buried | modeled + shown | Shown as `AMAA reg #`. |
| ACA Reg. # | `registrations` where association is `Chianina` or `Angus` | modeled, buried | modeled + shown | **Open question for Eli:** the registry list reads ACA as Chianina, but the ZNT sheet's ACA numbers look like Angus. Both are accepted; the paper's registry name is kept, so nothing is guessed. |
| Sire | `CattleProfile.sire` (`ParentRef`) | modeled, buried | modeled + shown | On-farm sire links by id. An outside sire shows the name and number from `ExternalAnimal`. |
| Dam | `CattleProfile.dam` (`ParentRef`) | modeled, buried | modeled + shown | As sire. |
| Embyo (Y/N) | `CattleProfile.embryo` (new, fallback) | missing | modeled + shown | Derived as yes when a calf's calving links to an `ET` breeding. Stored only for animals not born here. |
| % Maine (breed %) | `CattleProfile.breedComposition` via `describeComposition` | modeled + shown | modeled + shown | Shown as "½ Maine-Anjou" and similar. |
| DOB | `Animal.dob` (+ `dobIsEstimate`) | modeled + shown | modeled + shown | Read in UTC on the card, so it does not shift a day. |
| BW (birth weight) | `CalvingRecord.birthWeightLb` for a calf born here; `CattleProfile.birthWeightLb` (new, fallback) for animals bought in | modeled, buried | modeled + shown | The calving record already held it, but no calf page showed it. |
| Color | `Animal.color` (falls back to `CattleProfile.color`) | modeled + shown | modeled + shown | Two fields exist. The card reads the animal's. |
| Sex (C / B / H / S) | `Animal.sex` + `cattleClass` | modeled + shown | modeled + shown | Shown as cow, heifer, bull, steer, calf (class), not the raw sex. |
| H/S/P | `CattleProfile.hornStatus` (has `scurred`) | modeled, buried | modeled + shown | Papers chip spells it out. Edit form offers Horned / Scurred / Polled; `dehorned` stays readable for old rows. **Duplicate:** `Animal.horns` has no scurred and still drives the older animal editor. Consolidate later. |
| Comments | `Animal.notes` | modeled + shown | modeled + shown | Shown on the card and as the table's last column. |
| (Owner, customer cattle) | `Animal.ownerId` (contact) | modeled + shown | modeled + shown | Papers card and table show the owner for customer cattle. Nothing is hidden for them. |

## Breeding Info (by year)

| Sheet column | App field | Before | Now | Notes |
|---|---|---|---|---|
| Cow ID | `BreedingRecord.damId` | modeled + shown | modeled + shown | |
| Sire (of the cow) | `CattleProfile.sire` | modeled, buried | modeled + shown | |
| Dam (of the cow) | `CattleProfile.dam` | modeled, buried | modeled + shown | |
| % Maine (at breeding) | `CattleProfile.breedComposition` (current value only) | modeled, buried | modeled + shown | Stored as the current makeup, not a snapshot at each breeding. Accepted for now. |
| A.I. Sire | `BreedingRecord.bullId`, `semenInventoryId`, `sireExternalId`, or `sireName` | modeled, buried | modeled + shown | Sire of the first service of the attempt. |
| A.I. Date | `BreedingRecord.date` (method `AI`) | modeled, buried | modeled + shown | |
| Rebreed Sire / Rebreed Date | a later service in the same attempt (`serviceGroups`) | modeled, buried | modeled + shown | |
| Clean-Up (bull) | a later `natural` service in the attempt with `bullId` | modeled, buried | modeled + shown | Derived; no new field. |
| Due Date | `projectedDueDate` of the standing service | modeled, buried | modeled + shown | Shown only for an attempt not yet answered by a calving. |
| Comments (e.g. "flush", "twins DOA") | `BreedingRecord.notes`, and a second service's notes | modeled, buried | modeled + shown | Free text. See "flush" and "twins" below. |
| Flush (embryos collected and frozen) | `FlushRecord` (`flush_records`) | missing | modeled + shown | Donor, date, sire, and each embryo with where it went. The Flushes tab on the Breeding screen (spec decision 93). |
| Twins, DOA | `CalvingRecord.twin` | missing | modeled + shown | A second calf on the one calving, live or dead. A calf born dead keeps its sex and gets no animal (spec decision 93). |

## Calf Info

| Sheet column | App field | Before | Now | Notes |
|---|---|---|---|---|
| Calf ID | `Animal.tagNumber` (also `calfTag` on the calving record) | modeled + shown | modeled + shown | |
| Cow ID (dam) | `CalvingRecord.damId` | modeled + shown | modeled + shown | |
| Registered Name | `registrations[].registeredName` | modeled, buried | modeled + shown | |
| AMAA / ACAA reg | `registrations` | modeled, buried | modeled + shown | |
| Sire, Dam | `CattleProfile.sire` / `dam` | modeled, buried | modeled + shown | |
| Embryo? | `CattleProfile.embryo` (fallback) or an `ET` breeding via `CalvingRecord.breedingRecordId` | missing | modeled + shown | |
| Transfer Date | `BreedingRecord.date` of the `ET` service, or `CattleProfile.embryoTransferOn` (fallback) | missing | modeled + shown | |
| % | `breedComposition` | modeled + shown | modeled + shown | |
| DOB, BW, Color, Sex, H/S/P | as for Cow Info | | | |
| Price | `SaleRecord.price` (latest sale of the animal) | modeled, buried | modeled + shown | Shown on the card as Price. |
| Comments (sold to …) | `SaleRecord.counterpartyId` (contact) | modeled, buried | modeled + shown | "Sold to" on the card. Free-text buyers in the old comments are not imported. |
| (customer transfer) | `OwnershipChange` | modeled, buried | modeled, buried | Spec §78: a customer's cow is transferred, not sold. Her owner history is still on her timeline, not the card. Intentional. |

## Sheet7 (structure)

| Sheet column | App field | Before | Now | Notes |
|---|---|---|---|---|
| High tail head | `CattleProfile.structure.highTailHead` (new) | missing | modeled + shown | Structure section on the card; editable in the description form. |
| Size of calves | `CattleProfile.structure.calfSize` (new) | missing | modeled + shown | Free text, as the sheet writes it ("Average/Tall"). |
| Depth | `CattleProfile.structure.depth` (new) | missing | modeled + shown | Free text. |
| Length | `CattleProfile.structure.length` (new) | missing | modeled + shown | Free text. |
| Animal (name) | matched by `Animal.name` | | | Not imported. |

## Schema change

Migration `0065_cattle_papers.sql` adds four nullable columns to `cattle_profiles`: `structure` (jsonb), `embryo` (boolean), `embryo_transfer_on` (timestamptz), and `birth_weight_lb` (double precision). Each is a fallback. Facts already held by a calving, breeding, or sale record are read from there and are not duplicated.

## Still open

- ACA meaning (Chianina or Angus) for Eli to confirm.
- `Animal.horns` and `CattleProfile.hornStatus` both exist. The older animal editor still writes `Animal.horns`.
- The sheets were not imported, per the brief.
