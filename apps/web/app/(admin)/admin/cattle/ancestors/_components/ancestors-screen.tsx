"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { useId, useMemo, useState, type ReactNode } from "react";

import { CaretLeft } from "@phosphor-icons/react/dist/ssr";

import {
  Button,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  SkeletonScreen,
  StatusChip,
  PlusIcon,
  SearchSelect,
  Section,
  Select,
  TagInput,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
  useHashSearch,
  useHashTab,
  useScrollFade,
} from "@galaxy-farm/ui";
import { displayName, type Animal, type Ulid } from "@galaxy-farm/core";
import {
  allRegistrations,
  ancestorsInUse,
  ASSOCIATIONS,
  BREEDS,
  breedsInUse,
  breedsOf,
  canBe,
  cattleProfileSchema,
  externalAnimalSchema,
  filterAncestors,
  inferAncestorSexes,
  NO_FILTER,
  wouldCreateCycle,
  type AncestorFilter,
  type CattleProfile,
  type ExternalAnimal,
  type ParentRef,
} from "@galaxy-farm/module-cattle";

import { AncestorDetail } from "@/app/(admin)/admin/cattle/ancestors/_components/ancestor-detail";
import { DigitalBeefImport } from "@/app/(admin)/admin/cattle/ancestors/_components/import-panel";
import { MergeAncestors } from "@/app/(admin)/admin/cattle/ancestors/_components/merge-panel";
import {
  checkable,
  RefreshAllAncestors,
} from "@/app/(admin)/admin/cattle/ancestors/_components/refresh-all-panel";
import { RefreshFromAssociation } from "@/app/(admin)/admin/cattle/ancestors/_components/refresh-panel";
import { useMutations } from "@/lib/local/mutations";
import { usePedigreeSource } from "@/lib/pedigree-source";
import { useRecords } from "@/lib/local/use-records";

/**
 * Ancestors that are not ours (spec §5.2, issue #16).
 *
 * A five-generation pedigree has thirty ancestors and this farm will own two
 * of them. The other twenty-eight are names on a certificate — they have no
 * pen, no weight, and no health history, and making them `Animal` records
 * would mean thirty rows on the herd screen for cattle nobody has ever seen.
 *
 * They are entered by hand off paper, which means they will contain typos,
 * which is why this screen exists at all: an ancestor with a mistyped
 * registration number has to be fixable without deleting the tree that hangs
 * off it.
 *
 * A list screen like the herd: search, bull-or-cow chips with their counts,
 * the rest of the filters behind one button, and rows that open the record.
 * Adding and editing are a side panel; importing a page is a dialog of its
 * own, because it is a workflow rather than a section of this list.
 */

function refKey(ref: ParentRef | undefined): string {
  return ref === undefined ? "" : `${ref.kind}:${ref.id}`;
}

function parseRef(value: string): ParentRef | undefined {
  if (value === "") return undefined;
  const [kind, id] = value.split(":");
  return kind === "animal" || kind === "external" ? { kind, id: id as Ulid } : undefined;
}

interface Draft {
  readonly name: string;
  readonly regNumber: string;
  readonly association: string;
  readonly sex: string;
  readonly tattoo: string;
  readonly breed: readonly string[];
  readonly color: string;
  readonly dob: string;
  readonly hornStatus: string;
  readonly sire: string;
  readonly dam: string;
  readonly notes: string;
}

const BLANK: Draft = {
  name: "",
  regNumber: "",
  association: "",
  sex: "",
  tattoo: "",
  breed: [],
  color: "",
  dob: "",
  hornStatus: "",
  sire: "",
  dam: "",
  notes: "",
};

