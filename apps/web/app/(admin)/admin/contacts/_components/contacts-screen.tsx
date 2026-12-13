"use client";

import { humanizeValidationMessage } from "@/lib/validation-message";
import { Phone } from "@phosphor-icons/react/dist/ssr";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  Button,
  Callout,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Pill,
  PlusIcon,
  Select,
  TextInput,
  useConfirmDelete,
  useToast,
  useHashSearch,
  useScrollFade,
} from "@galaxy-farm/ui";
import {
  CONTACT_TAGS,
  contactSchema,
  emergencyContacts,
  ownedName,
  primaryPhone,
  surnameOf,
  type Animal,
  type Contact,
  type ContactTag,
  type CrudError,
  type PurchaseCandidate,
  type Ulid,
} from "@galaxy-farm/core";
import type {
  AcquisitionRecord,
  BreedingRecord,
  GroupDropOff,
  HealthRecord,
  ProcessingRecord,
  SaleRecord,
  SemenInventory,
} from "@galaxy-farm/module-cattle";
import type { FeedPurchase } from "@galaxy-farm/module-feed";

import { useSyncEngine } from "@/app/_components/sync-provider";
import { mergeOwner } from "@/app/(admin)/admin/requests/_components/customer-actions";
import { byLastName, lastNameKey } from "@/lib/customer-profile";

import { ContactDetail } from "@/app/(admin)/admin/contacts/_components/contact-detail";
import {
  BLANK_CONTACT,
  ContactForm,
  TAG_LABELS,
  contactFields,
  draftFrom,
  type ContactDraft,
} from "@/app/(admin)/admin/contacts/_components/contact-form";
import { referenceCount } from "@/lib/contact-links";
import { findDuplicateContacts } from "@/lib/contact-duplicates";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { jumpTo } from "@/lib/jump";
import { formatPhone, phoneHref } from "@/lib/phone-format";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Contacts (spec §5.1, §7 `/admin/contacts`).
 *
 * One CRM for everyone the farm touches, tagged rather than split into
 * separate vet, buyer and vendor lists — §5.1 is explicit about why: the
 * hauler is often also the neighbor who buys a steer, and three tables lose
 * that connection the moment somebody is entered twice.
 *
 * A list of rows rather than cards or a table. The question this screen
 * answers is almost always "what is the vet's number", which wants a name, one
 * line, and a phone button in one glance — not eleven columns of which nine are
 * empty, nor a card of labeled pairs per person. Everything else about them,
 * including edit and delete, is in the panel the row opens.
 */

/**
 * The tags people actually filter by, as chips. The rest are one Filters
 * press away — eleven chips in a row is a second list to scan before the first.
 */
/**
 * The letter a name is filed under for the jump bar. Anything that does not
 * start with a letter goes under "#", so nothing is left out of the bar.
 */
function letterOf(name: string): string {
  const first = name.trim().charAt(0).toUpperCase();
  return first >= "A" && first <= "Z" ? first : "#";
}

function letterAnchor(letter: string): string {
  return `people-${letter === "#" ? "other" : letter}`;
}

/** Shown above this many people; a short list needs no jump bar. */
const JUMP_FROM = 12;

const CHIP_TAGS: readonly ContactTag[] = ["vet", "emergency", "ai_tech", "hauler", "buyer"];

/** The filter value for "nobody has tagged them yet". */
const UNTAGGED = "untagged";

/** The filter value for ZNT's customers: anyone with cows in a group or straws in a tank. */
const ZNT = "znt";

/**
 * Who is a ZNT customer, read from what the farm holds for them rather than a
 * tag somebody has to remember to set: a group drop-off, straws stored in a
 * tank, or cows of theirs on the books.
 */
export function zntCustomerIds(input: {
  readonly dropOffs: readonly Pick<GroupDropOff, "ownerId">[];
  readonly semen: readonly Pick<SemenInventory, "ownerContactId">[];
  readonly animals: readonly Pick<Animal, "ownerId">[];
}): ReadonlySet<Ulid> {
  const ids = new Set<Ulid>();
  for (const drop of input.dropOffs) ids.add(drop.ownerId);
  for (const line of input.semen)
    if (line.ownerContactId !== undefined) ids.add(line.ownerContactId);
  for (const animal of input.animals) if (animal.ownerId !== undefined) ids.add(animal.ownerId);
  return ids;
}

