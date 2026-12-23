"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { Modal, faceOf } from "@galaxy-farm/ui";
import type { Animal, BaseRecord, Contact, Ulid, Zone } from "@galaxy-farm/core";
import {
  isFinished,
  type BreedingGroup,
  type GroupDropOff,
  type SemenInventory,
} from "@galaxy-farm/module-cattle";
import type { Flock } from "@galaxy-farm/module-poultry";

import {
  ASK_QUESTIONS,
  draftFrom,
  draftHref,
  draftLines,
  draftSeeds,
  namedAnimals,
  questionIn,
  whereAsked,
} from "@/app/(admin)/_components/ask";
import { AskAnswer, WhereAnswer } from "@/app/(admin)/_components/ask-answers";
import { AskHiveButton, AskHiveFrame } from "@/app/(admin)/_components/ask-hive";
import { NAV, SUB_SECTIONS, UTILITY } from "@/app/(admin)/_components/nav-groups";
import { ResultRows } from "@/app/(admin)/_components/result-rows";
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
import { animalPage } from "@/lib/animal-slug";
import { ownerNamesById } from "@/lib/cattle-names";
import { flockHref } from "@/lib/flock-slug";
import { useAnimalLabel } from "@/lib/local/use-animal-label";
import { seedLogDrafts } from "@/lib/log-draft";
import { useRecords } from "@/lib/local/use-records";
import { appPathFromLink } from "@/lib/share";

/**
 * Ask: one box for the whole farm (spec §7, §8 v0.9; look K6).
 *
 * It slides up over whatever screen is open. With nothing typed it offers a
 * few questions to tap. A line typed in is a question the records can answer,
 * something that happened (shown as an entry to check before it is saved), or
 * a name to search for; `ask.ts` tells them apart.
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
  actorId,
  children,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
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
      {isOpen ? (
        <SearchPalette propertyId={propertyId} actorId={actorId} onClose={() => setOpen(false)} />
      ) : null}
    </PaletteContext.Provider>
  );
}

/**
 * What was said, as the entry it would make, before anything is saved. The
 * button opens the Log on its last step with this filled in; Save is there.
 */
function DraftCard({
  card,
  href,
  onOpen,
}: {
  readonly card: ReturnType<typeof draftLines>;
  readonly href: string;
  readonly onOpen: () => void;
}) {
  const { title, lines, leftOut } = card;
  return (
    <section
      aria-label="Entry to check"
      className="flex flex-col gap-2 rounded-density border border-rule bg-raised p-3"
    >
      <h3 className="gf-label">Entry to check</h3>
      <p className="text-density font-semibold text-ink">{title}</p>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-density text-ink">
        {lines.map((line) => (
          <li key={line} className="[overflow-wrap:anywhere]">
            {line}
          </li>
        ))}
      </ul>
      {leftOut === undefined ? null : <p className="text-sm text-muted">{leftOut}</p>}
      <Link
        href={href}
        onClick={onOpen}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-density bg-action text-base font-semibold text-action-ink hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
      >
        Check and save
      </Link>
      <p className="text-sm text-muted">
        Nothing is saved until you press Save on the next screen.
      </p>
    </section>
  );
}

