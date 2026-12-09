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
import type { Animal, BaseRecord, Contact, TagColor, Ulid } from "@galaxy-farm/core";
import { isPet } from "@galaxy-farm/module-pets";
import type { Flock } from "@galaxy-farm/module-poultry";

import { NAV, SUB_SECTIONS, UTILITY } from "@/app/(admin)/_components/nav-groups";
import { animalHref, horseHref, petHref } from "@/lib/animal-slug";
import { ownerNamesById } from "@/lib/cattle-names";
import { herdMatchesSearch } from "@/lib/herd-search";
import { flockHref } from "@/lib/flock-slug";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { useRecords } from "@/lib/local/use-records";
import type { LocalStoreName } from "@/lib/local/store";
import { appPathFromLink } from "@/lib/share";

/**
 * One box for the whole farm (spec §7, §8 v0.9).
 *
 * The five destinations made the sidebar short by making the app deeper, and
 * depth is only free if anything can be reached by name. So this searches the
 * places a person actually looks for things — the herd, the ancestors, people,
 * kit, supplies — and every page, grouped by where each answer lives. Somebody
 * typing "Montego" should not need to know whether the bull is in the herd,
 * the pedigree or the catalog before they can find him.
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

/** An animal as the palette shows it: her face, her name, and whose she is. */
interface AnimalRowHit {
  readonly key: string;
  readonly href: string;
  readonly name: string;
  readonly tag: string | undefined;
  readonly tagColor: TagColor | undefined;
  readonly coat: string | undefined;
  readonly owner: string | undefined;
  readonly line: string;
}

interface Hit {
  readonly key: string;
  readonly href: string;
  readonly title: string;
  readonly line: string;
}

