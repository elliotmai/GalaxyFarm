"use client";

import Link from "next/link";
import { displayNameOr } from "@galaxy-farm/core";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { AnimalFace, Modal } from "@galaxy-farm/ui";
import type { Animal, BaseRecord, Contact, Ulid, Zone } from "@galaxy-farm/core";
import { isPet } from "@galaxy-farm/module-pets";
import type { BreedingGroup, SemenInventory } from "@galaxy-farm/module-cattle";
import type { Flock } from "@galaxy-farm/module-poultry";

import { NAV, SUB_SECTIONS, UTILITY } from "@/app/(admin)/_components/nav-groups";
import {
  deviceStorage,
  rankSearch,
  readRecent,
  rememberRecent,
  type Candidate,
  type AnimalCandidate,
  type RecentHit,
  type SearchRow,
} from "@/app/(admin)/_components/search-rank";
import { animalHref, horseHref, petHref } from "@/lib/animal-slug";
import { ownerNamesById } from "@/lib/cattle-names";
import { flockHref } from "@/lib/flock-slug";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";
import { appPathFromLink } from "@/lib/share";

/**
 * One box for the whole farm (spec §7, §8 v0.9).
 *
 * The five destinations made the sidebar short by making the app deeper, and
 * depth is only free if anything can be reached by name. So this searches the
 * places a person actually looks for things — the herd, the ancestors, people,
 * groups, pens, sires, kit, supplies — and every page, in the order
 * `rankSearch` gives. Somebody typing "Montego" should not need to know whether
 * the bull is in the herd, the pedigree or the catalog before they can find him.
 *
 * Everything here reads the device, so it works at zero bars like the rest of
 * the admin. The association catalog is the exception — it lives on a server —
 * so it is offered as a link that carries the words across rather than
 * searched from here.
 */

interface PaletteControls {
  readonly open: () => void;
}

const PaletteContext = createContext<PaletteControls>({ open: () => {} });

export const useSearchPalette = (): PaletteControls => useContext(PaletteContext);

/** A page of the app, under the name somebody would type for it. */
interface PageHit {
  readonly href: string;
  readonly label: string;
  readonly trail: string;
}

/** Every page the nav reaches, each once, with where it sits. */
function allPages(): readonly PageHit[] {
  const seen = new Set<string>();
  const pages: PageHit[] = [];
  const add = (href: string, label: string, trail: string) => {
    if (seen.has(href)) return;
    seen.add(href);
    pages.push({ href, label, trail });
  };

  for (const destination of NAV) {
    add(destination.href, destination.label, destination.label);
    for (const section of destination.sections) {
      add(section.href, section.label, destination.label);
      for (const view of SUB_SECTIONS[section.href] ?? []) {
        add(view.href, view.label, `${destination.label} › ${section.label}`);
      }
    }
  }
  for (const item of UTILITY) add(item.href, item.label, "Settings");
  for (const item of SUB_SECTIONS["/admin/settings"] ?? []) add(item.href, item.label, "Settings");

  return pages;
}

const PAGES = allPages();