function SearchPalette({
  propertyId,
  actorId,
  onClose,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [text, setText] = useState("");
  const [now] = useState(() => new Date());
  // "Where is Daisy?" looks for Daisy, not for the words of the question.
  const whereWords = whereAsked(text);
  const words = (whereWords ?? text).trim();
  const question = questionIn(text);
  // A phone's keyboard types a curly apostrophe where the question has a straight one.
  const typed = text.replace(/’/g, "'");
  const tapped = ASK_QUESTIONS.some((one) => one.label === typed);
  // The Log is already an entry under way: a second one said over it would
  // land in the first one's fields.
  const onLog = (pathname ?? "").startsWith("/admin/log");
  const input = useRef<HTMLInputElement>(null);
  const [recent] = useState<readonly RecentHit[]>(() => readRecent(deviceStorage()));
  const [departedOpen, setDepartedOpen] = useState(false);
  // Which result the arrow keys have reached; Enter opens it.
  const [active, setActive] = useState(0);
  const listId = useId();

  // The dialog focuses itself on open so a screen reader hears its title.
  // That runs in the dialog's own effect, which React runs before this one —
  // so focusing the box here is what wins, and a search that then needed a tap
  // before typing would be one tap too many.
  useEffect(() => input.current?.focus(), []);

  const label = useAnimalLabel(propertyId);
  const animalsRead = useRecords<Animal>("animals", { propertyId });
  const peopleRead = useRecords<Contact>("contacts", { propertyId });
  const dropsRead = useRecords<GroupDropOff>("groupDropOffs", { propertyId });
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
    dropsRead,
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
      title: label(animal),
      line: [ownerLine, [animal.species, animal.status].filter(Boolean).join(" · ")]
        .filter(Boolean)
        .join(" · "),
      face: faceOf(animal, label(animal)),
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

  // What the line says happened, if it says so, and who "where is" is about.
  const places = useMemo(() => zones.filter((zone) => zone.active), [zones]);
  const heard = useMemo(
    () =>
      // A pasted share is a link to open, whatever words came with it.
      question === undefined && !onLog && appPathFromLink(text) === undefined
        ? draftFrom(text, everyone, places, now)
        : undefined,
    [question, onLog, text, everyone, places, now],
  );
  const asked = whereWords === undefined ? [] : namedAnimals(whereWords, everyone);

  const results = rankSearch(words, {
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
        // Search still finds a finished group; it just says so.
        line: isFinished(group, dropsRead.records, new Date())
          ? "Past breeding group"
          : "Breeding group",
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

  // The rows the arrow keys move through, in the order they are shown.
  const pickable = sections.flatMap((section) => section.rows);
  const index = Math.min(active, pickable.length - 1);
  // The result Enter opens: the highlighted one. Somebody who has left the farm
  // is still the answer when she is the only one found.
  const first = pickable[index] ?? results.departed[0];
  // The arrow keys can reach a row below the fold of the box; bring it into view.
  useEffect(() => {
    document.getElementById(`${listId}-${index}`)?.scrollIntoView?.({ block: "nearest" });
  }, [listId, index]);

  // "Daisy Hereford" names a cow and says nothing was done. If the search
  // finds her, that is what was meant; only when it finds nothing is the line
  // offered as a note about her.
  const found = sections.length > 0 || results.departed.length > 0;
  const draft = heard !== undefined && heard.implied && (found || reading) ? undefined : heard;
  const card = draft === undefined ? undefined : draftLines(draft, label);
  const draftAt = draft === undefined ? undefined : draftHref(draft, pathname);
  const openDraft = () => {
    if (draft !== undefined) seedLogDrafts(draftSeeds(draft));
    onClose();
  };
  const answered = question !== undefined || draft !== undefined || asked.length > 0;
  const [hiveOpen, setHiveOpen] = useState(false);

  if (hiveOpen) {
    return (
      <AskHiveFrame
        text={text}
        onClose={() => setHiveOpen(false)}
        onSaved={() => router.refresh()}
      />
    );
  }

  return (
    <Modal title="Ask" onClose={onClose} placement="top">
      <form
        role="search"
        onSubmit={(event) => {
          // Enter takes the top answer, which is what a person typing a tag
          // number and pressing Return expects to happen. An entry to check
          // is the top answer when the line said what happened.
          event.preventDefault();
          if (draftAt !== undefined) {
            openDraft();
            router.push(draftAt);
          } else if (first !== undefined) {
            choose(first);
            router.push(first.href);
          }
        }}
      >
        <label htmlFor="palette-search" className="sr-only">
          Ask a question, search, or say what happened
        </label>
        <input
          id="palette-search"
          type="search"
          ref={input}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={pickable.length > 0}
          aria-controls={listId}
          aria-activedescendant={pickable.length > 0 ? `${listId}-${index}` : undefined}
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            if (pickable.length === 0) return;
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((index + step + pickable.length) % pickable.length);
          }}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          placeholder="Ask, search, or say what happened"
          className="h-12 w-full rounded-density border-2 border-action bg-panel px-4 text-density text-ink outline-none"
        />
      </form>

      <AskHiveButton text={words} onOpen={() => setHiveOpen(true)} />

      {words === "" || tapped ? (
        <section aria-label="Questions to tap" className="flex flex-col gap-1">
          <h3 className="gf-label">Tap a question</h3>
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0">
            {ASK_QUESTIONS.map((one) => (
              <li key={one.id}>
                <button
                  type="button"
                  aria-pressed={typed === one.label}
                  onClick={() => setText(typed === one.label ? "" : one.label)}
                  className={[
                    "inline-flex min-h-target items-center rounded-density border px-3.5 text-left text-sm",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                    typed === one.label
                      ? "border-action bg-action font-semibold text-action-ink"
                      : "border-rule bg-panel font-medium text-ink hover:border-action",
                  ].join(" ")}
                >
                  {one.label}
                </button>
              </li>
            ))}
          </ul>
          {words === "" && !onLog ? (
            <p className="text-sm text-muted">
              Or say what happened, like “Daisy weighed 1,240” or “moved Rose to the north pasture”,
              and check the entry before it is saved.
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Always here, so a screen reader hears the entry when it appears. */}
      <p role="status" className="sr-only">
        {card === undefined ? "" : `Entry to check: ${[card.title, ...card.lines].join(", ")}.`}
      </p>
      {card === undefined || draftAt === undefined ? null : (
        <DraftCard card={card} href={draftAt} onOpen={openDraft} />
      )}
      {question === undefined ? null : (
        <AskAnswer
          question={question}
          propertyId={propertyId}
          actorId={actorId}
          now={now}
          onPick={choose}
        />
      )}
      {asked.length === 0 ? null : (
        <WhereAnswer animals={asked} propertyId={propertyId} onPick={choose} />
      )}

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
        // An answer or an entry above is what the line found; "nothing is
        // called that" under it would contradict it.
        answered ? null : (
          <p role="status" className="text-sm text-muted">
            {reading ? "Looking on this device…" : `Nothing on this device is called “${words}”.`}
          </p>
        )
      ) : (
        <div className="flex flex-col gap-4">
          {/* One list the arrow keys walk through; the field points at the highlighted row. */}
          <div id={listId} role="listbox" aria-label="Results" className="flex flex-col gap-4">
            {sections.map((section) => (
              <div
                key={section.label}
                role="group"
                aria-label={section.label}
                className="flex flex-col gap-1"
              >
                <p aria-hidden="true" className="gf-label">
                  {section.label}
                </p>
                <ResultRows
                  rows={section.rows}
                  onPick={choose}
                  option={(row) => {
                    const at = pickable.indexOf(row);
                    return { id: `${listId}-${at}`, selected: at === index };
                  }}
                />
              </div>
            ))}
          </div>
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

      {words === "" || linked !== undefined || !results.catalog || answered ? null : (
        <Link
          href={`/admin/cattle/catalog?text=${encodeURIComponent(words)}`}
          onClick={onClose}
          className="inline-flex min-h-target items-center self-start text-sm font-medium text-action underline underline-offset-4"
        >
          Search the association catalog for “{words}”
        </Link>
      )}
    </Modal>
  );
}