export function AncestorsScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const fade = useScrollFade<HTMLDivElement>();
  const query = { propertyId };
  const { records: outsiders, loading } = useRecords<ExternalAnimal>("externalAnimals", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);

  const api = useMutations<ExternalAnimal>(
    "externalAnimals",
    "externalAnimals",
    externalAnimalSchema,
    propertyId,
    actorId,
  );
  // Clearing every ancestor has to detach whatever pointed at them, so this
  // screen needs to write profiles as well as ancestors.
  const profileApi = useMutations<CattleProfile>(
    "cattleProfiles",
    "cattleProfiles",
    cattleProfileSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();
  const source = usePedigreeSource({ animals, profiles, outsiders });

  const [editing, setEditing] = useState<ExternalAnimal | undefined>();
  // Search, sex, usage and papers live in the hash (`q`, `sex`, `usage`,
  // `papers`). The association and breed are left in memory: they are codes and
  // names, and neither goes in the address.
  const [search, setSearch] = useHashSearch("q");
  const [sex, setSex] = useHashTab<AncestorFilter["sex"]>(
    "sex",
    ["all", "male", "female", "unknown"],
    "all",
  );
  const [usage, setUsage] = useHashTab<AncestorFilter["usage"]>(
    "usage",
    ["all", "used", "unused"],
    "all",
  );
  const [papers, setPapers] = useHashTab<AncestorFilter["papers"]>(
    "papers",
    ["all", "registered", "multiple", "unregistered"],
    "all",
  );
  const [association, setAssociation] = useState(NO_FILTER.association);
  const [breed, setBreed] = useState(NO_FILTER.breed);
  const filter: AncestorFilter = { search, sex, association, breed, usage, papers };
  function setFilter(next: AncestorFilter) {
    setSearch(next.search);
    setSex(next.sex);
    setAssociation(next.association);
    setBreed(next.breed);
    setUsage(next.usage);
    setPapers(next.papers);
  }
  /** The one being checked against its association, if any. */
  const [checking, setChecking] = useState<ExternalAnimal | undefined>();
  /** The one being kept, when two records for one animal are being joined. */
  const [merging, setMerging] = useState<ExternalAnimal | undefined>();
  /** Whether the check-them-all dialog is open. */
  const [checkingAll, setCheckingAll] = useState(false);
  /**
   * The ancestor being looked at, and how we got here.
   *
   * A trail rather than one id: following a line four generations up and then
   * wanting to come back one step is the ordinary way a pedigree gets read,
   * and a dialog that only knows where you are now makes you start again.
   */
  const [trail, setTrail] = useState<readonly Ulid[]>([]);
  const looking = outsiders.find((entry) => entry.id === trail.at(-1));
  /**
   * What to offer while typing a breed.
   *
   * The herd's own spellings first, then the codes the associations print.
   * Offering what is already in use is what stops "Maine Anjou" and
   * "Maine-Anjou" becoming two breeds nothing can filter across.
   */
  const breedSuggestions = useMemo(
    // The herd's own spellings first — `TagInput` keeps the first of any
    // duplicate, so a breed this farm already runs stays at the top of the
    // list rather than being buried among ones it does not.
    () => [...breedsInUse(outsiders), ...BREEDS],
    [outsiders],
  );
  const [draft, setDraft] = useState<Draft | undefined>();
  const formId = useId();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  /**
   * Who names each ancestor as a parent.
   *
   * Built once for the whole screen and keyed by reference, because it is what
   * both the "used by" column and the restrict rule on delete read — and
   * recomputing it per row would walk every profile once per ancestor.
   */
  const dependentsOf = useMemo(() => {
    const map = new Map<string, string[]>();
    const note = (ref: ParentRef | undefined, label: string) => {
      if (ref === undefined || ref.kind !== "external") return;
      const key = refKey(ref);
      map.set(key, [...(map.get(key) ?? []), label]);
    };

    const named = new Map(animals.map((animal) => [animal.id, displayName(animal)]));
    for (const profile of profiles) {
      const label = named.get(profile.animalId) ?? "an animal";
      note(profile.sire, label);
      note(profile.dam, label);
    }
    for (const outsider of outsiders) {
      note(outsider.sire, outsider.name);
      note(outsider.dam, outsider.name);
    }
    return map;
  }, [animals, profiles, outsiders]);

  /**
   * Which ancestors are bulls and which are cows.
   *
   * Almost never typed in — it follows from where an animal sits in a
   * pedigree, because a certificate has a sire column and a dam column rather
   * than a sex field. Computed once for the page: the two parent pickers, the
   * filter bar and the three lists all read it.
   */
  const sexes = useMemo(
    () => inferAncestorSexes(outsiders, [...profiles, ...outsiders]),
    [outsiders, profiles],
  );

  /**
   * Who can be a sire, and who can be a dam.
   *
   * Split, because one list of four hundred names with the cows in it is how a
   * cow gets recorded as a bull's sire — and every pedigree, relatedness figure
   * and color prediction drawn afterwards is wrong in a way that looks
   * perfectly ordinary on screen. An ancestor nobody has placed yet appears in
   * both, since hiding the animal somebody is looking for is the worse failure.
   */
  const parentOptions = useMemo(() => {
    const build = (role: "male" | "female") => [
      ...animals
        .filter(
          (animal) =>
            animal.species === "cattle" && (animal.sex === role || animal.sex === "unknown"),
        )
        .map((animal) => ({
          value: `animal:${animal.id}`,
          label: displayName(animal),
          ...(animal.tagNumber === undefined ? {} : { detail: animal.tagNumber }),
          group: "Ours",
        })),
      ...[...outsiders]
        .filter((outsider) => canBe(sexes.get(outsider.id), role))
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((outsider) => {
          const papers = allRegistrations(outsider)
            .map((entry) => `${entry.association} ${entry.regNumber}`)
            .join(" · ");
          return {
            value: `external:${outsider.id}`,
            label: outsider.name,
            ...(papers === "" ? {} : { detail: papers }),
            group: sexes.get(outsider.id)?.sex === undefined ? "Not yet placed" : "On the papers",
          };
        }),
    ];

    return { male: build("male"), female: build("female") };
  }, [animals, outsiders, sexes]);

  /**
   * The outside animals this herd actually descends from.
   *
   * This screen is the pedigree behind *these cattle*, not a directory of the
   * breed. Everything the crawler found is queryable elsewhere; listing it
   * here would bury the few dozen records that matter under everything that
   * does not.
   *
   * Reachability from our own cattle, not "named by something" — importing one
   * bull's page brings in thirty ancestors who all name each other, and a
   * looser rule would keep that whole tree here even when nothing of ours
   * descends from any of it.
   */
  const inUse = useMemo(() => ancestorsInUse(profiles, outsiders), [profiles, outsiders]);
  const used = useMemo(() => outsiders.filter((entry) => inUse.has(entry.id)), [outsiders, inUse]);
  /**
   * Imported but not wired to anything here yet.
   *
   * Counted and offered rather than hidden. An animal imported five minutes
   * ago and not yet set as somebody's sire would otherwise vanish, and the
   * only thing worse than a cluttered list is one that quietly loses what you
   * just put in it.
   */
  const loose = useMemo(
    () => outsiders.filter((entry) => !inUse.has(entry.id)),
    [outsiders, inUse],
  );
  const [showLoose, setShowLoose] = useState(false);

  /** The list the table shows, after the filter bar. */
  const shown = useMemo(
    () => filterAncestors(showLoose ? outsiders : used, filter, sexes, dependentsOf),
    [outsiders, used, showLoose, filter, sexes, dependentsOf],
  );

  const bulls = shown.filter((animal) => sexes.get(animal.id)?.sex === "male");
  const cows = shown.filter((animal) => sexes.get(animal.id)?.sex === "female");
  const unplaced = shown.filter((animal) => sexes.get(animal.id)?.sex === undefined);
  const conflicted = outsiders.filter((animal) => sexes.get(animal.id)?.conflict === true);

  /**
   * The farm's own papered cattle.
   *
   * Their association pages are what carry the defect results of the sire and
   * dam sitting at the top of the ancestor tree — Digital Beef prints an
   * animal's genetic tests on its descendants' charts, never on its own page.
   */
  const ourRegistrations = useMemo(() => {
    const named = new Map(animals.map((entry) => [entry.id, displayName(entry)]));
    return profiles.flatMap((profile) =>
      profile.registrations.map((registration) => ({
        label: named.get(profile.animalId) ?? "an animal here",
        association: registration.association,
        regNumber: registration.regNumber,
        profile,
      })),
    );
  }, [animals, profiles]);

  function startCreate() {
    setEditing(undefined);
    setDraft(BLANK);
    setError(undefined);
  }

  function startEdit(outsider: ExternalAnimal) {
    setEditing(outsider);
    setDraft({
      name: outsider.name,
      regNumber: outsider.regNumber ?? "",
      association: outsider.association ?? "",
      sex: outsider.sex ?? "",
      tattoo: outsider.tattoo ?? "",
      breed: outsider.breed ?? [],
      color: outsider.color ?? "",
      dob: outsider.dob === undefined ? "" : outsider.dob.toISOString().slice(0, 10),
      hornStatus: outsider.hornStatus ?? "",
      sire: refKey(outsider.sire),
      dam: refKey(outsider.dam),
      notes: outsider.notes ?? "",
    });
    setError(undefined);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (draft === undefined) return;
    setError(undefined);

    if (draft.name.trim() === "") {
      setError("A pedigree needs a name");
      return;
    }

    const sire = parseRef(draft.sire);
    const dam = parseRef(draft.dam);

    // §5.2: a loop is rejected at the write, not tolerated by the reader. One
    // mistyped registration number is all it takes to make an animal its own
    // great-grandsire, and a tree that contains a loop is wrong whether or not
    // anything survives walking it.
    if (editing !== undefined) {
      const self: ParentRef = { kind: "external", id: editing.id };
      const loop = [sire, dam].find(
        (parent) => parent !== undefined && wouldCreateCycle(self, parent, source),
      );
      if (loop !== undefined) {
        setError(`${draft.name.trim()} already appears above that animal — that would be a loop.`);
        return;
      }
    }

    setBusy(true);
    try {
      const payload = {
        name: draft.name.trim(),
        ...(draft.regNumber.trim() === "" ? {} : { regNumber: draft.regNumber.trim() }),
        ...(draft.association === "" ? {} : { association: draft.association }),
        ...(draft.sex === "" ? {} : { sex: draft.sex }),
        ...(draft.tattoo.trim() === "" ? {} : { tattoo: draft.tattoo.trim() }),
        ...(draft.breed.length === 0 ? {} : { breed: [...draft.breed] }),
        ...(draft.color.trim() === "" ? {} : { color: draft.color.trim() }),
        ...(draft.dob === "" ? {} : { dob: new Date(`${draft.dob}T00:00:00`) }),
        ...(draft.hornStatus.trim() === "" ? {} : { hornStatus: draft.hornStatus.trim() }),
        ...(sire === undefined ? {} : { sire }),
        ...(dam === undefined ? {} : { dam }),
        ...(draft.notes.trim() === "" ? {} : { notes: draft.notes.trim() }),
      };

      const result =
        editing === undefined
          ? await api.create(payload as never)
          : // Cleared fields are sent as undefined rather than omitted, so
            // removing a sire actually removes it instead of leaving the old
            // one in place.
            await api.update(editing.id, {
              sire: undefined,
              dam: undefined,
              regNumber: undefined,
              association: undefined,
              sex: undefined,
              tattoo: undefined,
              breed: undefined,
              color: undefined,
              dob: undefined,
              hornStatus: undefined,
              notes: undefined,
              ...payload,
            } as Partial<ExternalAnimal>);

      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that",
        );
        return;
      }

      show({
        message: editing === undefined ? `${draft.name.trim()} added` : "Pedigree updated",
        tone: "success",
      });
      setDraft(undefined);
      setEditing(undefined);
    } finally {
      setBusy(false);
    }
  }

  /**
   * Deleting an ancestor (§4.5 clause 3, #16).
   *
   * Restrict, not cascade: an ancestor named by a pedigree cannot be deleted
   * while it is named, and the descendants are listed by name rather than
   * counted. "3 records affected" is not something anybody can act on; "Star's
   * pedigree and Comet's pedigree" is.
   */
  async function remove(outsider: ExternalAnimal) {
    const named = dependentsOf.get(`external:${outsider.id}`) ?? [];

    if (named.length > 0) {
      show({
        message: `${outsider.name} is in the pedigree of ${[...new Set(named)].join(", ")}. Clear that first.`,
        tone: "warning",
      });
      return;
    }

    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: outsider.name,
      entity: "pedigree",
      dependents: [],
      consequence:
        "Nothing points at this ancestor. Re-entering one off the papers is a certificate and five minutes.",
      action: "Delete",
    });
    if (!confirmed) return;

    await api.remove(outsider.id, "Removed from the pedigrees");
    show({ message: `${outsider.name} deleted`, tone: "danger" });
  }

  /**
   * Empty the ancestors, so the catalog can be pulled from again cleanly.
   *
   * The one operation on this screen that ignores the restrict rule above,
   * deliberately: "clear the lot" is not the same request as "delete this
   * one", and refusing it because something points at an ancestor would leave
   * no way to do the thing at all. So instead of refusing, it *detaches* —
   * every sire or dam on file naming one of these is cleared first, and only
   * then are the records tombstoned.
   *
   * Detaching before deleting, in that order, because the reverse leaves a
   * window where a live pedigree points at a record that is gone, and half a
   * link is worse than none: a reference to an id that no longer resolves
   * breaks the pedigree walk everywhere it is followed, while "no sire on
   * file" is at least true.
   *
   * What it cannot do is put the links back. A fresh pull writes new records
   * with new ids, so nothing reconnects on its own — which is why the dialog
   * says so before anything is written rather than after.
   */
  async function clearAll() {
    if (outsiders.length === 0) return;

    const ids = new Set(outsiders.map((entry) => entry.id));
    const detaching = profiles.filter(
      (profile) =>
        (profile.sire?.kind === "external" && ids.has(profile.sire.id)) ||
        (profile.dam?.kind === "external" && ids.has(profile.dam.id)),
    );

    const named = new Map(animals.map((animal) => [animal.id, displayName(animal)]));

    const confirmed = await confirmDelete({
      // Typed: §4.5 puts a bulk delete above Standard, and this is every
      // ancestor on the place at once.
      tier: "typed",
      recordName: "Clear all pedigrees",
      entity: "pedigrees",
      bulkCount: outsiders.length,
      // Named, not counted. "12 records affected" is not something anybody can
      // act on; the list of pedigrees that lose a parent is.
      dependents: detaching.map((profile) => ({
        entity: "Pedigree",
        label: named.get(profile.animalId) ?? "an animal",
        effect: "detached" as const,
      })),
      consequence:
        `${outsiders.length} pedigrees go to Trash. ` +
        (detaching.length === 0
          ? "Nothing on this farm names any of them as a parent."
          : `${detaching.length} of this farm's own pedigrees lose a sire or dam and will need pointing at the new records by hand — a fresh pull writes new records with new ids, so nothing reconnects on its own.`),
      action: "Clear them",
    });
    if (!confirmed) return;

    setBusy(true);
    let cleared = 0;
    let failed = 0;

    try {
      // Detach first. A live pedigree must never point at a record that is
      // already gone, even for the moment in between.
      for (const profile of detaching) {
        const patch: Partial<CattleProfile> = {
          ...(profile.sire?.kind === "external" && ids.has(profile.sire.id)
            ? { sire: undefined }
            : {}),
          ...(profile.dam?.kind === "external" && ids.has(profile.dam.id)
            ? { dam: undefined }
            : {}),
        };
        const detached = await profileApi.update(profile.id, patch);
        if (!detached.ok) failed += 1;
      }

      for (const outsider of outsiders) {
        const removed = await api.remove(outsider.id, "Cleared before a fresh catalog pull");
        if (removed.ok) cleared += 1;
        else failed += 1;
      }

      show({
        tone: failed === 0 ? "success" : "warning",
        message:
          failed === 0
            ? `${cleared} pedigrees cleared. Pull what you need from the catalog.`
            : `${cleared} cleared, ${failed} could not be saved.`,
      });
    } finally {
      setBusy(false);
    }
  }

  /**
   * The one muted line under a name: its papers, its breed, and its parents.
   *
   * What the old seven-column table spread across a row, said as a sentence.
   * Color, horns, makeup and who descends from it are on the record itself,
   * one tap away, where they can be read alongside everything else it is.
   */
  const lineFor = (row: ExternalAnimal) => {
    const papers = allRegistrations(row).map((entry) => `${entry.association} ${entry.regNumber}`);
    const parents = [row.sire, row.dam]
      .filter((ref): ref is ParentRef => ref !== undefined)
      .map((ref) => source.describe(ref)?.name ?? "unknown");
    return [
      ...papers,
      breedsOf(row).join(" × "),
      parents.length === 0 ? "" : `by ${parents.join(" × ")}`,
    ]
      .filter((part) => part !== "")
      .join(" · ");
  };

  /**
   * The one chip, chosen.
   *
   * A sex the pedigrees disagree about first — one of the trees hanging off it
   * is wrong — then a defect it carries, because that is the fact that keeps
   * an animal's line off this place. Nothing for the ordinary case.
   */
  const chipFor = (row: ExternalAnimal) => {
    if (sexes.get(row.id)?.conflict === true) {
      return <StatusChip kind="overdue" label="Used as both" />;
    }
    const carried = (row.geneticTests ?? []).filter(
      (test) => test.status === "carrier" || test.status === "affected",
    );
    if (carried.length > 0) {
      return (
        <StatusChip
          kind="danger"
          label={`${carried.map((test) => test.defect).join(", ")} carrier`}
        />
      );
    }
    return undefined;
  };

  const referenced = [...dependentsOf.keys()].length;
  const sireCount = outsiders.filter((animal) => sexes.get(animal.id)?.sex === "male").length;
  const damCount = outsiders.filter((animal) => sexes.get(animal.id)?.sex === "female").length;

  // Every filter but the chips, so each chip can carry the count it would show.
  const unchipped = filterAncestors(
    showLoose ? outsiders : used,
    { ...filter, sex: "all" },
    sexes,
    dependentsOf,
  );
  const countFor = (sex: AncestorFilter["sex"]) =>
    sex === "all"
      ? unchipped.length
      : unchipped.filter((row) =>
          sex === "unknown" ? sexes.get(row.id)?.sex === undefined : sexes.get(row.id)?.sex === sex,
        ).length;
  const chips: readonly { readonly key: AncestorFilter["sex"]; readonly label: string }[] = [
    { key: "all", label: "All" },
    { key: "male", label: "Bulls" },
    { key: "female", label: "Cows" },
    { key: "unknown", label: "Not yet placed" },
  ];

  /** What is narrowing the list, in words — said whenever anything is. */
  const activeFilters = [
    filter.search.trim() === "" ? undefined : `"${filter.search.trim()}"`,
    filter.sex === "all" ? undefined : chips.find((chip) => chip.key === filter.sex)?.label,
    filter.association === "" ? undefined : filter.association,
    filter.breed === "" ? undefined : filter.breed,
    filter.usage === "used"
      ? "named by a pedigree"
      : filter.usage === "unused"
        ? "nothing points at it"
        : undefined,
    filter.papers === "registered"
      ? "has a number"
      : filter.papers === "multiple"
        ? "in two registries"
        : filter.papers === "unregistered"
          ? "name only"
          : undefined,
  ].filter((part): part is string => part !== undefined);
  const panelFilters = [
    filter.association !== "",
    filter.breed !== "",
    filter.usage !== "all",
    filter.papers !== "all",
  ].filter(Boolean).length;
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [importing, setImporting] = useState(false);

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title="Pedigrees"
          subtitle={`${outsiders.length} on file · ${sireCount} bulls · ${damCount} cows`}
          actions={
            <span className="flex flex-wrap gap-2">
              <Button onClick={() => setImporting(true)}>Import</Button>
              {/* A wrapper hides it on a phone: the button's own `inline-flex`
                  would win over a `hidden` passed to it. */}
              <span className="block">
                <Button variant="primary" onClick={startCreate}>
                  <PlusIcon />
                  Add pedigree
                </Button>
              </span>
            </span>
          }
        />

        {/*
          The exceptions, one line each. A sex the pedigrees disagree about is
          a wrong tree somewhere and leads; the ones nothing descends from are
          kept, not hidden for good — an animal added five minutes ago should
          not vanish because it has not been wired up yet.
        */}
        {conflicted.length === 0 ? null : (
          <p className="text-sm text-danger" role="status">
            {conflicted.length} used as both a sire and a dam:{" "}
            {conflicted.map((animal) => animal.name).join(", ")}. Set the sex by hand, then fix the
            record that disagrees.
          </p>
        )}
        {loose.length === 0 ? null : (
          <p className="text-sm text-muted">
            {loose.length} on file that nothing here descends from
            {showLoose ? ", shown with the rest." : ", kept out of the way."}{" "}
            <button
              type="button"
              onClick={() => setShowLoose(!showLoose)}
              className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
            >
              {showLoose ? "Hide them again" : "Show them"}
            </button>
          </p>
        )}

        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              label="Search"
              hideLabel
              value={filter.search}
              onChange={(event) => setFilter({ ...filter, search: event.target.value })}
              placeholder="Name, number, tattoo, color or breeder"
            />
          </div>
          <Button aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
            Filters{panelFilters === 0 ? "" : ` (${panelFilters})`}
          </Button>
        </div>

        {/*
          Bull or cow, as one row of toggles that are also the counts. It is
          the distinction every question on this page turns on, so it is one
          press rather than a select in a panel. Scrolls sideways on a phone
          rather than wrapping and pushing the list down.
        */}
        <div
          role="group"
          aria-label="Bull or cow"
          ref={fade.ref}
          style={fade.style}
          className="-mx-1 flex items-center gap-1 overflow-x-auto px-1"
        >
          {chips.map((chip) => {
            const on = filter.sex === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={on}
                onClick={() => setFilter({ ...filter, sex: on ? "all" : chip.key })}
                className={[
                  "inline-flex min-h-target shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                  on
                    ? "bg-action/15 font-semibold text-action"
                    : "font-medium text-muted hover:bg-raised hover:text-ink",
                ].join(" ")}
              >
                {chip.label}
                <span className="gf-numeric text-xs opacity-80">{countFor(chip.key)}</span>
              </button>
            );
          })}
        </div>

        {/*
          What is on, whenever anything is. A narrowed list that does not say
          so reads as a smaller herd of ancestors, and the one somebody is
          looking for "is not on file".
        */}
        {activeFilters.length === 0 ? null : (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted" aria-live="polite">
            <span>
              Showing {shown.length} of {outsiders.length}
            </span>
            <span aria-hidden="true">·</span>
            <span>{activeFilters.join(" · ")}</span>
            <button
              type="button"
              onClick={() => setFilter(NO_FILTER)}
              className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
            >
              Clear
            </button>
          </p>
        )}

        {loading ? (
          <SkeletonScreen stats={0} rows={4} />
        ) : outsiders.length === 0 ? (
          <EmptyState
            title="No pedigrees on file"
            detail="Add a sire and dam off a certificate, or import an association page and get thirty at once."
            action={
              <Button variant="primary" onClick={() => setImporting(true)}>
                Import from Digital Beef
              </Button>
            }
          />
        ) : shown.length === 0 ? (
          <EmptyState
            title="Nothing matches"
            action={<Button onClick={() => setFilter(NO_FILTER)}>Clear filters</Button>}
          />
        ) : (
          <>
            <Group
              title="Bulls"
              rows={bulls}
              lineFor={lineFor}
              chipFor={chipFor}
              onOpen={setTrail}
            />
            <Group title="Cows" rows={cows} lineFor={lineFor} chipFor={chipFor} onOpen={setTrail} />
            <Group
              title="Not yet placed"
              rows={unplaced}
              lineFor={lineFor}
              chipFor={chipFor}
              onOpen={setTrail}
              note="Nothing names these as a sire or a dam yet. They show in both parent lists until something does."
            />
          </>
        )}

        {/*
          The two whole-list operations, at the foot of the list rather than
          beside the title: both are rare, one is destructive, and neither is
          the reason anybody opened the page.
        */}
        {outsiders.length === 0 ? null : (
          <div className="flex flex-wrap items-center gap-2 border-t border-rule pt-density">
            {checkable(outsiders).length === 0 ? null : (
              <Button variant="ghost" onClick={() => setCheckingAll(true)}>
                Check all against the associations
              </Button>
            )}
            <span className="text-sm text-muted">
              {outsiders.length - referenced} unused — safe to delete
            </span>
            <Button
              variant="ghost"
              className="ml-auto text-danger"
              onClick={() => void clearAll()}
              disabled={busy}
            >
              Clear all
            </Button>
          </div>
        )}
      </div>

      {filtersOpen ? (
        <Modal
          title="Filters"
          placement="side"
          onClose={() => setFiltersOpen(false)}
          footer={
            <>
              <Button variant="primary" onClick={() => setFiltersOpen(false)}>
                Show {shown.length}
              </Button>
              {panelFilters === 0 ? null : (
                <Button
                  variant="ghost"
                  onClick={() =>
                    setFilter({
                      ...filter,
                      association: NO_FILTER.association,
                      breed: NO_FILTER.breed,
                      usage: NO_FILTER.usage,
                      papers: NO_FILTER.papers,
                    })
                  }
                >
                  Clear filters
                </Button>
              )}
            </>
          }
        >
          <Select
            label="Association"
            hint="Matches any number the animal holds."
            value={filter.association}
            placeholder="Any"
            placeholderChoosable
            options={ASSOCIATIONS.map((value) => ({ value, label: value }))}
            onChange={(event) => setFilter({ ...filter, association: event.target.value })}
          />
          <Select
            label="Breed"
            value={filter.breed}
            placeholder="Any"
            placeholderChoosable
            options={breedsInUse(outsiders).map((value) => ({ value, label: value }))}
            onChange={(event) => setFilter({ ...filter, breed: event.target.value })}
          />
          <Select
            label="Used"
            value={filter.usage}
            options={[
              { value: "all", label: "Any" },
              { value: "used", label: "Named by a pedigree" },
              { value: "unused", label: "Nothing points at it" },
            ]}
            onChange={(event) =>
              setFilter({ ...filter, usage: event.target.value as AncestorFilter["usage"] })
            }
          />
          <Select
            label="Papers"
            value={filter.papers}
            options={[
              { value: "all", label: "Any" },
              { value: "registered", label: "Has a number" },
              { value: "multiple", label: "In two registries" },
              { value: "unregistered", label: "Name only" },
            ]}
            onChange={(event) =>
              setFilter({ ...filter, papers: event.target.value as AncestorFilter["papers"] })
            }
          />
        </Modal>
      ) : null}

      {importing ? (
        <Modal
          size="wide"
          title="Import from Digital Beef"
          description="Reads the page a person would read. Nothing is saved until you approve it."
          onClose={() => setImporting(false)}
        >
          <DigitalBeefImport existing={outsiders} propertyId={propertyId} actorId={actorId} />
        </Modal>
      ) : null}

      {checking === undefined ? null : (
        <Modal
          // Keyed, so picking a second animal rebuilds it. Without it React
          // reuses the instance and the "check against" dropdown keeps the
          // *previous* animal's registration number — which would quietly
          // compare one animal against another animal's page.
          key={checking.id}
          size="wide"
          title={`Check ${checking.name} against the association`}
          description="Reads the page again and shows what has moved."
          onClose={() => setChecking(undefined)}
        >
          <RefreshFromAssociation
            animal={checking}
            everyone={outsiders}
            propertyId={propertyId}
            actorId={actorId}
            onDone={() => setChecking(undefined)}
          />
        </Modal>
      )}

      {looking === undefined ? null : (
        <Modal
          key={looking.id}
          size="wide"
          title={looking.name}
          {...(trail.length > 1
            ? {
                description: `Followed from ${outsiders.find((entry) => entry.id === trail[0])?.name ?? "the list"}.`,
              }
            : {})}
          onClose={() => setTrail([])}
          footer={
            trail.length <= 1 ? undefined : (
              <Button variant="ghost" onClick={() => setTrail(trail.slice(0, -1))}>
                <CaretLeft aria-hidden size={16} weight="bold" className="shrink-0" />
                Back to{" "}
                {outsiders.find((entry) => entry.id === trail.at(-2))?.name ?? "the last one"}
              </Button>
            )
          }
        >
          <AncestorDetail
            animal={looking}
            outsiders={outsiders}
            animals={animals}
            profiles={profiles}
            source={source}
            sexes={sexes}
            onOpen={(next) => setTrail([...trail, next.id])}
            onEdit={() => {
              startEdit(looking);
              setTrail([]);
            }}
            onRefresh={() => {
              setChecking(looking);
              setTrail([]);
            }}
            onMerge={() => {
              setMerging(looking);
              setTrail([]);
            }}
            onDelete={() => {
              setTrail([]);
              void remove(looking);
            }}
          />
        </Modal>
      )}

      {!checkingAll ? null : (
        <Modal
          size="wide"
          title="Check every papered pedigree"
          description="For papers read months ago and quietly going stale since."
          onClose={() => setCheckingAll(false)}
        >
          <RefreshAllAncestors
            animals={outsiders}
            ourRegistrations={ourRegistrations}
            propertyId={propertyId}
            actorId={actorId}
            onDone={() => setCheckingAll(false)}
          />
        </Modal>
      )}

      {merging === undefined ? null : (
        <Modal
          key={merging.id}
          size="wide"
          title={`Merge another record into ${merging.name}`}
          description="For one animal imported from two associations — two records, two numbers, half the descendants on each."
          onClose={() => setMerging(undefined)}
        >
          <MergeAncestors
            keep={merging}
            others={outsiders.filter((entry) => entry.id !== merging.id)}
            profiles={profiles}
            animalNames={new Map(animals.map((entry) => [entry.id, displayName(entry)]))}
            propertyId={propertyId}
            actorId={actorId}
            onDone={() => setMerging(undefined)}
          />
        </Modal>
      )}

      {draft === undefined ? null : (
        <Modal
          key={editing?.id ?? "new"}
          placement="side"
          title={editing === undefined ? "New pedigree" : `Edit ${editing.name}`}
          description="Off the certificate. Only the name is required."
          onClose={() => setDraft(undefined)}
          footer={
            <>
              {/* Tied to the form by `form`, so it stays pinned while fields scroll. */}
              <Button type="submit" form={formId} variant="primary" busy={busy}>
                {editing === undefined ? "Add pedigree" : "Save pedigree"}
              </Button>
              <Button onClick={() => setDraft(undefined)}>Cancel</Button>
            </>
          }
        >
          <form
            id={formId}
            onSubmit={(event) => void submit(event)}
            className="flex flex-col gap-density"
          >
            <TextInput
              label="Name"
              hint="As it reads on the certificate."
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              required
            />
            <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
              <TextInput
                label="Registration number"
                numeric
                value={draft.regNumber}
                onChange={(event) => setDraft({ ...draft, regNumber: event.target.value })}
              />
              <Select
                label="Association"
                value={draft.association}
                placeholder="Not recorded"
                options={ASSOCIATIONS.map((value) => ({ value, label: value }))}
                onChange={(event) => setDraft({ ...draft, association: event.target.value })}
              />
            </div>
            <SearchSelect
              label="Sire"
              hint="Bulls only."
              value={draft.sire}
              placeholder="Unknown"
              clearLabel="Unknown"
              options={parentOptions.male.filter(
                (option) => option.value !== `external:${editing?.id ?? ""}`,
              )}
              onChange={(next) => setDraft({ ...draft, sire: next })}
            />
            <SearchSelect
              label="Dam"
              hint="Cows only."
              value={draft.dam}
              placeholder="Unknown"
              clearLabel="Unknown"
              options={parentOptions.female.filter(
                (option) => option.value !== `external:${editing?.id ?? ""}`,
              )}
              onChange={(next) => setDraft({ ...draft, dam: next })}
            />
            <Select
              label="Bull or cow"
              hint="Usually left to the pedigree. Set it to settle a disagreement."
              value={draft.sex}
              placeholder="Work it out from the pedigree"
              options={[
                { value: "male", label: "Bull" },
                { value: "female", label: "Cow" },
              ]}
              onChange={(event) => setDraft({ ...draft, sex: event.target.value })}
            />
            <TagInput
              label="Breed"
              hint="More than one for a cross. Empty follows the makeup on its papers."
              value={draft.breed}
              placeholder="Maine-Anjou"
              suggestions={breedSuggestions}
              onChange={(next) => setDraft({ ...draft, breed: next })}
            />
            <div className="grid grid-cols-1 gap-density sm:grid-cols-2">
              <TextInput
                label="Color"
                hint="Feeds the calf-color prediction."
                value={draft.color}
                onChange={(event) => setDraft({ ...draft, color: event.target.value })}
              />
              <TextInput
                label="Horns"
                hint="Polled, horned, scurred."
                value={draft.hornStatus}
                onChange={(event) => setDraft({ ...draft, hornStatus: event.target.value })}
              />
              <TextInput
                label="Tattoo"
                value={draft.tattoo}
                onChange={(event) => setDraft({ ...draft, tattoo: event.target.value })}
              />
              <TextInput
                label="Date of birth"
                type="date"
                value={draft.dob}
                onChange={(event) => setDraft({ ...draft, dob: event.target.value })}
              />
            </div>
            <TextArea
              label="Notes"
              rows={2}
              value={draft.notes}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />

            {error === undefined ? null : (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            )}
          </form>
        </Modal>
      )}
    </PageBody>
  );
}