export function SearchPaletteProvider({
  propertyId,
  children,
}: {
  readonly propertyId: Ulid;
  readonly children: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const open = useCallback(() => setOpen(true), []);

  // ⌘K on a Mac, Ctrl+K elsewhere — the shortcut every other app with a
  // command palette has taught. `/` as well, which is what a search box on the
  // web has answered to for twenty years, but only outside a text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
      if (
        (event.key === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !typing)
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const controls = useMemo(() => ({ open }), [open]);

  return (
    <PaletteContext.Provider value={controls}>
      {children}
      {isOpen ? <SearchPalette propertyId={propertyId} onClose={() => setOpen(false)} /> : null}
    </PaletteContext.Provider>
  );
}

/**
 * An animal's own page, the same address the Animals list opens. A bird kept
 * by name goes to the flocks, since which flock is hers needs her placement,
 * and the search reads five rows, not the yard.
 */
function animalPage(animal: Animal): string {
  if (animal.species === "cattle") return animalHref(animal);
  if (animal.species === "horse") return horseHref(animal);
  if (isPet(animal)) return petHref(animal);
  return "/admin/chickens/flock";
}

/** One list of results: an animal's face and owner where there is one, a title and a line elsewhere. */
function ResultRows({
  rows,
  onPick,
}: {
  readonly rows: readonly SearchRow[];
  readonly onPick: (row: SearchRow) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule">
      {rows.map((row) => (
        <li key={row.key}>
          <Link
            href={row.href}
            onClick={() => onPick(row)}
            className="flex min-h-target items-center gap-3 px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action"
          >
            {row.face === undefined ? null : (
              <AnimalFace
                name={row.face.name}
                coat={row.face.coat}
                size="sm"
                {...(row.face.tag === undefined ? {} : { tag: row.face.tag })}
              />
            )}
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-density font-semibold text-ink">{row.title}</span>
              {row.line === "" ? null : (
                <span className="truncate text-sm text-muted">{row.line}</span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function SearchPalette({
  propertyId,
  onClose,
}: {
  readonly propertyId: Ulid;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const words = text.trim();
  const input = useRef<HTMLInputElement>(null);
  const [recent] = useState<readonly RecentHit[]>(() => readRecent(deviceStorage()));
  const [departedOpen, setDepartedOpen] = useState(false);

  // The dialog focuses itself on open so a screen reader hears its title.
  // That runs in the dialog's own effect, which React runs before this one —
  // so focusing the box here is what wins, and a search that then needed a tap
  // before typing would be one tap too many.
  useEffect(() => input.current?.focus(), []);

  const label = useAnimalLabel(propertyId);
  const animalsRead = useRecords<Animal>("animals", { propertyId });
  const peopleRead = useRecords<Contact>("contacts", { propertyId });
  const groupsRead = useRecords<BreedingGroup>("breedingGroups", { propertyId });
  const zonesRead = useRecords<Zone>("zones", { propertyId });
  const strawsRead = useRecords<SemenInventory>("semenInventory", { propertyId });
  const flocksRead = useRecords<Flock>("flocks", { propertyId });
  const ancestorsRead = useRecords<
    BaseRecord & { name?: string; regNumber?: string; association?: string }
  >("externalAnimals", { propertyId });
  const kitRead = useRecords<BaseRecord & { name?: string; make?: string; model?: string }>(
    "equipment",
    { propertyId },
  );
  const suppliesRead = useRecords<BaseRecord & { name?: string; storageLocation?: string }>(
    "supplyItems",
    { propertyId },
  );
  const everyone = animalsRead.records;
  const people = peopleRead.records;
  const breedingGroups = groupsRead.records;
  const zones = zonesRead.records;
  const straws = strawsRead.records;
  const flocks = flocksRead.records;
  const ancestors = ancestorsRead.records;
  const kit = kitRead.records;
  const supplies = suppliesRead.records;
  // Until every store has been read, "nothing found" would be a guess.
  const reading = [
    animalsRead,
    peopleRead,
    groupsRead,
    zonesRead,
    strawsRead,
    flocksRead,
    ancestorsRead,
    kitRead,
    suppliesRead,
  ].some((read) => read.loading);

  const owners = useMemo(() => ownerNamesById(people), [people]);
  // A customer's cow is found by her owner's name, and shown with it, as the
  // herd list shows her.
  const ownerText = (animal: Animal) => {
    if (animal.ownerId === undefined) return undefined;
    const names = owners.get(animal.ownerId);
    return names === undefined ? undefined : Object.values(names).filter(Boolean).join(" ");
  };
  // A person opens their cattle page when they have cattle on file. Their
  // requests are on the server, not this device, so they do not count here.
  const ownerIds = useMemo(
    () =>
      new Set(everyone.flatMap((animal) => (animal.ownerId === undefined ? [] : [animal.ownerId]))),
    [everyone],
  );

  const animalRow = (animal: Animal): SearchRow => {
    const owner =
      animal.ownership === "client" && animal.ownerId !== undefined
        ? owners.get(animal.ownerId)
        : undefined;
    const ownerLine =
      owner === undefined ? undefined : `${Object.values(owner).filter(Boolean).join(" ")}'s`;
    return {
      key: animal.id,
      href: animalPage(animal),
      title: animal.ownership === "client" ? label(animal) : displayNameOr(animal, "Untagged"),
      line: [ownerLine, [animal.species, animal.status].filter(Boolean).join(" · ")]
        .filter(Boolean)
        .join(" · "),
      face: {
        name: animal.ownership === "client" ? label(animal) : displayNameOr(animal, "Untagged"),
        coat: animal.color,
        ...(animal.tagNumber === undefined
          ? {}
          : { tag: { number: animal.tagNumber, color: animal.tagColor } }),
      },
    };
  };

  const animals: readonly AnimalCandidate[] =
    words === ""
      ? []
      : everyone.map((animal) => ({
          name: animal.name,
          callName: animal.callName,
          tagNumber: animal.tagNumber,
          secondTag: animal.secondTag,
          tagColor: animal.tagColor,
          color: animal.color,
          marks: animal.marks,
          breed: animal.breed,
          notes: animal.notes,
          status: animal.status,
          ownerName: ownerText(animal),
          row: animalRow(animal),
        }));

  const personRow = (contact: Contact): SearchRow => ({
    key: contact.id,
    href: ownerIds.has(contact.id)
      ? `/admin/customers/${contact.id}`
      : `/admin/contacts?open=${contact.id}`,
    title: contact.name,
    line: contact.company ?? "Contact",
  });

  const results = rankSearch(text, {
    animals,
    people: people.map((contact): Candidate => ({
      row: personRow(contact),
      fields: [contact.name, contact.firstName, contact.lastName, contact.company, contact.notes],
    })),
    pages: PAGES.map((page) => ({
      row: { key: page.href, href: page.href, title: page.label, line: page.trail },
      fields: [page.label, page.trail],
    })),
    breedingGroups: breedingGroups.map((group) => ({
      row: {
        key: group.id,
        href: "/admin/cattle/group",
        title: group.name,
        line: "Breeding group",
      },
      fields: [group.name, group.notes],
    })),
    places: zones
      .filter((zone) => zone.type === "pen" || zone.type === "pasture")
      .map((zone) => ({
        row: {
          key: zone.id,
          href: `/admin/pastures?zone=${zone.id}`,
          title: zone.name,
          line: zone.type === "pen" ? "Pen" : "Pasture",
        },
        fields: [zone.name],
      })),
    sires: straws
      .filter((straw) => straw.strawsOnHand > 0)
      .map((straw) => ({
        row: {
          key: straw.id,
          href: "/admin/cattle/breeding",
          title: straw.sireName,
          line: [
            straw.tank === undefined ? undefined : `Tank ${straw.tank}`,
            `${straw.strawsOnHand} on hand`,
          ]
            .filter(Boolean)
            .join(" · "),
        },
        fields: [straw.sireName, straw.tank, straw.canister, straw.cane, straw.source, straw.notes],
      })),
    flocks: flocks.map((flock) => ({
      row: {
        key: flock.id,
        href: flockHref(flock),
        title: flock.name,
        line: flock.species === "quail" ? "Quail flock" : "Flock",
      },
      fields: [flock.name, flock.breedMix, flock.notes],
    })),
    equipment: kit.map((record) => ({
      row: {
        key: record.id,
        href: `/admin/equipment/${record.id}`,
        title: record.name ?? "Unnamed",
        line: [record.make, record.model].filter(Boolean).join(" ") || "Equipment",
      },
      fields: [record.name, record.make, record.model],
    })),
    supplies: supplies.map((record) => ({
      row: {
        key: record.id,
        href: "/admin/supplies",
        title: record.name ?? "Unnamed",
        line: record.storageLocation ?? "Supplies",
      },
      fields: [record.name, record.storageLocation],
    })),
    ancestors: ancestors.map((record) => ({
      row: {
        key: record.id,
        href: "/admin/cattle/ancestors",
        title: record.name ?? record.regNumber ?? "Unnamed",
        line: [record.association, record.regNumber].filter(Boolean).join(" "),
      },
      fields: [record.name, record.regNumber],
    })),
  });

  // A shared link pasted in — the way across from Safari on an iPhone, where
  // links never reach the installed app — opens the screen it points at.
  const linked = appPathFromLink(text);
  const sharedRow: SearchRow | undefined =
    linked === undefined
      ? undefined
      : { key: linked, href: linked, title: "Open the shared screen", line: linked };
  const sections =
    sharedRow === undefined
      ? results.sections
      : [{ label: "Shared link", rows: [sharedRow] }, ...results.sections];

  // Remembered for the empty box, unless it is a shared link, which is not a
  // thing the farm holds.
  const choose = (row: SearchRow) => {
    if (row !== sharedRow) rememberRecent(deviceStorage(), { href: row.href, label: row.title });
    onClose();
  };

  const first = sections[0]?.rows[0];

  return (
    <Modal title="Search" onClose={onClose}>
      <form
        role="search"
        onSubmit={(event) => {
          // Enter takes the top answer, which is what a person typing a tag
          // number and pressing Return expects to happen.
          event.preventDefault();
          if (first !== undefined) {
            choose(first);
            router.push(first.href);
          }
        }}
      >
        <label htmlFor="palette-search" className="sr-only">
          Search animals, people, pens, groups, kit and pages
        </label>
        <input
          id="palette-search"
          type="search"
          ref={input}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Name, tag, page, or paste a link"
          className="h-12 w-full rounded-density border-2 border-action bg-panel px-4 text-density text-ink outline-none"
        />
      </form>

      {words === "" ? (
        recent.length === 0 ? (
          <p className="text-sm text-muted">
            Animals, people and pages you open from here are listed here.
          </p>
        ) : (
          <section aria-label="Recently opened" className="flex flex-col gap-1">
            <h3 className="gf-label">Recently opened</h3>
            <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule">
              {recent.map((hit) => (
                <li key={hit.href}>
                  <Link
                    href={hit.href}
                    onClick={onClose}
                    className="flex min-h-target flex-col justify-center px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-action"
                  >
                    <span className="text-density font-semibold text-ink">{hit.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      ) : sections.length === 0 && results.departed.length === 0 ? (
        <p role="status" className="text-sm text-muted">
          {reading
            ? "Looking on this device…"
            : `Nothing on this device is called “${words}”.`}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {sections.map((section) => (
            <section key={section.label} aria-label={section.label} className="flex flex-col gap-1">
              <h3 className="gf-label">{section.label}</h3>
              <ResultRows rows={section.rows} onPick={choose} />
            </section>
          ))}
          {results.departed.length === 0 ? null : (
            <section aria-label="Departed" className="flex flex-col gap-1">
              <button
                type="button"
                aria-expanded={departedOpen}
                onClick={() => setDepartedOpen((open) => !open)}
                className="flex min-h-target items-center rounded-density border border-rule px-3 text-left text-density text-action underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                {`${results.departed.length} departed · ${departedOpen ? "Hide" : "Show"}`}
              </button>
              {departedOpen ? <ResultRows rows={results.departed} onPick={choose} /> : null}
            </section>
          )}
        </div>
      )}

      {words === "" || linked !== undefined || !results.catalog ? null : (
        <Link
          href={`/admin/cattle/catalog?text=${encodeURIComponent(words)}`}
          onClick={onClose}
          className="text-sm font-medium text-action underline underline-offset-4"
        >
          Search the association catalog for “{words}”
        </Link>
      )}
    </Modal>
  );
}