/** Everything that points at a contact, for the delete dialog. */
function useReferences(propertyId: Ulid) {
  const query = { propertyId };
  return {
    acquisitions: useRecords<AcquisitionRecord>("acquisitionRecords", query).records,
    sales: useRecords<SaleRecord>("saleRecords", query).records,
    treatments: useRecords<HealthRecord>("healthRecords", query).records,
    breedings: useRecords<BreedingRecord>("breedingRecords", query).records,
    processing: useRecords<ProcessingRecord>("processingRecords", query).records,
    feedPurchases: useRecords<FeedPurchase>("feedPurchases", query).records,
    candidates: useRecords<PurchaseCandidate>("purchaseCandidates", query).records,
  };
}

export function ContactsScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { records: contacts, loading } = useRecords<Contact>("contacts", { propertyId });
  const references = useReferences(propertyId);
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", { propertyId });
  const { records: semen } = useRecords<SemenInventory>("semenInventory", { propertyId });
  const { records: animals } = useRecords<Animal>("animals", { propertyId });
  const customers = zntCustomerIds({ dropOffs, semen, animals });
  // The cattle each person owns, read off the animals this screen already has.
  // No fetch: a contact's row names their cows (ownedName, owner last name first).
  const ownedBy = useMemo(() => {
    const byOwner = new Map<Ulid, Animal[]>();
    for (const animal of animals) {
      if (animal.ownerId === undefined) continue;
      const list = byOwner.get(animal.ownerId) ?? [];
      list.push(animal);
      byOwner.set(animal.ownerId, list);
    }
    return byOwner;
  }, [animals]);
  const { syncNow } = useSyncEngine();
  const [merging, setMerging] = useState<Contact | undefined>();
  const [mergeInto, setMergeInto] = useState("");
  const [mergeError, setMergeError] = useState<string | undefined>();
  const [mergePending, startMerge] = useTransition();

  const mutations = useMutations<Contact>(
    "contacts",
    "contacts",
    contactSchema,
    propertyId,
    actorId,
  );
  const confirmDelete = useConfirmDelete();
  const { show } = useToast();

  const [search, setSearch] = useHashSearch("q");
  const [tagFilter, setTagFilter] = useState<string>("");
  const [draft, setDraft] = useState<ContactDraft | undefined>();
  const [editing, setEditing] = useState<Contact | undefined>();
  const [opened, setOpened] = useState<Contact | undefined>();

  // `?open=<id>` opens that person's card: the Cattle list sends a customer's
  // cow here, because their herd is edited on their page (Eli, 2026-12-02).
  // Read once the people have loaded, then dropped from the address.
  useEffect(() => {
    if (loading) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("open");
    if (id === null) return;
    const found = contacts.find((contact) => contact.id === id);
    if (found !== undefined) setOpened(found);
    params.delete("open");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest === "" ? "" : `?${rest}`}`,
    );
  }, [loading, contacts]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  /** People already on the list who look like the one being added. Set until they are accepted. */
  const [duplicates, setDuplicates] = useState<readonly Contact[] | undefined>();

  const needle = search.trim().toLowerCase();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const shown = contacts
    .filter((contact) =>
      tagFilter === ""
        ? true
        : tagFilter === UNTAGGED
          ? contact.tags.length === 0
          : tagFilter === ZNT
            ? customers.has(contact.id)
            : contact.tags.includes(tagFilter as ContactTag),
    )
    .filter(
      (contact) =>
        needle === "" ||
        contact.name.toLowerCase().includes(needle) ||
        (contact.company ?? "").toLowerCase().includes(needle) ||
        contact.phones.some((phone) => phone.number.toLowerCase().includes(needle)) ||
        contact.emails.some((email) => email.address.toLowerCase().includes(needle)),
    )
    .sort((left, right) => left.name.localeCompare(right.name));
  // Letter jumps once the list is long enough to need them. The first person
  // under each letter carries the anchor the bar links to.
  const letters: string[] = [];
  const firstOfLetter = new Map<Ulid, string>();
  for (const contact of shown) {
    const letter = letterOf(contact.name);
    if (letters.includes(letter)) continue;
    letters.push(letter);
    firstOfLetter.set(contact.id, letterAnchor(letter));
  }

  const emergency = emergencyContacts(contacts);
  const vets = contacts.filter((contact) => contact.tags.includes("vet"));
  const untagged = contacts.filter((contact) => contact.tags.length === 0);

  /**
   * The record the modal is showing, re-read from the live list.
   *
   * `opened` is a snapshot taken when the card was tapped. Editing writes a new
   * record, and a modal still holding the old one would show the previous phone
   * number under a toast saying it was saved.
   */
  const current = opened === undefined ? undefined : contacts.find((held) => held.id === opened.id);

  function reportErrors(error: CrudError) {
    // §4.5 clause 2: on the field, not in a banner.
    setErrors(
      error.kind === "validation"
        ? Object.fromEntries(
            error.issues.map((issue) => [
              String(issue.path[0]),
              humanizeValidationMessage(issue.message),
            ]),
          )
        : { name: "Could not save. Check the fields and try again." },
    );
  }

  // "Add a customer" on the Customers screen lands here with the form open.
  // The flag is read once and dropped from the address, so a reload does not
  // reopen the form.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("add") !== "1") return;
    params.delete("add");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${rest === "" ? "" : `?${rest}`}`,
    );
    startAdd();
    setDraft({ ...BLANK_CONTACT, tags: ["customer"] });
  }, []);

  function startAdd() {
    setEditing(undefined);
    setDraft(BLANK_CONTACT);
    setErrors({});
    setDuplicates(undefined);
  }

  function startEdit(contact: Contact) {
    setEditing(contact);
    setDraft(draftFrom(contact));
    setErrors({});
    setDuplicates(undefined);
  }

  function closeForm() {
    setDraft(undefined);
    setEditing(undefined);
    setErrors({});
    setDuplicates(undefined);
  }

  /**
   * Save the form. A new person whose name or phone is already on the list is
   * not saved until the second press: the first press shows who they look like
   * and the button then reads "Add anyway".
   */
  async function save(acceptDuplicates = false) {
    if (draft === undefined) return;
    setErrors({});

    const fields = contactFields(draft);
    if (editing === undefined && !acceptDuplicates) {
      const matches = findDuplicateContacts(
        { name: fields.name, phones: fields.phones.map((phone) => phone.number) },
        contacts.filter((contact) => contact.deletedAt === undefined),
        (contact) => ({ name: contact.name, phones: contact.phones.map((phone) => phone.number) }),
      );
      if (matches.length > 0) {
        setDuplicates(matches);
        return;
      }
    }

    setBusy(true);
    try {
      const result =
        editing === undefined
          ? await mutations.create(fields as never)
          : await mutations.update(editing.id, fields as Partial<Contact>);

      if (!result.ok) {
        reportErrors(result.error);
        return;
      }

      show({
        message: editing === undefined ? `${fields.name} added` : `${fields.name} saved`,
        tone: "success",
      });
      closeForm();
      // A new customer lands on their own page, ready for their cows and requests.
      if (editing === undefined && result.value.tags.includes("customer")) {
        router.push(`/admin/customers/${result.value.id}`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(contact: Contact) {
    const references_ = referenceCount(contact.id, references);

    const confirmed = await confirmDelete({
      // A contact is an aggregate root and the thing sales, treatments and
      // purchases point at by id (§4.5 clause 3).
      tier: "typed",
      recordName: contact.name,
      entity: "contact",
      // Nothing cascades: a sale whose buyer was deleted is still a sale, and
      // it keeps its price. What it loses is the name on the other side.
      dependents:
        references_ === 0
          ? []
          : [
              {
                entity: "Record",
                label: `${references_} record${references_ === 1 ? "" : "s"} naming them`,
                effect: "detached" as const,
              },
            ],
      consequence: contact.tags.includes("emergency")
        ? "They are an emergency contact, so they come off the housesitter guide too. Restorable from Trash."
        : "Restorable from Trash for 30 days.",
    });
    if (!confirmed) return;

    const result = await mutations.remove(contact.id);
    if (!result.ok) {
      show({ message: "Could not delete that contact", tone: "danger" });
      return;
    }

    if (opened?.id === contact.id) setOpened(undefined);
    show({
      message: `${contact.name} deleted`,
      action: { label: "Undo", onAct: () => void mutations.restoreRecord(contact.id) },
    });
  }

  /** What the list is narrowed to, in words — said above the list whenever it is. */
  const filterLabel =
    tagFilter === ""
      ? undefined
      : tagFilter === UNTAGGED
        ? "Untagged"
        : tagFilter === ZNT
          ? "ZNT customers"
          : TAG_LABELS[tagFilter as ContactTag];
  const narrowed = filterLabel !== undefined || needle !== "";

  function clearFilters() {
    setTagFilter("");
    setSearch("");
  }

  /** Up to two of a person's cattle by name, then how many more. */
  function ownedNames(contact: Contact, owned: readonly Animal[]): string {
    if (owned.length === 0) return "";
    const last = surnameOf(contact);
    const names = owned.slice(0, 2).map((animal) => ownedName(animal, { last }));
    const more = owned.length - names.length;
    return [`Cattle: ${names.join(", ")}`, more > 0 ? `+${more} more` : undefined]
      .filter(Boolean)
      .join(" · ");
  }

  /** The one muted line under a name: who they are with, what they are, how to reach them. */
  function lineFor(contact: Contact): string {
    const phone = primaryPhone(contact);
    return [
      contact.company,
      customers.has(contact.id) ? "ZNT customer" : undefined,
      // Emergency is the row's chip, and "ZNT customer" already says
      // customer, so neither is said twice.
      contact.tags
        .filter((tag) => tag !== "emergency")
        .filter((tag) => !(tag === "customer" && customers.has(contact.id)))
        .map((tag) => TAG_LABELS[tag])
        .join(", "),
      // Grouped when it can be rung; otherwise what the first box says.
      phone === undefined ? contact.phones[0]?.number : formatPhone(phone),
    ]
      .filter((part) => part !== undefined && part !== "")
      .join(" · ");
  }

  const chips = [
    { key: "", label: "All" },
    ...(customers.size === 0 ? [] : [{ key: ZNT, label: "ZNT customers" }]),
    ...CHIP_TAGS.map((tag) => ({ key: tag as string, label: TAG_LABELS[tag] })),
    // Only offered while somebody is untagged: a chip that always finds no one
    // is a control that teaches people to ignore the row.
    ...(untagged.length === 0 ? [] : [{ key: UNTAGGED, label: `Untagged ${untagged.length}` }]),
  ];
  const fade = useScrollFade<HTMLDivElement>();
  const jumpFade = useScrollFade<HTMLElement>();

  return (
    <div>
      <PageBody>
        <PageHeader
          title="People"
          subtitle={`${contacts.length} ${contacts.length === 1 ? "person" : "people"} · ${customers.size} ZNT ${customers.size === 1 ? "customer" : "customers"} · ${vets.length} ${vets.length === 1 ? "vet" : "vets"} · ${emergency.length} emergency`}
          actions={
            // Hidden on a phone by a wrapper, not a class on the button: the
            // button's own `inline-flex` wins over a `hidden` passed in.
            <span className="block">
              <Button variant="primary" onClick={startAdd}>
                <PlusIcon />
                Add contact
              </Button>
            </span>
          }
        />

        {/*
          The two gaps worth saying, one line each, and only when they are
          true. The housesitter guide takes its emergency numbers from this
          list, so an empty Emergency tag is an empty section in the one place
          nobody can afford to be looking for a number.
        */}
        {contacts.length === 0 ? null : (
          <>
            {emergency.length > 0 ? null : (
              <p className="text-sm text-danger">
                No emergency contact — the housesitter guide has no numbers to call.
              </p>
            )}
            {vets.length > 0 ? null : <p className="text-sm text-danger">No vet on the list.</p>}
          </>
        )}

        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              label="Search"
              hideLabel
              type="search"
              placeholder="Name, company, number"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Button aria-haspopup="dialog" onClick={() => setFiltersOpen(true)}>
            Filters
          </Button>
        </div>

        {/* One row that scrolls sideways on a phone, because a row that wraps
            pushes the list down. Pressing the chip already on clears it. */}
        <div
          ref={fade.ref}
          style={fade.style}
          role="group"
          aria-label="Filter by tag"
          className="-mx-1 flex items-center gap-1 overflow-x-auto px-1"
        >
          {chips.map((chip) => {
            const on = tagFilter === chip.key;
            return (
              <button
                key={chip.key === "" ? "all" : chip.key}
                type="button"
                aria-pressed={on}
                onClick={() => setTagFilter(on ? "" : chip.key)}
                className={[
                  "inline-flex min-h-target shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-sm",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                  on
                    ? "bg-action/15 font-semibold text-action"
                    : "font-medium text-muted hover:bg-raised hover:text-ink",
                ].join(" ")}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* A narrowed list that does not say so is a vet who seems not to exist. */}
        {!narrowed ? null : (
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted" aria-live="polite">
            <span>
              Showing {shown.length} of {contacts.length}
            </span>
            {filterLabel === undefined ? null : (
              <>
                <span aria-hidden="true">·</span>
                <span>{filterLabel}</span>
              </>
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
            >
              Clear
            </button>
          </p>
        )}

        {loading || shown.length <= JUMP_FROM ? null : (
          <nav
            ref={jumpFade.ref}
            style={jumpFade.style}
            aria-label="Jump to a letter"
            className="-mx-1 flex items-center gap-1 overflow-x-auto px-1"
          >
            {letters.map((letter) => (
              <a
                key={letter}
                href={`#${letterAnchor(letter)}`}
                onClick={jumpTo}
                className="inline-flex min-h-target min-w-target shrink-0 items-center justify-center rounded-full px-2 text-sm font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
              >
                {letter}
              </a>
            ))}
          </nav>
        )}

        {loading ? (
          <RecordsWait label="Loading contacts…" />
        ) : shown.length === 0 ? (
          <EmptyState
            title={contacts.length === 0 ? "Nobody yet" : "Nobody matches"}
            detail={
              contacts.length === 0
                ? "The vet, the AI tech, the feed store, the hauler. Everything else in the app points at this list."
                : undefined
            }
            action={
              contacts.length === 0 ? (
                <Button variant="primary" onClick={startAdd}>
                  Add the first one
                </Button>
              ) : (
                <Button onClick={clearFilters}>Clear filters</Button>
              )
            }
          />
        ) : (
          <ul
            aria-label="Contacts"
            className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
          >
            {shown.map((contact) => {
              const phone = primaryPhone(contact);
              const line = lineFor(contact);
              const owned = ownedBy.get(contact.id) ?? [];
              const ownedLine = ownedNames(contact, owned);
              const anchor = firstOfLetter.get(contact.id);
              return (
                <li
                  key={contact.id}
                  id={anchor}
                  className="flex scroll-mt-24 items-center bg-panel"
                >
                  {/* The whole row opens them: the name alone is too small a
                      target for a thumb in a glove. */}
                  <button
                    type="button"
                    onClick={() => setOpened(contact)}
                    className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 text-left text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-semibold">{contact.name}</span>
                      {line === "" ? null : (
                        <span className="truncate text-sm text-muted">{line}</span>
                      )}
                      {ownedLine === "" ? null : (
                        <span data-owner className="truncate text-sm text-muted">
                          {ownedLine}
                        </span>
                      )}
                    </span>
                    {contact.tags.includes("emergency") ? (
                      <Pill tone="danger">Emergency</Pill>
                    ) : contact.tags.length === 0 && !customers.has(contact.id) ? (
                      <Pill tone="action">Untagged</Pill>
                    ) : null}
                  </button>
                  {/* Beside the row rather than inside it — a link nested in a
                      button is two targets the browser has to guess between.
                      Calling is the job this screen exists for. */}
                  {phone === undefined ? (
                    <span aria-hidden="true" className="mr-1 min-w-target" />
                  ) : (
                    <a
                      href={phoneHref("tel", phone)}
                      aria-label={`Call ${contact.name}`}
                      className="mr-1 inline-flex min-h-target min-w-target shrink-0 items-center justify-center rounded-full text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                    >
                      <Phone aria-hidden size={18} weight="regular" />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </PageBody>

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
              {tagFilter === "" ? null : (
                <Button variant="ghost" onClick={() => setTagFilter("")}>
                  Clear filters
                </Button>
              )}
            </>
          }
        >
          <Select
            label="Tag"
            value={tagFilter}
            options={[
              { value: "", label: "Every tag" },
              { value: ZNT, label: "ZNT customers" },
              ...CONTACT_TAGS.map((tag) => ({ value: tag, label: TAG_LABELS[tag] })),
              { value: UNTAGGED, label: "Untagged" },
            ]}
            onChange={(event) => setTagFilter(event.target.value)}
          />
        </Modal>
      ) : null}

      {draft === undefined ? null : (
        <Modal
          placement="side"
          title={editing === undefined ? "Add contact" : `Edit ${editing.name}`}
          onClose={closeForm}
          footer={
            <>
              <Button
                variant="primary"
                busy={busy}
                onClick={() => void save(duplicates !== undefined)}
              >
                {editing === undefined
                  ? duplicates === undefined
                    ? "Add them"
                    : "Add anyway"
                  : "Save changes"}
              </Button>
              <Button onClick={closeForm}>Cancel</Button>
              {editing === undefined ? null : (
                // The form closes first, so the typed confirmation is the only
                // dialog on screen rather than a second one stacked on this.
                <Button
                  variant="danger"
                  className="ml-auto"
                  onClick={() => {
                    const contact = editing;
                    closeForm();
                    void remove(contact);
                  }}
                >
                  Delete
                </Button>
              )}
            </>
          }
        >
          {duplicates === undefined ? null : (
            <Callout
              tone="danger"
              title={`${duplicates.length === 1 ? "Someone" : `${duplicates.length} people`} on the list look${duplicates.length === 1 ? "s" : ""} like this`}
            >
              {duplicates.map((contact) => contact.name).join(", ")} share this name or phone
              number. Check it is not the same person before you add them.
            </Callout>
          )}
          <ContactForm
            draft={draft}
            errors={errors}
            onChange={(next) => {
              setDuplicates(undefined);
              setDraft(next);
            }}
          />
        </Modal>
      )}

      {current === undefined ? null : (
        <Modal
          key={current.id}
          placement="side"
          title={current.name}
          description={current.company}
          onClose={() => setOpened(undefined)}
          footer={
            <>
              <Button
                variant="primary"
                onClick={() => {
                  setOpened(undefined);
                  startEdit(current);
                }}
              >
                Edit
              </Button>
              <Button onClick={() => setOpened(undefined)}>Close</Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setOpened(undefined);
                  setMergeInto("");
                  setMergeError(undefined);
                  setMerging(current);
                }}
              >
                Merge
              </Button>
              <Button
                variant="danger"
                className="ml-auto"
                onClick={() => {
                  // Closed first, so the confirmation is not stacked on it.
                  setOpened(undefined);
                  void remove(current);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          <ContactDetail contact={current} propertyId={propertyId} actorId={actorId} />
        </Modal>
      )}
      {merging === undefined ? null : (
        <Modal
          placement="side"
          title={`Merge ${merging.name}`}
          description="For when one person is on the list twice."
          onClose={() => setMerging(undefined)}
          footer={
            <>
              {mergeInto === "" ? (
                <span className="mr-auto text-sm text-muted">Choose who to keep first.</span>
              ) : null}
              <Button
                variant="primary"
                busy={mergePending}
                disabled={mergeInto === ""}
                why={"Choose which one to keep first"}
                onClick={() => {
                  const from = merging;
                  const into = contacts.find((held) => held.id === mergeInto);
                  if (into === undefined) {
                    setMergeError("Choose who to keep.");
                    return;
                  }
                  startMerge(async () => {
                    const result = await mergeOwner(from.id, into.id);
                    if (!result.ok) {
                      setMergeError(result.error);
                      return;
                    }
                    setMerging(undefined);
                    void syncNow();
                    show({ message: `${from.name} merged into ${into.name}`, tone: "success" });
                  });
                }}
              >
                {mergeInto === ""
                  ? "Merge"
                  : `Merge into ${contacts.find((held) => held.id === mergeInto)?.name ?? ""}`}
              </Button>
              <Button onClick={() => setMerging(undefined)}>Cancel</Button>
            </>
          }
        >
          <div className="flex flex-col gap-density">
            {/* Who goes and who stays, side by side, before the choice is made
                from the list below. The one kept is the bordered row. */}
            <ul className="flex flex-col gap-2" aria-label="Who is merged">
              <li className="rounded-density border border-rule bg-panel p-density">
                <span className="block text-sm text-muted">Goes to Trash</span>
                <span className="font-semibold text-ink">{merging.name}</span>
              </li>
              <li className="rounded-density border-2 border-action bg-panel p-density">
                <span className="block text-sm text-muted">Kept</span>
                <span className="font-semibold text-ink">
                  {contacts.find((held) => held.id === mergeInto)?.name ?? "Nobody yet"}
                </span>
              </li>
            </ul>
            <Select
              label="Keep this one"
              value={mergeInto}
              options={[
                { value: "", label: "Choose a person" },
                ...contacts
                  .filter((held) => held.id !== merging.id)
                  .map((held) => ({ held, key: lastNameKey(held), name: held.name }))
                  .sort(byLastName)
                  .map(({ held }) => ({
                    value: held.id,
                    label:
                      held.company === undefined ? held.name : `${held.name} (${held.company})`,
                  })),
              ]}
              onChange={(event) => {
                setMergeInto(event.target.value);
                setMergeError(undefined);
              }}
            />
            <p className="max-w-[65ch] text-density text-muted">
              Their cows, groups, straws, purchases, records and login move to the person you keep,
              along with any phone, email or tag that person did not have. {merging.name} then goes
              to Trash.
            </p>
            {mergeError === undefined ? null : (
              <p role="alert" className="text-density text-danger">
                {mergeError}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
