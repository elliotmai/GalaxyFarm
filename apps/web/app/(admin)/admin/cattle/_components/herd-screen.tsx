"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import {
  ACTION_TILE_CLASS,
  Button,
  Checkbox,
  EmptyState,
  Modal,
  PlusIcon,
  SEGMENT_TRACK_CLASS,
  segmentClass,
  Select,
  TextArea,
  TextInput,
  toOptions,
  useConfirmDelete,
  useToast,
  useHashFlag,
  useHashSearch,
  useHashTab,
} from "@galaxy-farm/ui";
import {
  displayNameOr,
  ANIMAL_STATUSES,
  SAFETY_LEVEL_DEFAULTS,
  SEXES,
  animalSchema,
  animalsWithoutOutside,
  herdClash,
  assignmentInSlot,
  canMoveInto,
  encodeUlid,
  isOnFarm,
  moveToZone,
  zoneAssignmentSchema,
  type Animal,
  type AnimalStatus,
  type Contact,
  type TagColor,
  type SafetyLevel,
  type Sex,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";

import {
  animalsUnderWithdrawal,
  awaitingCalving,
  ourBreedings,
  breedsInUse,
  breedsOf,
  CATTLE_CLASS_LABELS,
  CATTLE_CLASS_SINGULAR,
  cattleClass,
  classCounts,
  damsThatHaveCalved,
  projectedDueDate,
  unclassified,
  withCalvesAtFoot,
  type BreedingRecord,
  type CalvingRecord,
  type CattleProfile,
  type GroupDropOff,
  type HealthRecord,
  carrierSummary,
} from "@galaxy-farm/module-cattle";

import { SpeciesTitle } from "@/app/(admin)/_components/species-switcher";
import { ViewToggle, type ViewChoice } from "@/app/(admin)/_components/view-toggle";
import {
  HerdIdentityFields,
  identityFields,
  type HerdIdentity,
} from "@/app/_components/herd-identity-fields";
import { SecondTag } from "@/app/_components/second-tag";
import { TagColorPicker } from "@/app/_components/tag-color-picker";
import {
  CATTLE_ACTIONS,
  CattleGlance,
} from "@/app/(admin)/admin/animals/_components/species-glance";
import { useMutations } from "@/lib/local/mutations";
import { animalHref, animalTitle } from "@/lib/animal-slug";
import { groupByPlace } from "@/lib/herd-places";
import { ownerBands } from "@/lib/owner-color";
import { TagTile } from "@/app/_components/tag-tile";
import { labelerFor } from "@/lib/cattle-names";
import { calvesHere, presentCowIds } from "@/lib/customer-calves";
import { herdMatchesSearch } from "@/lib/herd-search";
import { useGestationDays } from "@/lib/local/use-gestation-days";
import { useRecords } from "@/lib/local/use-records";
import { jumpTo } from "@/lib/jump";

import { ageLabel, flagFor, HerdRow, stripFor } from "./herd-row";
import { PapersTable } from "./papers-table";
import { RecordsWait } from "@/app/_components/records-wait";

/** What the herd's place pickers ask `canMoveInto` about: every animal here is cattle. */
const CATTLE = { species: "cattle" } as const;

/**
 * The herd (spec §5.1, §7).
 *
 * Cattle are the same `Animal` every other species uses — §2 is explicit that
 * there is no parallel model for client calves, which is what lets a boarded
 * calf run through the identical program pipeline as an own one. This screen
 * filters to `species: "cattle"` and nothing more.
 *
 * Moving an animal is the operation worth reading. It does not edit the
 * assignment: it closes one and opens another, so where a cow was in March
 * survives. History is free precisely because nothing is overwritten.
 *
 * The herd opens as ear tags grouped by where the cattle stand (look K3): our
 * own by name, a customer's by her number with her owner's band. The list is
 * the other way to see it, a list and not a table. Each row is the tag, the
 * name, one line and one chip (`herd-row.tsx`); everything else is on the
 * animal's own page or in the editor, which is a side panel on a laptop and a bottom sheet on a phone.
 * The class chips are the filter people reach for, and the rest of the filters
 * sit behind one button — with whatever is on always said out loud above the
 * list, so a narrowed herd never looks like a smaller one.
 */

const SEX_OPTIONS = toOptions(SEXES);
const STATUS_OPTIONS = toOptions(ANIMAL_STATUSES);
const SAFETY_OPTIONS = Object.values(SAFETY_LEVEL_DEFAULTS).map((level) => ({
  value: String(level.level),
  label: `${level.level} — ${level.label}`,
}));

/**
 * The filters that actually get used (issue #15).
 *
 * Every one of them is "" for off rather than undefined, because they are read
 * straight out of a `<select>` and a select has no undefined to give.
 */
interface Filters {
  readonly zoneId: string;
  readonly status: string;
  readonly sex: string;
  /** A cattle class — cow, bull, steer, calf — or "" for all of them. */
  readonly cattleClass: string;
  /** A breed name, or "" for all of them. */
  readonly breed: string;
  readonly safetyLevel: string;
  readonly withdrawnOnly: boolean;
  /** Only the animals with no pen recorded — what the alert line opens. */
  readonly unplacedOnly: boolean;
}

type Whose = "all" | "ours" | "customers";
type Layout = "tags" | "list" | "papers";

/** A customer's animal: boarded or brought for breeding, not ours. */
const isTheirs = (animal: Animal) => animal.ownership === "client";

const LAYOUTS: readonly ViewChoice<Layout>[] = [
  { key: "tags", label: "Tags" },
  { key: "list", label: "List" },
  // The papers table is for a desktop screen, so a phone is not offered it.
  { key: "papers", label: "Papers", wideOnly: true },
];

const WHOSE_TABS: readonly { readonly key: Whose; readonly label: string }[] = [
  { key: "all", label: "All" },
  { key: "ours", label: "Ours" },
  { key: "customers", label: "Customers'" },
];

const NO_FILTERS: Filters = {
  zoneId: "",
  status: "",
  sex: "",
  cattleClass: "",
  breed: "",
  safetyLevel: "",
  withdrawnOnly: false,
  unplacedOnly: false,
};

interface Draft {
  readonly name: string;
  /**
   * The pen or pasture. Required for a new animal.
   *
   * Everything on the place stands somewhere outdoors, and asking at the one
   * moment somebody is already thinking about the animal is the only way that
   * stays true — a pen asked for later is a pen filled in for the first three
   * animals and skipped for the next thirty.
   */
  readonly outsideZoneId: string;
  /** The barn or stall, if it is in one tonight. Optional, always. */
  readonly insideZoneId: string;
  readonly tagNumber: string;
  readonly tagColor: TagColor | undefined;
  readonly secondTag: string;
  readonly secondTagColor: TagColor | undefined;
  /** Whose herd: "" is ours, otherwise the owner's contact id. */
  readonly ownerId: string;
  readonly identity: HerdIdentity;
  readonly sex: Sex;
  readonly dob: string;
  readonly dobIsEstimate: boolean;
  readonly status: AnimalStatus;
  readonly safetyLevel: SafetyLevel;
  readonly safetyNotes: string;
  readonly notes: string;
}

const BLANK: Draft = {
  name: "",
  outsideZoneId: "",
  insideZoneId: "",
  tagNumber: "",
  tagColor: undefined,
  secondTag: "",
  secondTagColor: undefined,
  ownerId: "",
  identity: { color: "", marks: "", breed: "" },
  sex: "female",
  dob: "",
  dobIsEstimate: false,
  status: "active",
  safetyLevel: 2,
  safetyNotes: "",
  notes: "",
};

export function HerdScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  // Everything that narrows the herd lives in the hash: `q` (search), `whose`,
  // `layout`, and the filter fields `pen`, `status`, `sex`, `class`, `safety`,
  // `withdrawn`, `unplaced`. Breed is the one left in memory: it is a name, and
  // names never go in the address.
  const [search, setSearch] = useHashSearch("q");
  /**
   * Everybody on the place, our own cattle, or the customers' boarded and bred
   * ones. The herd opens on everybody, since a pasture holds both; the two
   * sides are run as different jobs, so each is one press away.
   */
  const [whose, setWhose] = useHashTab<Whose>("whose", ["all", "ours", "customers"], "all");
  /** Ear tags by place, the list, or the papers table (desktop only). */
  const [layout, setLayout] = useHashTab<Layout>("layout", ["tags", "list", "papers"], "tags");
  // The search is done here, not in the store: it has to find a name with its
  // accents, a tag written as "tag 75", an owner, and cattle that have left.
  const searching = search.trim() !== "";
  const { records: all, loading } = useRecords<Animal>("animals", { propertyId });
  // The herd unsearched, for the headcount, the class chips and the alert. A
  // count that shrank while somebody typed a name would stop being a count.
  const { records: everyone } = useRecords<Animal>("animals", { propertyId });
  const { records: zones } = useRecords<Zone>("zones", { propertyId });
  const [breed, setBreed] = useState("");
  const [zoneId, setZoneId] = useHashTab<string>(
    "pen",
    ["", ...zones.map((zone) => zone.id as string)],
    "",
  );
  const [status, setStatus] = useHashTab<string>(
    "status",
    ["", ...STATUS_OPTIONS.map((option) => option.value)],
    "",
  );
  const [sex, setSex] = useHashTab<string>(
    "sex",
    ["", ...SEX_OPTIONS.map((option) => option.value)],
    "",
  );
  const [classKey, setClassKey] = useHashTab<string>(
    "class",
    ["", ...Object.keys(CATTLE_CLASS_LABELS)],
    "",
  );
  const [safetyLevel, setSafetyLevel] = useHashTab<string>(
    "safety",
    ["", ...SAFETY_OPTIONS.map((option) => option.value)],
    "",
  );
  const [withdrawnOnly, setWithdrawnOnly] = useHashFlag("withdrawn");
  const [unplacedOnly, setUnplacedOnly] = useHashFlag("unplaced");
  const filters: Filters = {
    zoneId,
    status,
    sex,
    cattleClass: classKey,
    breed,
    safetyLevel,
    withdrawnOnly,
    unplacedOnly,
  };
  /** The filter modal and the chips write through here, as they always did. */
  function setFilters(next: Filters) {
    setZoneId(next.zoneId);
    setStatus(next.status);
    setSex(next.sex);
    setClassKey(next.cattleClass);
    setBreed(next.breed);
    setSafetyLevel(next.safetyLevel);
    setWithdrawnOnly(next.withdrawnOnly);
    setUnplacedOnly(next.unplacedOnly);
  }
  const { records: contacts } = useRecords<Contact>("contacts", { propertyId });
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", { propertyId });
  // Needed to see past a recipient to the donor: a donor whose every calf came
  // out of a recip has still had calves, and is a cow.
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", { propertyId });
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", { propertyId });
  const { records: health } = useRecords<HealthRecord>("healthRecords", { propertyId });
  // Breed lives on the profile rather than the animal, because most of what a
  // profile holds is breeding information and this is the same conversation.
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", { propertyId });
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", { propertyId });

  // Which zones are indoor, so an assignment's slot can be read off its zone
  // rather than trusted from the row — a legacy `primary` row has to count
  // against the slot its zone implies, or the rule misses it entirely.
  const indoorZoneIds = useMemo(
    () => new Set(zones.filter((zone) => zone.indoor).map((zone) => zone.id)),
    [zones],
  );

  const cattle = all.filter((animal) => animal.species === "cattle");
  const allCattle = useMemo(
    () => everyone.filter((animal) => animal.species === "cattle"),
    [everyone],
  );
  const penView = filters.zoneId !== "";
  // The customers' side is the cows of theirs that are here now; the rest of
  // a customer's herd lives on their own page (Eli, 2026-12-02).
  const onSide = (animal: Animal) =>
    penView ||
    (whose === "customers"
      ? isTheirs(animal) && isOnFarm(animal)
      : whose === "ours"
        ? !isTheirs(animal)
        : !isTheirs(animal) || isOnFarm(animal));
  // The side being looked at, or all of them in a pen. Counts and the alert
  // read this, so "12 steers" means 12 of ours on the ours side.
  const herd = useMemo(() => allCattle.filter(onSide), [allCattle, penView, whose]);
  const ownerName = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact.name] as const)),
    [contacts],
  );
  /** A customer's cow by her owner's last name: "Waller 52" (Eli, 2026-12-01). */
  const label = useMemo(() => labelerFor(contacts), [contacts]);
  const ownerOf = (animal: Animal) =>
    isTheirs(animal)
      ? ((animal.ownerId === undefined ? undefined : ownerName.get(animal.ownerId)) ??
        "Owner not recorded")
      : undefined;
  // The band on a customer's tag: her owner's last name, in that owner's color.
  const bandOf = useMemo(() => ownerBands(allCattle, contacts), [allCattle, contacts]);
  const theirsOnFarm = allCattle.filter((animal) => isTheirs(animal) && isOnFarm(animal)).length;
  const oursOnFarm = allCattle.filter((animal) => !isTheirs(animal) && isOnFarm(animal)).length;

  // Whoever is held back by a withdrawal today. Computed once for the whole
  // list rather than per row: it reads every health record, and doing that
  // inside a filter would read them once per animal.
  const withheld = useMemo(
    () => new Set(animalsUnderWithdrawal(health, new Date()).map((entry) => entry.animalId)),
    [health],
  );

  /**
   * The zone an animal is standing in now, by animal.
   *
   * An animal has an outside pen and an inside pen at once (§5.1), so "in this
   * pen" is a membership test, not an equality one — filtering on the first
   * open assignment would hide a cow from her own barn.
   */
  const openZonesByAnimal = useMemo(() => {
    const map = new Map<Ulid, Set<Ulid>>();
    for (const assignment of assignments) {
      if (assignment.periodTo !== undefined) continue;
      const existing = map.get(assignment.animalId) ?? new Set<Ulid>();
      existing.add(assignment.zoneId);
      map.set(assignment.animalId, existing);
    }
    return map;
  }, [assignments]);

  /**
   * Fixed for one render, so an animal cannot change class mid-list.
   *
   * A calf a day short of a year is a calf in the count, in the filter and in
   * its own row, and reading the clock three times could disagree on the
   * morning of its birthday.
   */
  const asOf = useMemo(() => new Date(), []);

  // A heifer becomes a cow by calving, not by aging — so the calvings decide
  // which of the two a female is. Built from the records rather than a flag, so
  // a calving entered or corrected moves her without anything else to remember.
  const calved = useMemo(() => damsThatHaveCalved(calvings, breedings), [calvings, breedings]);

  // The farm's own gestation length (Settings), for every projected due date.
  const gestationDays = useGestationDays(propertyId);

  // When each cow inside her calving window is due — the earliest, should a
  // record ever leave her with two. Built from `awaitingCalving` so a cow that
  // has calved drops off the list instead of being "due" with a calf at side.
  const dueByAnimal = useMemo(() => {
    const map = new Map<Ulid, Date>();
    for (const record of awaitingCalving(ourBreedings(breedings, everyone), calvings, asOf, {
      defaultGestationDays: gestationDays,
    })) {
      const due = projectedDueDate(record, gestationDays);
      const was = map.get(record.damId);
      if (was === undefined || due < was) map.set(record.damId, due);
    }
    return map;
  }, [breedings, everyone, calvings, asOf, gestationDays]);
  const classOf = (animal: Animal) =>
    cattleClass(animal, asOf, { hasCalved: calved.has(animal.id) });

  /*
   * Indexed once, not scanned per row.
   *
   * Both of these are read by the list for every animal it draws, and both
   * used to be a `find` over a whole table to answer for one of them — so the
   * herd list cost animals × profiles and animals × assignments, on every
   * render, including every keystroke in the search box. Assignments is the
   * table that grows fastest here, because it holds every move ever made
   * rather than where things are now, so the scan somebody would notice first
   * is the one that gets slower every time an animal is moved.
   *
   * Each map keeps the *first* match, which is what `find` returned: an animal
   * is in an outside pen and an inside pen at once (§5.1), and the row has
   * always shown whichever assignment was written first.
   */
  const profileByAnimal = useMemo(() => {
    const map = new Map<Ulid, CattleProfile>();
    for (const profile of profiles)
      if (!map.has(profile.animalId)) map.set(profile.animalId, profile);
    return map;
  }, [profiles]);

  const openZoneByAnimal = useMemo(() => {
    const byId = new Map(zones.map((zone) => [zone.id, zone]));
    const map = new Map<Ulid, Zone | undefined>();
    for (const assignment of assignments) {
      if (assignment.periodTo !== undefined) continue;
      if (map.has(assignment.animalId)) continue;
      map.set(assignment.animalId, byId.get(assignment.zoneId));
    }
    return map;
  }, [assignments, zones]);

  const profileOf = (animalId: Ulid) => profileByAnimal.get(animalId);

  const currentZone = (animalId: Ulid) => openZoneByAnimal.get(animalId);

  /**
   * Cattle on the place with no pen recorded.
   *
   * Records written before the form asked for one, mostly. Shown rather than
   * fixed silently: which pen an animal is in is a fact about the world that
   * only somebody who has looked knows.
   */
  // A customer's calf at side is here exactly when its dam is, as on their page
  // and the customers list; it has no pen of its own to be missing.
  const calfPresence = useMemo(() => {
    const presence = new Map<Ulid, "here" | "home">();
    const calves = calvesHere({
      animals: everyone.filter(isTheirs),
      profiles,
      calvings,
      asOf,
      presentIds: presentCowIds(dropOffs, asOf),
      label,
    });
    for (const calf of calves) presence.set(calf.id, calf.here ? "here" : "home");
    return presence;
  }, [everyone, profiles, calvings, dropOffs, asOf, label]);

  const unplaced = useMemo(
    () =>
      new Set(
        animalsWithoutOutside(herd, assignments, indoorZoneIds).filter(
          (id) => !calfPresence.has(id),
        ),
      ),
    [herd, assignments, indoorZoneIds, calfPresence],
  );

  const animals = cattle.filter((animal) => {
    // A search looks at both sides and at cattle that have left, so a departed
    // customer's cow is found by name or tag rather than only on her owner's
    // page. The counts above stay on the side being looked at.
    if (!searching && !onSide(animal)) return false;
    if (
      searching &&
      !herdMatchesSearch(
        animal,
        search,
        animal.ownerId === undefined ? undefined : ownerName.get(animal.ownerId),
      )
    ) {
      return false;
    }
    if (
      filters.zoneId !== "" &&
      !(openZonesByAnimal.get(animal.id)?.has(filters.zoneId as Ulid) ?? false)
    ) {
      return false;
    }
    if (filters.status !== "" && animal.status !== filters.status) return false;
    if (
      filters.breed !== "" &&
      !breedsOf(profileOf(animal.id) ?? {}).some(
        (breed) => breed.toLowerCase() === filters.breed.toLowerCase(),
      )
    ) {
      return false;
    }
    if (filters.sex !== "" && animal.sex !== filters.sex) return false;
    if (filters.cattleClass !== "" && classOf(animal) !== filters.cattleClass) return false;
    if (filters.safetyLevel !== "" && String(animal.safetyLevel) !== filters.safetyLevel) {
      return false;
    }
    if (filters.withdrawnOnly && !withheld.has(animal.id)) return false;
    if (filters.unplacedOnly && !unplaced.has(animal.id)) return false;
    return true;
  });

  // Counted over the whole herd, not the filtered list: these are what the
  // filter is chosen *from*, and counts that shrank as they were used would
  // leave nothing to go back to.
  const counts = useMemo(() => classCounts(herd, asOf, calved), [herd, asOf, calved]);
  const unsexed = useMemo(() => unclassified(herd, asOf), [herd, asOf]);
  /** Head on the place — the number the Pen Board and the rosters count. */
  const head = allCattle.filter(isOnFarm).length;

  /** What is on, in the words the controls use — shown even when folded. */
  const activeFilters = [
    filters.zoneId === ""
      ? undefined
      : `Pen: ${zones.find((zone) => zone.id === filters.zoneId)?.name ?? "a pen"}`,
    filters.status === "" ? undefined : `Status: ${filters.status}`,
    filters.sex === "" ? undefined : `Sex: ${filters.sex}`,
    filters.cattleClass === ""
      ? undefined
      : CATTLE_CLASS_LABELS[filters.cattleClass as keyof typeof CATTLE_CLASS_LABELS],
    filters.breed === "" ? undefined : `Breed: ${filters.breed}`,
    filters.safetyLevel === "" ? undefined : `Level ${filters.safetyLevel}`,
    filters.withdrawnOnly ? "Under withdrawal" : undefined,
    filters.unplacedOnly ? "No pen recorded" : undefined,
  ].filter((entry): entry is string => entry !== undefined);

  /** How many of those live behind the Filters button rather than the chips. */
  const panelFilters = activeFilters.length;

  const mutations = useMutations<Animal>("animals", "animals", animalSchema, propertyId, actorId);
  const placements = useMutations<ZoneAssignment>(
    "zoneAssignments",
    "zoneAssignments",
    zoneAssignmentSchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const router = useRouter();

  const [editing, setEditing] = useState<Animal | undefined>();
  const [draft, setDraft] = useState<Draft | undefined>();
  const [errors, setErrors] = useState<Record<string, string>>({});

  /** Pens and pastures — everywhere an animal can live outdoors. */
  const outsideZoneOptions = zones
    .filter((zone) => zone.active && !zone.indoor && canMoveInto(CATTLE, zone))
    .map((zone) => ({
      value: zone.id,
      label: zone.type === "off_site" ? `${zone.name} (off site)` : zone.name,
    }));

  /** Barns and stalls. Never the only place an animal is. */
  const insideZoneOptions = zones
    .filter((zone) => zone.active && zone.indoor && canMoveInto(CATTLE, zone))
    .map((zone) => ({ value: zone.id, label: zone.name }));

  const zoneOptions = zones
    .filter((zone) => zone.active)
    .map((zone) => ({ value: zone.id, label: zone.name }));

  function startCreate(ownerId = "") {
    setEditing(undefined);
    // Only ours are added here; a customer's cow is added on their page.
    setDraft({ ...BLANK, ownerId });
    setErrors({});
  }

  // `?add=1` lands on the add form — the Animals list's "Add animal" comes
  // here rather than keeping a second add form. Read once, off `window`
  // rather than `useSearchParams`, so the page needs no Suspense boundary;
  // the flag is then dropped from the address so a reload does not reopen it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("add") !== "1") return;
    // A customer's cow is added on their page, so an old link that names an
    // owner goes there instead.
    const owner = params.get("owner");
    if (owner !== null && owner !== "") {
      window.location.replace(`/admin/contacts?open=${encodeURIComponent(owner)}`);
      return;
    }
    startCreate();
    params.delete("add");
    params.delete("owner");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest === "" ? "" : `?${rest}`}`,
    );
    // Mount only: this is a way in, not a state to keep in step with.
  }, []);

  function startEdit(animal: Animal) {
    setEditing(animal);
    setDraft({
      name: animal.name ?? "",
      tagNumber: animal.tagNumber ?? "",
      tagColor: animal.tagColor,
      secondTag: animal.secondTag ?? "",
      secondTagColor: animal.secondTagColor,
      ownerId: animal.ownership === "client" ? (animal.ownerId ?? "") : "",
      identity: {
        color: animal.color ?? "",
        marks: animal.marks ?? "",
        breed: animal.breed ?? "",
      },
      sex: animal.sex,
      // The input wants yyyy-mm-dd; slicing the ISO string is exact for a date
      // that was stored at UTC midnight, which is how a date-only field lands.
      dob: animal.dob === undefined ? "" : animal.dob.toISOString().slice(0, 10),
      dobIsEstimate: animal.dobIsEstimate,
      status: animal.status,
      safetyLevel: animal.safetyLevel,
      safetyNotes: animal.safetyNotes ?? "",
      notes: animal.notes ?? "",
      // Where she is now, so opening the form does not read as "nowhere".
      outsideZoneId:
        assignmentInSlot(assignments, animal.id, "outside", indoorZoneIds)?.zoneId ?? "",
      insideZoneId: assignmentInSlot(assignments, animal.id, "inside", indoorZoneIds)?.zoneId ?? "",
    });
    setErrors({});
  }

  async function save() {
    if (draft === undefined) return;

    // Checked before anything is written. The rule is about the assignment
    // rather than a column on the animal, so no schema can state it — which
    // is exactly why it has to be said here rather than left to the save.
    //
    // Only for a new animal on the place. A customer's cow at home, one still
    // coming or one sold stands in no pen of ours, and an animal already on
    // file with no pen must still be editable: refusing every edit until a pen
    // was picked is what made cattle look uneditable (Eli, 2026-12-01). The
    // herd screen flags those with no pen separately.
    if (editing === undefined && isOnFarm(draft) && draft.outsideZoneId === "") {
      setErrors({ outsideZoneId: "Every animal on the place stands somewhere outdoors" });
      return;
    }

    // Color is required on every add and edit (Eli, 2026-12-01): with no
    // tag it is how she is told apart.
    if (draft.identity.color.trim() === "") {
      setErrors({ color: "Give her color" });
      return;
    }

    // Whose herd she is in. An edit keeps her owner: moving her to another
    // herd is its own action on her page, so it leaves a record of the move.
    const ownerId =
      editing === undefined
        ? draft.ownerId === ""
          ? undefined
          : (draft.ownerId as Ulid)
        : editing.ownership === "client"
          ? editing.ownerId
          : undefined;
    const ownership = ownerId === undefined ? ("own" as const) : ("client" as const);
    const identity = identityFields(draft.identity);
    const tagNumber = draft.tagNumber.trim() === "" ? undefined : draft.tagNumber.trim();

    // No two in one herd share tag color, number, color and marks.
    const clash = herdClash(
      { ownership, ownerId, tagColor: draft.tagColor, tagNumber, ...identity },
      everyone,
      editing?.id,
    );
    if (clash !== undefined) {
      const message = `${label(clash)} is already in this herd with the same tag, color and marks. Add marks that tell them apart.`;
      setErrors({ tagNumber: message, marks: message });
      return;
    }

    const fields = {
      species: "cattle" as const,
      sex: draft.sex,
      dobIsEstimate: draft.dobIsEstimate,
      status: draft.status,
      ownership,
      ...(ownerId === undefined ? {} : { ownerId }),
      ...identity,
      safetyLevel: draft.safetyLevel,
      photoKeys: editing?.photoKeys ?? [],
      ...(draft.name.trim() === "" ? {} : { name: draft.name.trim() }),
      ...(draft.tagNumber.trim() === "" ? {} : { tagNumber: draft.tagNumber.trim() }),
      // Always said, even when empty, so clearing a color or the second tag
      // on an edit actually clears it rather than leaving the old one.
      tagColor: draft.tagColor,
      secondTag: draft.secondTag.trim() === "" ? undefined : draft.secondTag.trim(),
      secondTagColor: draft.secondTag.trim() === "" ? undefined : draft.secondTagColor,
      ...(draft.dob === "" ? {} : { dob: new Date(`${draft.dob}T00:00:00Z`) }),
      ...(draft.safetyNotes.trim() === "" ? {} : { safetyNotes: draft.safetyNotes.trim() }),
      ...(draft.notes.trim() === "" ? {} : { notes: draft.notes.trim() }),
    };

    const result =
      editing === undefined
        ? await mutations.create(fields)
        : await mutations.update(editing.id, fields);

    if (!result.ok) {
      setErrors(
        result.error.kind === "validation"
          ? Object.fromEntries(
              result.error.issues.map((issue) => [
                String(issue.path[0]),
                humanizeValidationMessage(issue.message),
              ]),
            )
          : { name: "Could not save. Check the fields and try again." },
      );
      return;
    }

    // The placement, after the animal exists. Both slots go through the same
    // move as every other, so an edit that changes a pen closes the old
    // assignment rather than overwriting it and losing where she was.
    //
    // Her unweaned calves go where she goes (§6), worked out against where
    // everybody stood *before* this save, so a calf still beside her old pen
    // is recognized as hers to bring.
    const animalId = editing?.id ?? (result.value as Animal).id;
    const party = withCalvesAtFoot([animalId], {
      animals: everyone,
      profiles,
      calvings,
      assignments,
      indoorZoneIds,
      asOf: new Date(),
    });
    for (const member of party) {
      if (draft.outsideZoneId !== "") await placeIn(member.animalId, draft.outsideZoneId as Ulid);
      if (draft.insideZoneId !== "") await placeIn(member.animalId, draft.insideZoneId as Ulid);
    }

    show(
      editing === undefined
        ? {
            message: "Animal added",
            tone: "success",
            // The way to her page, while it is still known which one she is (audit B17).
            action: { label: "Open", onAct: () => router.push(`/admin/cattle/${animalId}`) },
          }
        : { message: "Animal saved", tone: "success" },
    );
    setDraft(undefined);
    setEditing(undefined);
  }

  /**
   * Put an animal in a zone, quietly.
   *
   * The same `moveToZone` every move on the place goes through — which is
   * what makes it a no-op when she is already there, rather than a second
   * identical row, and what repairs a slot that somehow holds two.
   */
  async function placeIn(animalId: Ulid, zoneId: Ulid) {
    const zone = zones.find((candidate) => candidate.id === zoneId);
    if (zone === undefined) return;

    const at = new Date();
    const { closed, opened } = moveToZone(
      assignments,
      {
        id: encodeUlid(at.getTime()) as Ulid,
        propertyId,
        createdAt: at,
        updatedAt: at,
        animalId,
        zoneId,
        indoor: zone.indoor,
        at,
      },
      indoorZoneIds,
    );

    for (const entry of closed) {
      await placements.update(entry.id, { periodTo: entry.periodTo });
    }
    if (opened !== undefined) await placements.create(opened);
  }

  async function remove(animal: Animal) {
    const open = assignments.filter((a) => a.animalId === animal.id && a.periodTo === undefined);

    const confirmed = await confirmDelete({
      // An animal is an aggregate root: everything about it — weights,
      // treatments, breedings — hangs off this record (§4.5 clause 3).
      tier: "typed",
      recordName: displayNameOr(animal, "this animal"),
      entity: "animal",
      dependents: open.map((assignment) => ({
        entity: "Zone assignment",
        label: zones.find((zone) => zone.id === assignment.zoneId)?.name ?? "a zone",
        effect: "deleted" as const,
      })),
      consequence:
        "Everything recorded about this animal goes to Trash with it, and can be restored.",
    });

    if (!confirmed) return;

    const result = await mutations.remove(animal.id);
    if (!result.ok) {
      show({ message: "Could not delete that animal", tone: "danger" });
      return;
    }

    show({
      message: `${displayNameOr(animal, "Animal")} deleted`,
      action: { label: "Undo", onAct: () => void mutations.restoreRecord(animal.id) },
    });
  }

  const [filtersOpen, setFiltersOpen] = useState(false);

  /** Why Save is off, said beside it. Same rules `save()` enforces. */
  const saveBlocked =
    draft === undefined
      ? undefined
      : draft.identity.color.trim() === ""
        ? "Give her color to save."
        : editing === undefined && isOnFarm(draft) && draft.outsideZoneId === ""
          ? "Pick her pen to add her. Use Off site if she is away."
          : undefined;

  /** The name a row is listed under: a customer's cow by what she is called, ours by her own name. */
  const titleOf = (animal: Animal) => (isTheirs(animal) ? label(animal) : animalTitle(animal));

  /** The flag each row would show, computed once for the list's grouping. */
  const flagOf = (animal: Animal) =>
    flagFor({
      animal,
      withdrawn: withheld.has(animal.id),
      unplaced: unplaced.has(animal.id),
      atSide: calfPresence.get(animal.id),
      due: dueByAnimal.get(animal.id),
      now: asOf,
    });

  /**
   * What wants somebody today: a withdrawal, a handful, a calving due or
   * overdue. These lead the list, so the herd opens on what
   * to do rather than on whoever sorts first.
   */
  const needsAttention = (animal: Animal): boolean => {
    const flag = flagOf(animal);
    if (flag === undefined) return false;
    return (
      flag.kind === "safety" ||
      (flag.kind === "pill" && (flag.tone === "danger" || flag.tone === "action"))
    );
  };

  const attention = search === "" ? animals.filter(needsAttention) : [];
  const attentionIds = new Set(attention.map((animal) => animal.id));
  const rest = animals.filter((animal) => !attentionIds.has(animal.id));

  /**
   * The list as drawn: "Needs attention" first when anything is in it. Then one
   * block per owner on the customers' side, owners in name order; on our side
   * and in a pen, one block, split by first letter once the herd is long enough
   * that scrolling to a name is the slow part.
   */
  const LETTER_SPLIT_AT = 40;
  const restGroups: readonly {
    readonly key: string;
    readonly title?: string | undefined;
    readonly animals: readonly Animal[];
  }[] =
    whose === "customers" && !penView
      ? [
          ...rest
            .reduce((byOwner, animal) => {
              const name = ownerOf(animal) ?? "Owner not recorded";
              byOwner.set(name, [...(byOwner.get(name) ?? []), animal]);
              return byOwner;
            }, new Map<string, Animal[]>())
            .entries(),
        ]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([name, rows]) => ({ key: name, title: name, animals: rows }))
      : rest.length <= LETTER_SPLIT_AT
        ? [{ key: "all", animals: rest }]
        : [
            ...rest
              .reduce((byLetter, animal) => {
                const letter = titleOf(animal).charAt(0).toUpperCase();
                const key = /[A-Z]/.test(letter) ? letter : "other";
                byLetter.set(key, [...(byLetter.get(key) ?? []), animal]);
                return byLetter;
              }, new Map<string, Animal[]>())
              .entries(),
          ]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([letter, rows]) => ({ key: letter, title: letter, animals: rows }));

  const listGroups: readonly {
    readonly key: string;
    readonly title?: string | undefined;
    readonly animals: readonly Animal[];
  }[] =
    attention.length === 0
      ? restGroups
      : [{ key: "attention", title: "Needs attention", animals: attention }, ...restGroups];

  /**
   * The herd as ear tags, by where they stand. Inside a place, whoever wants
   * somebody today comes first, then our own by name, then the customers' by
   * owner and number.
   */
  const tagOrder = [...animals].sort(
    (left, right) =>
      Number(!attentionIds.has(left.id)) - Number(!attentionIds.has(right.id)) ||
      Number(isTheirs(left)) - Number(isTheirs(right)) ||
      titleOf(left).localeCompare(titleOf(right), undefined, { numeric: true }),
  );
  // A pen picked in Filters is one group under that pen's name: whoever is in
  // it is in it, whichever of her two places she would otherwise be drawn under.
  const placeGroups = penView
    ? [
        {
          key: filters.zoneId,
          title: zones.find((zone) => zone.id === filters.zoneId)?.name ?? "This pen",
          animals: tagOrder,
        },
      ]
    : groupByPlace(tagOrder, zones, assignments);

  /** Letter jumps, shown only where the list is split by letter. */
  const letterJumps =
    restGroups.length > 1 && restGroups[0]?.title?.length === 1 ? restGroups : undefined;

  /** The one line under a name: what she is, how old, where. */
  function lineFor(animal: Animal): string {
    const name = classOf(animal);
    return [
      name === undefined ? animal.sex : CATTLE_CLASS_SINGULAR[name],
      ageLabel(animal, asOf),
      currentZone(animal.id)?.name,
      // In a pen the two sides are mixed, so a customer's cow says whose she is.
      // A customer's cow always says whose she is, grouped or not, so a
      // search or a pen never shows her as somebody's without the name.
      isTheirs(animal) ? ownerOf(animal) : undefined,
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(" · ");
  }

  /** Chips for the class row: the whole herd, then each class with its count. */
  const chips = [
    { key: "", label: "All", count: undefined as number | undefined },
    ...counts.map((entry) => ({ key: entry.cattleClass, label: entry.label, count: entry.count })),
  ];

  /** The name box of the add and edit sheet. Where it goes depends on whose she is. */
  const nameField =
    draft === undefined ? null : (
      <TextInput
        label="Name"
        value={draft.name}
        error={errors["name"]}
        hint="What you call it. A tag number is enough on its own."
        onChange={(event) => setDraft({ ...draft, name: event.target.value })}
      />
    );

  if (loading) return <RecordsWait label="Loading the herd…" />;

  return (
    <div className="flex flex-col gap-density">
      {/* The species switch and the tabs are the layout's (look K3); this names the page. */}
      <SpeciesTitle current="/admin/cattle" detail={`${head} head`} />

      {/*
        One toolbar, not two rows (audit, 2026-12-14: five rows stood above
        the first tag). Finding and adding on the left; whose, and how they
        are drawn, on the right. It is one line where the page is wide enough
        for both halves (a container query, so the rail's width is counted),
        and two lines on a tablet or a phone.
      */}
      <div className="@container">
        <div className="flex flex-col gap-2 @min-[66rem]:flex-row @min-[66rem]:items-end">
          <div className="flex min-w-0 flex-1 items-end gap-2">
            <div className="min-w-0 flex-1">
              <TextInput
                label="Search"
                hideLabel
                placeholder="Find by name or tag"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
              Filters{panelFilters === 0 ? "" : ` (${panelFilters})`}
            </Button>
            <Button onClick={() => startCreate()}>
              <PlusIcon />
              {/* One span, so the button's gap does not open a second space before "animal". */}
              <span>
                Add<span className="sr-only md:not-sr-only"> animal</span>
              </span>
            </Button>
          </div>

          <div className="flex min-w-0 items-center justify-between gap-2">
            {penView ? (
              <p className="text-sm text-muted">
                Everybody in this pen, ours and customers' together.
              </p>
            ) : (
              <div
                role="group"
                aria-label="Whose cattle"
                className={`${SEGMENT_TRACK_CLASS} min-w-0 flex-1 sm:flex-none`}
              >
                {WHOSE_TABS.map((tab) => {
                  const on = whose === tab.key;
                  const count =
                    tab.key === "ours" ? oursOnFarm : tab.key === "customers" ? theirsOnFarm : head;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        setWhose(tab.key);
                        // A class picked on one side may not exist on the other.
                        setFilters({ ...filters, cattleClass: "" });
                      }}
                      className={segmentClass(on)}
                    >
                      {tab.label}
                      <span className="gf-numeric text-xs">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
            <ViewToggle
              label="Show the herd as"
              choices={LAYOUTS}
              value={layout}
              onPick={setLayout}
              className="hidden md:flex"
            />
          </div>
        </div>
      </div>

      {unsexed === 0 ? null : <p className="text-sm text-muted">{unsexed} with no sex recorded</p>}

      {/*
        The one alert this screen keeps, as one line. An animal with no pen is
        missing from the Pen Board and from every headcount a pen is asked for,
        so it is worth saying — but saying it once, and making the line the way
        to the animals concerned, rather than a box of buttons above the herd.
      */}
      {unplaced.size === 0 || filters.unplacedOnly ? null : (
        <p className="text-sm text-danger">
          {unplaced.size} with no pen or pasture recorded.{" "}
          <button
            type="button"
            onClick={() => setFilters({ ...filters, unplacedOnly: true })}
            className="inline-flex min-h-target items-center font-semibold underline underline-offset-2"
          >
            Show them
          </button>
        </p>
      )}

      {/*
        What is on, whenever anything is — the part of the old filter panel
        that must never fold away. A narrowed list that does not say so is a
        screen that lies: somebody looks for a cow, does not find her, and
        concludes she is not on the place.
      */}
      {activeFilters.length === 0 ? null : (
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted" aria-live="polite">
          <span>
            Showing {animals.length} of {herd.length}
          </span>
          <span aria-hidden="true">·</span>
          <span>{activeFilters.join(" · ")}</span>
          <button
            type="button"
            onClick={() => setFilters(NO_FILTERS)}
            className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
          >
            Clear
          </button>
        </p>
      )}

      {layout === "papers" ? (
        <PapersTable propertyId={propertyId} animals={animals} asOf={asOf} />
      ) : animals.length === 0 ? (
        <EmptyState
          title={
            herd.length === 0
              ? whose === "customers" && !penView
                ? "No customer cattle here"
                : "No cattle yet"
              : search !== ""
                ? `Nothing matches "${search}"`
                : "None match these filters"
          }
          detail={
            herd.length === 0
              ? whose === "customers" && !penView
                ? "None of their cattle are here now. Each customer's whole herd is on their page in People."
                : "Add the herd here. Breeding, health, and feed all hang off these records."
              : search !== ""
                ? "Search looks at name, tag, color, owner and notes, and includes cattle that have left."
                : undefined
          }
          {...(herd.length === 0 && whose === "customers" && !penView
            ? {
                action: (
                  <Link
                    href="/admin/cattle/group"
                    className="font-semibold text-action underline-offset-2 hover:underline"
                  >
                    Go to breeding groups
                  </Link>
                ),
              }
            : herd.length === 0
              ? {
                  action: (
                    <Button variant="primary" onClick={() => startCreate()}>
                      Add the first animal
                    </Button>
                  ),
                }
              : activeFilters.length > 0
                ? {
                    action: <Button onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>,
                  }
                : {})}
        />
      ) : layout === "tags" ? (
        <div className="flex flex-col gap-density">
          {placeGroups.map((group) => (
            <section key={group.key} className="flex flex-col gap-2">
              <h2 className="flex items-baseline justify-between gap-2 font-heading text-lg font-semibold text-ink">
                {group.title}
                <span className="gf-numeric text-sm font-normal text-muted">
                  {group.animals.length} head
                </span>
              </h2>
              <ul
                aria-label={group.title}
                className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 p-0"
              >
                {group.animals.map((animal) => (
                  <li key={animal.id} className="flex min-w-0">
                    <TagTile
                      animal={animal}
                      href={animalHref(animal)}
                      name={label(animal)}
                      owner={bandOf(animal)}
                      strip={stripFor(flagOf(animal), isOnFarm(animal))}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-density">
          {letterJumps === undefined ? null : (
            <nav aria-label="Jump to a letter" className="-mx-1 flex flex-wrap gap-1">
              {letterJumps.map((group) => (
                <a
                  key={group.key}
                  href={`#herd-${group.key}`}
                  onClick={jumpTo}
                  className="inline-flex min-h-target min-w-target items-center justify-center rounded-density px-2 text-sm font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                >
                  {group.key}
                </a>
              ))}
            </nav>
          )}
          {listGroups.map((group) => (
            <section
              key={group.key}
              id={group.title?.length === 1 ? `herd-${group.title}` : undefined}
              className="flex flex-col gap-2"
            >
              {group.title === undefined ? null : (
                <h2 className="flex items-baseline justify-between gap-2 font-heading text-lg font-semibold text-ink">
                  {group.title}
                  <span className="gf-numeric text-sm font-normal text-muted">
                    {group.animals.length} head
                  </span>
                </h2>
              )}
              <ul
                aria-label={group.title ?? "Cattle on this property"}
                className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
              >
                {group.animals.map((animal) => (
                  <HerdRow
                    key={animal.id}
                    animal={animal}
                    href={animalHref(animal)}
                    title={label(animal)}
                    line={lineFor(animal)}
                    carriers={carrierSummary(profileOf(animal.id)?.geneticTests ?? [])}
                    flag={flagFor({
                      animal,
                      withdrawn: withheld.has(animal.id),
                      unplaced: unplaced.has(animal.id),
                      atSide: calfPresence.get(animal.id),
                      due: dueByAnimal.get(animal.id),
                      now: asOf,
                    })}
                    {...(isTheirs(animal)
                      ? animal.ownerId === undefined
                        ? {}
                        : {
                            editHref: `/admin/contacts?open=${animal.ownerId}`,
                            editLabel: `Edit in ${ownerOf(animal) ?? "their owner"}'s herd`,
                          }
                      : { onEdit: () => startEdit(animal) })}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {/* On a phone the choice of tags or list sits under the herd, out of the way of the tags. */}
      <ViewToggle
        label="Show the herd as"
        choices={LAYOUTS}
        value={layout}
        onPick={setLayout}
        className="flex self-start md:hidden"
      />

      {/* The cattle page's own jobs and facts (decision 45), under the herd since look K3. */}
      <nav aria-label="Quick actions for cattle" className="grid grid-cols-4 gap-2">
        {CATTLE_ACTIONS.map((action) => (
          <Link key={action.label} href={action.href} className={ACTION_TILE_CLASS}>
            <action.icon aria-hidden size={24} weight="duotone" className="text-action" />
            {action.label}
          </Link>
        ))}
      </nav>
      <CattleGlance propertyId={propertyId} />

      {filtersOpen ? (
        <Modal
          title="Filters"
          placement="side"
          onClose={() => setFiltersOpen(false)}
          footer={
            <>
              <Button variant="primary" onClick={() => setFiltersOpen(false)}>
                Show {animals.length}
              </Button>
              {activeFilters.length === 0 ? null : (
                <Button variant="ghost" onClick={() => setFilters(NO_FILTERS)}>
                  Clear filters
                </Button>
              )}
            </>
          }
        >
          {/*
            What the list is filtered by, in the order it gets reached for. They
            stack rather than replace each other: "bulls in the north pen still
            under withdrawal" is one question, not three. Class leads, with each
            class's count, because it is the question people ask out loud.
          */}
          <Select
            label="Class"
            value={filters.cattleClass}
            placeholder="Every class"
            placeholderChoosable
            options={chips.slice(1).map((chip) => ({
              value: chip.key,
              label: `${chip.label}${chip.count === undefined ? "" : ` (${chip.count})`}`,
            }))}
            onChange={(event) => setFilters({ ...filters, cattleClass: event.target.value })}
          />
          <Select
            label="Pen"
            value={filters.zoneId}
            placeholder="Any pen"
            placeholderChoosable
            options={zoneOptions}
            onChange={(event) => setFilters({ ...filters, zoneId: event.target.value })}
          />
          <Select
            label="Status"
            value={filters.status}
            placeholder="Any status"
            placeholderChoosable
            options={STATUS_OPTIONS}
            onChange={(event) => setFilters({ ...filters, status: event.target.value })}
          />
          <Select
            label="Sex"
            value={filters.sex}
            placeholder="Any sex"
            placeholderChoosable
            options={SEX_OPTIONS}
            onChange={(event) => setFilters({ ...filters, sex: event.target.value })}
          />
          <Select
            label="Breed"
            hint="Typed on the animal, or worked out from its makeup."
            value={filters.breed}
            placeholder="Any breed"
            placeholderChoosable
            options={breedsInUse(profiles).map((value) => ({ value, label: value }))}
            onChange={(event) => setFilters({ ...filters, breed: event.target.value })}
          />
          <Select
            label="Handling level"
            value={filters.safetyLevel}
            placeholder="Any level"
            placeholderChoosable
            options={SAFETY_OPTIONS}
            onChange={(event) => setFilters({ ...filters, safetyLevel: event.target.value })}
          />
          <Checkbox
            label="Under withdrawal"
            hint="Cannot go to a sale or a packer today."
            checked={filters.withdrawnOnly}
            onChange={(event) => setFilters({ ...filters, withdrawnOnly: event.target.checked })}
          />
          <Checkbox
            label="No pen recorded"
            checked={filters.unplacedOnly}
            onChange={(event) => setFilters({ ...filters, unplacedOnly: event.target.checked })}
          />
        </Modal>
      ) : null}

      {draft !== undefined ? (
        <Modal
          key={editing?.id ?? "new"}
          placement="side"
          title={editing === undefined ? "Add animal" : `Edit ${label(editing)}`}
          description="A tag or name, a color and a pen are enough to start. Everything else can wait."
          onClose={() => setDraft(undefined)}
          footer={
            <>
              {/* Save says why it is off, beside it, rather than doing nothing. */}
              <Button
                variant="primary"
                disabled={saveBlocked !== undefined}
                why={saveBlocked}
                onClick={() => void save()}
              >
                {editing === undefined ? "Add animal" : "Save changes"}
              </Button>
              <Button onClick={() => setDraft(undefined)}>Cancel</Button>
              {editing === undefined ? null : (
                // Delete lives here now that the row has no room for it. The
                // editor closes first, so the typed confirmation is the only
                // dialog on screen rather than a second one stacked on this.
                <Button
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    const animal = editing;
                    setDraft(undefined);
                    setEditing(undefined);
                    void remove(animal);
                  }}
                >
                  Delete
                </Button>
              )}
            </>
          }
        >
          <div className="flex flex-col gap-density">
            <fieldset className="flex flex-col gap-density">
              <legend className="gf-label mb-1">Who she is</legend>
              <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
                {/* Our own go by name, so the name leads; a customer's cow is
                known by the tag on her ear, so there the tag leads (audit B17). */}
                {draft.ownerId === "" ? nameField : null}
                <TextInput
                  label="Tag number"
                  numeric
                  value={draft.tagNumber}
                  error={errors["tagNumber"]}
                  onChange={(event) => setDraft({ ...draft, tagNumber: event.target.value })}
                />
                <TagColorPicker
                  label="Tag color"
                  value={draft.tagColor}
                  onChange={(tagColor) => setDraft({ ...draft, tagColor })}
                />
                <SecondTag
                  key={editing?.id ?? "new"}
                  className="sm:col-span-2"
                  value={draft.secondTag}
                  color={draft.secondTagColor}
                  onChange={(secondTag, secondTagColor) =>
                    setDraft({ ...draft, secondTag, secondTagColor })
                  }
                />
                <HerdIdentityFields
                  idPrefix="herd-form"
                  value={draft.identity}
                  errors={errors}
                  onChange={(identity) => setDraft({ ...draft, identity })}
                />
                {draft.ownerId === "" ? null : nameField}
                <Select
                  label="Sex"
                  options={SEX_OPTIONS}
                  value={draft.sex}
                  onChange={(event) => setDraft({ ...draft, sex: event.target.value as Sex })}
                />
              </div>
            </fieldset>
            <fieldset className="flex flex-col gap-density">
              <legend className="gf-label mb-1">Where she is</legend>
              <div className="flex flex-col gap-density sm:grid sm:grid-cols-2">
                <Select
                  label="Pen or pasture"
                  hint="Everything on the place stands somewhere outdoors. Use Off site while an animal is away."
                  required={editing === undefined && isOnFarm(draft)}
                  value={draft.outsideZoneId}
                  placeholder="Pick one"
                  options={outsideZoneOptions}
                  error={errors["outsideZoneId"]}
                  onChange={(event) => setDraft({ ...draft, outsideZoneId: event.target.value })}
                />
                <Select
                  label="Barn or stall"
                  hint="Only if it is inside tonight. It keeps its pen either way."
                  value={draft.insideZoneId}
                  placeholder="Not inside"
                  options={insideZoneOptions}
                  onChange={(event) => setDraft({ ...draft, insideZoneId: event.target.value })}
                />
              </div>
            </fieldset>
            {/* The rest is one tap away, so the add form stays a short form. */}
            <details className="rounded-density border border-rule bg-panel px-4 py-2">
              <summary className="flex min-h-target cursor-pointer items-center font-semibold text-ink">
                Status, birth, handling and notes
              </summary>
              <div className="flex flex-col gap-density pb-2 pt-3 sm:grid sm:grid-cols-2">
                <Select
                  label="Status"
                  options={STATUS_OPTIONS}
                  value={draft.status}
                  onChange={(event) =>
                    setDraft({ ...draft, status: event.target.value as AnimalStatus })
                  }
                />
                <TextInput
                  label="Date of birth"
                  type="date"
                  value={draft.dob}
                  error={errors["dob"]}
                  onChange={(event) => setDraft({ ...draft, dob: event.target.value })}
                />
                <Checkbox
                  label="Date of birth is an estimate"
                  hint="Every age-based rule reads this — a guessed date must not look exact."
                  checked={draft.dobIsEstimate}
                  onChange={(event) => setDraft({ ...draft, dobIsEstimate: event.target.checked })}
                />
                <Select
                  label="Handling level"
                  options={SAFETY_OPTIONS}
                  value={String(draft.safetyLevel)}
                  onChange={(event) =>
                    setDraft({ ...draft, safetyLevel: Number(event.target.value) as SafetyLevel })
                  }
                />
                <TextInput
                  label="Why"
                  value={draft.safetyNotes}
                  hint='"Kicks when cornered." The level alone tells a housesitter nothing.'
                  onChange={(event) => setDraft({ ...draft, safetyNotes: event.target.value })}
                />
                <TextArea
                  label="Notes"
                  rows={3}
                  className="sm:col-span-2"
                  value={draft.notes}
                  onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                />
              </div>
            </details>
            {saveBlocked === undefined ? null : <p className="text-sm text-muted">{saveBlocked}</p>}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