/** Up to five of one kind of record that match, as hits. */
function useHits<T extends BaseRecord>(
  store: LocalStoreName,
  propertyId: Ulid,
  text: string,
  toHit: (record: T) => Hit,
): readonly Hit[] {
  // Asked with an empty search when nothing is typed, then dropped: hooks
  // cannot be called conditionally, and five rows is a cheap read.
  const { records } = useRecords<T>(store, { propertyId, search: text, limit: 5 });
  return text === "" ? [] : records.map(toHit);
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

  // The dialog focuses itself on open so a screen reader hears its title.
  // That runs in the dialog's own effect, which React runs before this one —
  // so focusing the box here is what wins, and a search that then needed a tap
  // before typing would be one tap too many.
  useEffect(() => input.current?.focus(), []);

  const label = useAnimalLabel(propertyId);
  // The animals are searched on every word the herd search reads — name, call
  // name, tag, color, marks, breed, notes and the owner's name — and split into
  // ours and customers', so a customer's cow is found by her owner and shown
  // with that owner, as the herd list shows her.
  const { records: everyone } = useRecords<Animal>("animals", { propertyId });
  const { records: people0 } = useRecords<Contact>("contacts", { propertyId });
  const owners = useMemo(() => ownerNamesById(people0), [people0]);
  const ownerText = (animal: Animal) => {
    if (animal.ownerId === undefined) return undefined;
    const names = owners.get(animal.ownerId);
    return names === undefined ? undefined : Object.values(names).filter(Boolean).join(" ");
  };
  const matched =
    words === ""
      ? []
      : everyone
          .filter((animal) => herdMatchesSearch(animal, words, ownerText(animal)))
          .slice(0, 40);
  const animalRow = (animal: Animal): AnimalRowHit => ({
    key: animal.id,
    href: animalPage(animal),
    name: animal.ownership === "client" ? label(animal) : displayNameOr(animal, "Untagged"),
    tag: animal.tagNumber,
    tagColor: animal.tagColor,
    coat: animal.color,
    owner:
      animal.ownership === "client" && animal.ownerId !== undefined
        ? owners.get(animal.ownerId)
          ? Object.values(owners.get(animal.ownerId) ?? {})
              .filter(Boolean)
              .join(" ")
          : undefined
        : undefined,
    line: [animal.species, animal.status].filter(Boolean).join(" · "),
  });
  const animalGroups = [
    {
      label: "Ours",
      rows: matched.filter((animal) => animal.ownership !== "client").map(animalRow),
    },
    {
      label: "Customers'",
      rows: matched.filter((animal) => animal.ownership === "client").map(animalRow),
    },
  ].filter((group) => group.rows.length > 0);

  const flocks = useHits<Flock>("flocks", propertyId, words, (flock) => ({
    key: flock.id,
    href: flockHref(flock),
    title: flock.name,
    line: flock.species === "quail" ? "Quail flock" : "Flock",
  }));
  const ancestors = useHits<
    BaseRecord & { name?: string; regNumber?: string; association?: string }
  >("externalAnimals", propertyId, words, (record) => ({
    key: record.id,
    href: "/admin/cattle/ancestors",
    title: record.name ?? record.regNumber ?? "Unnamed",
    line: [record.association, record.regNumber].filter(Boolean).join(" "),
  }));
  const people = useHits<BaseRecord & { name?: string; company?: string }>(
    "contacts",
    propertyId,
    words,
    (record) => ({
      key: record.id,
      href: "/admin/contacts",
      title: record.name ?? record.company ?? "Unnamed",
      line: record.company ?? "Contact",
    }),
  );
  const kit = useHits<BaseRecord & { name?: string; make?: string; model?: string }>(
    "equipment",
    propertyId,
    words,
    (record) => ({
      key: record.id,
      href: `/admin/equipment/${record.id}`,
      title: record.name ?? "Unnamed",
      line: [record.make, record.model].filter(Boolean).join(" ") || "Equipment",
    }),
  );
  const supplies = useHits<BaseRecord & { name?: string; storageLocation?: string }>(
    "supplyItems",
    propertyId,
    words,
    (record) => ({
      key: record.id,
      href: "/admin/supplies",
      title: record.name ?? "Unnamed",
      line: record.storageLocation ?? "Supplies",
    }),
  );

  const lowered = words.toLowerCase();
  const pages: readonly Hit[] =
    lowered === ""
      ? []
      : PAGES.filter((page) => `${page.label} ${page.trail}`.toLowerCase().includes(lowered))
          .slice(0, 6)
          .map((page) => ({
            key: page.href,
            href: page.href,
            title: page.label,
            line: page.trail,
          }));

  const groups = [
    { label: "Flocks", hits: flocks },
    { label: "Ancestors", hits: ancestors },
    { label: "People", hits: people },
    { label: "Equipment", hits: kit },
    { label: "Supplies", hits: supplies },
    { label: "Pages", hits: pages },
  ].filter((group) => group.hits.length > 0);

  // A shared link pasted in — the way across from Safari on an iPhone, where
  // links never reach the installed app — opens the screen it points at.
  const linked = appPathFromLink(text);
  if (linked !== undefined) {
    groups.unshift({
      label: "Shared link",
      hits: [{ key: linked, href: linked, title: "Open the shared screen", line: linked }],
    });
  }

  const first = animalGroups[0]?.rows[0] ?? groups[0]?.hits[0];

  return (
    <Modal title="Search" onClose={onClose}>
      <form
        role="search"
        onSubmit={(event) => {
          // Enter takes the top answer, which is what a person typing a tag
          // number and pressing Return expects to happen.
          event.preventDefault();
          if (first !== undefined) {
            router.push(first.href);
            onClose();
          }
        }}
      >
        <label htmlFor="palette-search" className="sr-only">
          Search animals, people, kit and pages
        </label>
        <input
          id="palette-search"
          type="search"
          ref={input}
          autoComplete="off"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Animals, people, kit, pages, or paste a link…"
          className="h-12 w-full rounded-density border-2 border-action bg-panel px-4 text-density text-ink outline-none"
        />
      </form>

      {words === "" ? (
        <nav aria-label="Jump to" className="flex flex-wrap gap-2">
          {NAV.map((destination) => (
            <Link
              key={destination.href}
              href={destination.href}
              onClick={onClose}
              className="flex min-h-target items-center rounded-full border border-rule px-4 text-sm font-medium text-ink hover:bg-raised"
            >
              {destination.label}
            </Link>
          ))}
        </nav>
      ) : groups.length === 0 && animalGroups.length === 0 ? (
        <p className="text-sm text-muted">Nothing on this device is called “{words}”.</p>
      ) : (
        <div className="flex flex-col gap-4">
          {animalGroups.map((group) => (
            <section key={group.label} aria-label={group.label} className="flex flex-col gap-1">
              <h3 className="gf-label">{group.label}</h3>
              <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule">
                {group.rows.map((row) => (
                  <li key={row.key}>
                    <Link
                      href={row.href}
                      onClick={onClose}
                      className="flex min-h-target items-center gap-3 px-3 py-2 hover:bg-raised"
                    >
                      <AnimalFace
                        name={row.name}
                        coat={row.coat}
                        size="sm"
                        {...(row.tag === undefined
                          ? {}
                          : { tag: { number: row.tag, color: row.tagColor } })}
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-density font-semibold text-ink">
                          {row.name}
                        </span>
                        <span className="truncate text-sm text-muted">
                          {[row.owner === undefined ? undefined : `${row.owner}'s`, row.line]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {groups.map((group) => (
            <section key={group.label} aria-label={group.label} className="flex flex-col gap-1">
              <h3 className="gf-label">{group.label}</h3>
              <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule">
                {group.hits.map((hit) => (
                  <li key={hit.key}>
                    <Link
                      href={hit.href}
                      onClick={onClose}
                      className="flex min-h-target flex-col justify-center px-3 py-2 hover:bg-raised"
                    >
                      <span className="text-density font-semibold text-ink">{hit.title}</span>
                      {hit.line === "" ? null : (
                        <span className="text-sm text-muted">{hit.line}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {words === "" || linked !== undefined ? null : (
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
