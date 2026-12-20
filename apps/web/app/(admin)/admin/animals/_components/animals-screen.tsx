"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";

import {
  ACTION_TILE_CLASS,
  Button,
  buttonClass,
  EmptyState,
  Modal,
  optionLabel,
  PlusIcon,
  Select,
  TextInput,
  setHashValue,
  useHashFlag,
  useHashSearch,
  useHashTab,
  useHashValue,
} from "@galaxy-farm/ui";
import { useLegacyQuery } from "@/lib/use-hash-state";
import type { Icon } from "@phosphor-icons/react";

import {
  type Animal,
  type Contact,
  type Ulid,
  type Zone,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import type { BreedingRecord, CalvingRecord, HealthRecord } from "@galaxy-farm/module-cattle";
import type { EggLog, Flock, FlockAdjustment } from "@galaxy-farm/module-poultry";

import {
  animalEntries,
  classChoices,
  filterEntries,
  GROUP_BY_LABELS,
  GROUP_BYS,
  GROUP_LABELS,
  groupEntries,
  PET_GROUPS,
  resolveClass,
  viewFacts,
  type AnimalGroup,
  type EntryView,
  type GroupBy,
} from "@/app/(admin)/admin/animals/_components/animal-entries";
import { AnimalTile } from "@/app/(admin)/admin/animals/_components/animal-tile";
import { ViewToggle, type ViewChoice } from "@/app/(admin)/_components/view-toggle";
import { ownerBands } from "@/lib/owner-color";
import { SpeciesTitle } from "@/app/(admin)/_components/species-switcher";
import { DEFAULT_ANIMAL_HOME, isAnimalHome } from "@/lib/last-species";
import { logHref } from "@/app/(admin)/admin/log/_components/log-kinds";
import { AnimalListRow } from "@/app/(admin)/admin/animals/_components/animal-list-row";
import { Chip, ChipRow } from "@/app/(admin)/admin/cattle/[id]/_components/record-rows";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useGestationDays } from "@/lib/local/use-gestation-days";
import { useRecords } from "@/lib/local/use-records";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Animals — every one on the place, in one list (V2 Animals).
 *
 * The species screens stay where they are; this is the way in that does not
 * make anybody remember which species a name belongs to. The species switch,
 * search, the animals as tiles grouped by where they are (look K3), and a
 * Select mode for "these four all got the same shot" — which hands the picked animals to the Log flow
 * rather than growing a second way to write a record here.
 *
 * Filter and group sit behind one button — where it stands (outside or in),
 * sex, status, class, and grouping by any of those — and live in the address,
 * so "the heifers in Pasture 3" survives opening one of them and coming Back.
 *
 * The same screen is each species' own page (`species`): Horses, Chickens,
 * Dogs, Cats — the herd page's shape for every animal on the place, with the
 * species chips swapped for that species' classes and its own Add. One
 * component, so the pages cannot drift apart.
 */

/** One of a species page's big buttons: the job, as a link into the Log or a tool. */
export interface QuickAction {
  readonly label: string;
  readonly href: string;
  /** A Phosphor icon, drawn in the action color beside the word. */
  readonly icon: Icon;
}

/** How a species page adds one: a link elsewhere, or its own form in place. */
export interface AddAction {
  readonly label: string;
  readonly href?: string;
  /** Draws the species' existing add form; `close` hides it again. */
  readonly render?: (close: () => void) => ReactNode;
}

const ACTION_LINK = buttonClass("primary");
const ADD_LINK = buttonClass("secondary");
/** Rows a list needs before its search, filters and Select show. */
const LIST_TOOLS_FROM = 6;

type Layout = "tags" | "list";
const LAYOUTS: readonly ViewChoice<Layout>[] = [
  { key: "tags", label: "Tags" },
  { key: "list", label: "List" },
];