/**
 * One of the three lists.
 *
 * A heading with a count rather than one table with a sortable column: the
 * question on this page is nearly always "which bull was that" or "which cow
 * was that", and two shorter lists answer it faster than one long one sorted
 * the right way. An empty group is not drawn at all — a heading over nothing
 * reads as a loading failure.
 *
 * Each row is the name, one line and at most one chip, and the whole row
 * opens the record — which is where everything that used to be four buttons
 * on every row now lives.
 */
function Group({
  title,
  rows,
  lineFor,
  chipFor,
  onOpen,
  note,
}: {
  readonly title: string;
  readonly rows: readonly ExternalAnimal[];
  readonly lineFor: (row: ExternalAnimal) => string;
  readonly chipFor: (row: ExternalAnimal) => ReactNode;
  readonly onOpen: (trail: readonly Ulid[]) => void;
  readonly note?: string;
}) {
  if (rows.length === 0) return null;

  return (
    <Section
      title={`${title} · ${rows.length}`}
      {...(note === undefined ? {} : { description: note })}
    >
      <ul
        aria-label={title}
        className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
      >
        {rows.map((row) => {
          const line = lineFor(row);
          const chip = chipFor(row);
          return (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onOpen([row.id])}
                className="flex min-h-[60px] w-full items-center gap-3 px-density py-2 text-left hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate font-semibold text-ink">{row.name}</span>
                  {line === "" ? null : <span className="truncate text-sm text-muted">{line}</span>}
                </span>
                {chip === undefined ? null : <span className="shrink-0">{chip}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