export function AnimalsScreen({
  propertyId,
  species,
  basePath = "/admin/animals",
  add = { label: "Add animal", href: "/admin/cattle?add=1" },
  glance,
  actions,
}: {
  readonly propertyId: Ulid;
  /** One species' page rather than every animal on the place. */
  readonly species?: AnimalGroup;
  /** Where this list lives: the switcher and the Log's way back. */
  readonly basePath?: string;
  readonly add?: AddAction;
  /** The species' own at-a-glance panel, under the title. */
  readonly glance?: ReactNode;
  /** The species' common jobs, as big buttons. */
  readonly actions?: readonly QuickAction[];
}) {
  const query = { propertyId };
  const gestationDays = useGestationDays(propertyId);
  const label = useAnimalLabel(propertyId);
  const { records: animals, loading } = useRecords<Animal>("animals", query);
  const { records: flocks, loading: flocksLoading } = useRecords<Flock>("flocks", query);
  const { records: adjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: eggLogs } = useRecords<EggLog>("eggLogs", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);

  // Every filter, the sort and the search live in the hash (decision 79). The
  // names are the ones this list's `?` links always used, so an old link lands.
  useLegacyQuery([
    ["where", "where"],
    ["sex", "sex"],
    ["status", "status"],
    ["class", "class"],
    ["by", "by"],
  ]);
  const [filtering, setFiltering] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selectOn, setSelectOn] = useState(false);
  const [selected, setSelected] = useState<readonly Ulid[]>([]);

  // One clock for the render, so a class or a due date cannot flip mid-list.
  const now = useMemo(() => new Date(), []);

  const owners = useMemo(
    () => new Map(contacts.map((contact) => [contact.id, contact.name] as const)),
    [contacts],
  );
  const entries = useMemo(
    () =>
      animalEntries({
        owners,
        animals,
        flocks,
        adjustments,
        zones,
        assignments,
        health,
        breedings,
        calvings,
        eggLogs,
        defaultGestationDays: gestationDays,
        label,
        now,
      }),
    [
      animals,
      flocks,
      adjustments,
      zones,
      assignments,
      health,
      breedings,
      calvings,
      eggLogs,
      gestationDays,
      label,
      owners,
      now,
    ],
  );

  const group: AnimalGroup | "" = species ?? "";
  const mine = group === "" ? entries : entries.filter((entry) => entry.group === group);
  // What the filters offer: only what exists, so no choice leads to nothing.
  const classes = classChoices(mine);
  const statuses = [...new Set(mine.map((entry) => entry.status))].sort();
  const places = zones
    .filter((zone) => zone.active)
    .sort(
      (left, right) =>
        Number(left.indoor) - Number(right.indoor) || left.name.localeCompare(right.name),
    );

  // Pets live in the house and livestock needs a pen, so each list offers the one that applies.
  const anyPets = mine.some((entry) => PET_GROUPS.has(entry.group));
  const anyStock = mine.some((entry) => !PET_GROUPS.has(entry.group));
  const [where, setWhere] = useHashTab<string>(
    "where",
    ["", "none", "house", ...places.map((zone) => zone.id as string)],
    "",
  );
  const [sex, setSex] = useHashTab<string>("sex", ["", "female", "male"], "");
  const [status, setStatus] = useHashTab<string>("status", ["", ...statuses], "");
  // The class is written as its key (`class=cow`, the same part /admin/cattle
  // writes). It is read against this list's own classes, so an old label-cased
  // link (`class=Cow`) still lands, and a value that names no class shows all.
  // Not a `useHashTab`: its choices are words, which a label-cased link has to
  // match case-insensitively, and the key is derived from the list, not fixed.
  const kind = resolveClass(useHashValue("class"), classes);
  const setKind = (key: string) => setHashValue("class", key === "" ? undefined : key);
  const [groupBy, setGroupBy] = useHashTab<GroupBy>("by", GROUP_BYS, "");
  const [search, setSearch] = useHashSearch("q");
  const [showGone, setShowGone] = useHashFlag("archived");
  /** Tiles by place, or the list. Picking several for the Log is done on the list. */
  const [layout, setLayout] = useHashTab<Layout>("layout", ["tags", "list"], "tags");
  const view: EntryView = { where, sex, status, kind, groupBy };

  const here = mine.filter((entry) => entry.onFarm);
  const gone = mine.length - here.length;
  // Asking for a status — sold, dead — is asking to see the ones no longer here.
  const pool = showGone || view.status !== "" ? mine : here;
  const viewed = filterEntries(pool, view);

  const needle = search.trim().toLowerCase();
  const shown = viewed.filter((entry) => needle === "" || entry.haystack.includes(needle));
  const facts = viewFacts(view, zones, classes);
  const narrowed = needle !== "" || facts.length > 0;
  // A list of a few is read at a glance: search, Filter & group, Select and
  // the class chips wait until there are six (audit C19, extends C3). A link
  // that already narrows or groups the list keeps them, so it can be undone.
  const tools = mine.length >= LIST_TOOLS_FROM || narrowed || view.groupBy !== "";
  // Select mode ends with its tools: a list that drops under six is not left
  // picking with no Done.
  const selecting = selectOn && tools;
  const asTiles = layout === "tags" && !selecting;
  // Tiles are always in groups: by where they are, unless something else was asked for.
  const sections =
    asTiles && view.groupBy === ""
      ? groupEntries(shown, "where", { standing: true })
      : groupEntries(shown, view.groupBy);
  // Nobody placed anywhere is one plain grid, not a grid headed "Not placed",
  // and so is every pet at home: a page of dogs headed "The house" says nothing.
  const headed = !(
    asTiles &&
    view.groupBy === "" &&
    sections.length === 1 &&
    (sections[0]?.label === "Not placed" || sections[0]?.label === "The house")
  );

  // A cow is drawn as her ear tag, and a customer's wears her owner's band.
  const cattleById = useMemo(
    () =>
      new Map(
        animals
          .filter((animal) => animal.species === "cattle")
          .map((animal) => [animal.id, animal] as const),
      ),
    [animals],
  );
  // The same pick the cattle page makes, so an owner is one color on both.
  const bandOf = useMemo(
    () => ownerBands([...cattleById.values()], contacts),
    [cattleById, contacts],
  );

  // On a species page the chips are its classes, counted before the search.
  const kindCounts = new Map(
    classes.map((choice) => [
      choice.key,
      filterEntries(pool, { ...view, kind: "" }).filter((entry) => entry.classKey === choice.key)
        .length,
    ]),
  );
  const title = group === "" ? "Animals" : GROUP_LABELS[group];
  function toggle(id: Ulid) {
    setSelected((was) => (was.includes(id) ? was.filter((held) => held !== id) : [...was, id]));
  }

  function toggleSelecting() {
    setSelectOn(!selecting);
    setSelected([]);
  }

  if (loading || flocksLoading) return <RecordsWait label="Loading the animals…" />;

  const addButton = (className: string, children: ReactNode) =>
    add.href !== undefined ? (
      <Link href={add.href} className={className}>
        {children}
      </Link>
    ) : (
      <button type="button" onClick={() => setAdding(true)} className={className}>
        {children}
      </button>
    );

  return (
    <div className="flex flex-col gap-density">
      {/* The species switch is the layout's (look K3); this names the page. The search and the filters come next. */}
      <SpeciesTitle
        current={isAnimalHome(basePath) ? basePath : DEFAULT_ANIMAL_HOME}
        detail={`${here.length} here`}
      />

      <div className="flex items-end gap-2">
        {tools ? (
          <div className="min-w-0 flex-1">
            <TextInput
              label="Find an animal"
              hideLabel
              placeholder="Find by name or tag"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        ) : null}
        {addButton(
          `${ADD_LINK} shrink-0 whitespace-nowrap`,
          <>
            <PlusIcon />
            {add.label}
          </>,
        )}
      </div>

      {/* Without the tools the row keeps only the desktop layout choice. */}
      <div className={`${tools ? "flex" : "hidden md:flex"} flex-wrap items-center gap-2`}>
        {!tools ? null : (
          <>
            <Button aria-haspopup="dialog" onClick={() => setFiltering(true)}>
              Filter &amp; group{facts.length === 0 ? "" : ` (${facts.length})`}
            </Button>
            <Button
              variant={selecting ? "primary" : "secondary"}
              aria-pressed={selecting}
              onClick={toggleSelecting}
            >
              {selecting ? "Done" : "Select"}
            </Button>
            {view.groupBy === "" ? null : (
              <span className="text-sm text-muted">
                Grouped by {GROUP_BY_LABELS[view.groupBy].toLowerCase()}
              </span>
            )}
          </>
        )}
        {/* Picking several is done on the list, so the choice is put away until Done. */}
        {selecting ? null : (
          <ViewToggle
            label="Show the animals as"
            choices={LAYOUTS}
            value={layout}
            onPick={setLayout}
            className="ml-auto hidden md:flex"
          />
        )}
      </div>

      {tools && group !== "" && classes.length >= 2 ? (
        <ChipRow label={`Filter ${title.toLowerCase()} by class`}>
          <Chip on={view.kind === ""} onClick={() => setKind("")}>
            All{" "}
            <span className="gf-numeric text-xs opacity-80">
              {filterEntries(pool, { ...view, kind: "" }).length}
            </span>
          </Chip>
          {classes.map((choice) => (
            // Pressing the one already on goes back to all of them.
            <Chip
              key={choice.key}
              on={view.kind === choice.key}
              onClick={() => setKind(view.kind === choice.key ? "" : choice.key)}
            >
              {choice.label}{" "}
              <span className="gf-numeric text-xs opacity-80">{kindCounts.get(choice.key)}</span>
            </Chip>
          ))}
        </ChipRow>
      ) : null}

      {narrowed ? (
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted" aria-live="polite">
          <span>
            Showing {shown.length} of {pool.length}
            {facts.length === 0 ? "" : ` · ${facts.join(" · ")}`}
          </span>
          <button
            type="button"
            onClick={() => {
              setWhere("");
              setSex("");
              setStatus("");
              setKind("");
              setSearch("");
            }}
            className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
          >
            Clear
          </button>
        </p>
      ) : null}

      {shown.length === 0 ? (
        <EmptyState
          title={
            mine.length === 0
              ? group === ""
                ? "No animals yet"
                : `No ${title.toLowerCase()} yet`
              : needle !== ""
                ? `Nothing matches "${search}"`
                : narrowed
                  ? "None match these filters"
                  : "None here now"
          }
          detail={
            mine.length === 0
              ? `${add.label} and it shows up here.`
              : needle !== ""
                ? "Search looks at name and tag."
                : narrowed
                  ? "Clear a filter to see more."
                  : `${gone} ${gone === 1 ? "is" : "are"} no longer here. The button below shows ${gone === 1 ? "it" : "them"}.`
          }
        />
      ) : (
        sections.map((section) => (
          <section
            key={section.label}
            aria-label={section.label === "" || !headed ? undefined : section.label}
            className="flex flex-col gap-2"
          >
            {section.label === "" || !headed ? null : asTiles ? (
              <h2 className="flex items-baseline justify-between gap-2 font-heading text-lg font-semibold text-ink">
                {section.label}
                <span className="gf-numeric text-sm font-normal text-muted">
                  {section.entries.length}
                </span>
              </h2>
            ) : (
              <h2 className="flex items-baseline gap-2 text-sm font-semibold text-ink">
                {section.label}
                <span className="gf-numeric text-xs font-normal text-muted">
                  {section.entries.length}
                </span>
              </h2>
            )}
            <ul
              aria-label={
                section.label === "" || !headed
                  ? group === ""
                    ? "Animals on this property"
                    : `${title} on this property`
                  : section.label
              }
              className={
                asTiles
                  ? "m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-2 p-0"
                  : "flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
              }
            >
              {section.entries.map((entry) =>
                asTiles ? (
                  <li key={`${entry.group}:${entry.id}`} className="flex min-w-0">
                    <AnimalTile
                      entry={entry}
                      cow={cattleById.get(entry.id)}
                      owner={bandOf(cattleById.get(entry.id))}
                    />
                  </li>
                ) : (
                  <AnimalListRow
                    key={`${entry.group}:${entry.id}`}
                    entry={entry}
                    selecting={selecting}
                    selected={selected.includes(entry.id)}
                    onToggle={() => toggle(entry.id)}
                  />
                ),
              )}
            </ul>
          </section>
        ))
      )}

      {filtering ? (
        <Modal
          title="Filter and group"
          placement="side"
          onClose={() => setFiltering(false)}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              {facts.length === 0 && view.groupBy === "" ? null : (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setWhere("");
                    setSex("");
                    setStatus("");
                    setKind("");
                    setGroupBy("");
                  }}
                >
                  Clear all
                </Button>
              )}
              <Button variant="primary" onClick={() => setFiltering(false)}>
                Show {shown.length}
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-density">
            <Select
              label="Where"
              value={view.where}
              onChange={(event) => setWhere(event.target.value)}
              options={[
                { value: "", label: "Anywhere" },
                ...places.map((zone) => ({
                  value: zone.id,
                  label: zone.indoor ? `${zone.name} · inside` : zone.name,
                })),
                ...(anyPets ? [{ value: "house", label: "The house" }] : []),
                ...(anyStock ? [{ value: "none", label: "Not placed outside" }] : []),
              ]}
            />
            <Select
              label="Sex"
              value={view.sex}
              onChange={(event) => setSex(event.target.value)}
              options={[
                { value: "", label: "Either" },
                { value: "female", label: "Female" },
                { value: "male", label: "Male" },
              ]}
            />
            <Select
              label="Status"
              value={view.status}
              onChange={(event) => setStatus(event.target.value)}
              options={[
                { value: "", label: "On the farm" },
                ...statuses.map((status) => ({ value: status, label: optionLabel(status) })),
              ]}
            />
            <Select
              label="Class"
              value={view.kind}
              onChange={(event) => setKind(event.target.value)}
              options={[
                { value: "", label: "Any" },
                ...classes.map((choice) => ({ value: choice.key, label: choice.label })),
              ]}
            />
            <Select
              label="Group by"
              value={view.groupBy}
              onChange={(event) => setGroupBy(event.target.value as GroupBy)}
              options={GROUP_BYS.map((by) => ({ value: by, label: GROUP_BY_LABELS[by] }))}
            />
          </div>
        </Modal>
      ) : null}

      {gone === 0 ? null : (
        <button
          type="button"
          onClick={() => setShowGone(!showGone)}
          className="inline-flex min-h-target items-center self-start text-sm font-semibold text-action underline-offset-2 hover:underline"
        >
          {showGone ? "Hide the ones no longer here" : `Show ${gone} no longer here`}
        </button>
      )}

      {/* On a phone the choice of tiles or list sits under the animals, out of the way of them. */}
      {selecting ? null : (
        <ViewToggle
          label="Show the animals as"
          choices={LAYOUTS}
          value={layout}
          onPick={setLayout}
          className="flex self-start md:hidden"
        />
      )}

      {/* The species' own jobs and facts (decision 45), under the animals since look K3. */}
      {actions === undefined || actions.length === 0 ? null : (
        <nav
          aria-label={`Quick actions for ${title.toLowerCase()}`}
          className="grid grid-cols-4 gap-2"
        >
          {actions.map((action) => (
            <Link key={action.label} href={action.href} className={ACTION_TILE_CLASS}>
              <action.icon aria-hidden size={24} weight="duotone" className="text-action" />
              {action.label}
            </Link>
          ))}
        </nav>
      )}

      {glance}

      {selecting ? (
        // Sticky rather than fixed, so it sits above the phone's tab bar and
        // inside the page column on a laptop without knowing where the rail is.
        <div className="sticky bottom-[calc(4.5rem+var(--safe-bottom))] z-20 flex items-center justify-between gap-3 rounded-density border border-rule bg-panel p-2 pl-4 shadow-float md:bottom-4">
          <span className="text-sm font-semibold text-ink" aria-live="polite">
            {selected.length} selected
          </span>
          {selected.length === 0 ? (
            <span aria-disabled="true" className={`${ACTION_LINK} cursor-not-allowed opacity-50`}>
              Log for them
            </span>
          ) : (
            <Link href={logHref({ animals: selected, from: basePath })} className={ACTION_LINK}>
              Log for them
            </Link>
          )}
        </div>
      ) : null}

      {adding && add.render !== undefined ? add.render(() => setAdding(false)) : null}
    </div>
  );
}
