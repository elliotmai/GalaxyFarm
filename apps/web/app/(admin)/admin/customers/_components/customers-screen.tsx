"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { ChatCircleText, Phone } from "@phosphor-icons/react/dist/ssr";

import {
  Button,
  Callout,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  TextInput,
  useHashSearch,
  useHashTab,
  useScrollFade,
  useToast,
} from "@galaxy-farm/ui";
import {
  contactSchema,
  primaryPhone,
  type Animal,
  type Contact,
  type CrudError,
  type Ulid,
} from "@galaxy-farm/core";
import type {
  BreedingGroup,
  CalvingRecord,
  GroupDropOff,
  GroupInvoice,
  HistoryReviewItem,
  QbCustomerLink,
  SemenInventory,
} from "@galaxy-farm/module-cattle";
import { dollars } from "@galaxy-farm/module-cattle";

import { TAG_SWATCH } from "@/app/_components/ear-tag";
import { zntCustomerIds } from "@/app/(admin)/admin/contacts/_components/contacts-screen";
import {
  BLANK_CONTACT,
  ContactForm,
  contactFields,
  type ContactDraft,
} from "@/app/(admin)/admin/contacts/_components/contact-form";
import { findDuplicateContacts } from "@/lib/contact-duplicates";
import {
  byLastName,
  customerProfile,
  lastNameKey,
  type CustomerProfile,
} from "@/lib/customer-profile";
import { customerMatchesSearch } from "@/lib/customer-search";
import { humanizeValidationMessage } from "@/lib/validation-message";
import { phoneDigits, phoneHref } from "@/lib/phone-format";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { jumpTo } from "@/lib/jump";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * Customers (Eli, 2026-12-05): one list of everyone who brings us cattle,
 * with the answer to "who has cows here now" on the row, and a page for each.
 * The vet and the hauler stay in People.
 */

type Filter = "all" | "here" | "bill" | "review" | "none" | "blocked";

const FILTERS: readonly { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "here", label: "Here" },
  { key: "bill", label: "To enter" },
  { key: "review", label: "To check" },
  { key: "none", label: "No cattle yet" },
  { key: "blocked", label: "Do not book" },
];

/** "1 customer", "2 customers". */
function customersWord(count: number): string {
  return `${count} ${count === 1 ? "customer" : "customers"}`;
}

/**
 * "5 here · 25 went home", naming only the counts above zero. Every cow counts,
 * not just the ones here, so a customer with cattle at home still has a line.
 */
function herdLine(profile: CustomerProfile): string {
  const count = (kind: "home" | "gone") =>
    profile.herd.filter((member) => member.where.kind === kind).length;
  const home = count("home");
  const gone = count("gone");
  const parts = [
    profile.headHere > 0 ? `${profile.headHere} here` : undefined,
    home > 0 ? `${home} at home` : undefined,
    gone > 0 ? `${gone} went home` : undefined,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? "No cattle on file" : parts.join(" · ");
}

/** The jump key for a sort key: its first letter, or "other" for a name that starts with a digit or symbol. */
const OTHER_LETTER = "other";
function letterKey(sortKey: string): string {
  const first = sortKey.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : OTHER_LETTER;
}

interface Row {
  readonly contact: Contact;
  readonly profile: CustomerProfile;
  readonly animals: readonly Animal[];
  /** The letter the list is sorted under (last name), for the letter jumps. */
  readonly letter: string;
}

/** A new customer starts with the Customer role ticked and one email row, so all three quick fields show. */
function blankCustomer(): ContactDraft {
  return { ...BLANK_CONTACT, tags: ["customer"], emails: [{ label: "Email", value: "" }] };
}

export function CustomersScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: contacts, loading } = useRecords<Contact>("contacts", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", query);
  const { records: groups } = useRecords<BreedingGroup>("breedingGroups", query);
  const { records: invoices } = useRecords<GroupInvoice>("invoiceDrafts", query);
  const { records: semen } = useRecords<SemenInventory>("semenInventory", query);
  const { records: qbLinks } = useRecords<QbCustomerLink>("qbCustomerLinks", query);
  // Items QuickBooks import could not settle, across every customer: the
  // "To check" queue. Each customer's own page settles them one by one.
  const { records: reviews } = useRecords<HistoryReviewItem>("historyReviewItems", query);
  // Calves on the farm, by the customer who owns them, for the count on each row.
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  // Search text and the chip live in the hash (`q`, `filter`).
  const [search, setSearch] = useHashSearch("q");
  // The clock is read after mount, so server and first client render agree.
  const [now, setNow] = useState<Date>(() => new Date(0));
  useEffect(() => setNow(new Date()), []);

  const rows = useMemo<readonly Row[]>(() => {
    const ids = new Set(zntCustomerIds({ dropOffs, semen, animals }));
    // Everyone read from QuickBooks is a customer, even when their invoices
    // never name a tag and so left no cows.
    for (const link of qbLinks) ids.add(link.contactId);
    const qbName = new Map(qbLinks.map((link) => [link.contactId, link.qbDisplayName]));
    const sortKey = (contact: Contact) => lastNameKey(contact, qbName.get(contact.id));
    return contacts
      .filter((contact) => contact.deletedAt === undefined)
      .filter((contact) => contact.tags.includes("customer") || ids.has(contact.id))
      .map((contact) => ({
        letter: letterKey(sortKey(contact)),
        contact,
        animals: animals.filter(
          (animal) => animal.ownerId === contact.id && animal.deletedAt === undefined,
        ),
        profile: customerProfile(
          contact,
          {
            animals,
            dropOffs,
            calvings,
            groups,
            invoices,
            semen,
            breedings: [],
            health: [],
            reviews,
          },
          now,
        ),
      }))
      .sort((a, b) =>
        byLastName(
          { key: sortKey(a.contact), name: a.contact.name },
          { key: sortKey(b.contact), name: b.contact.name },
        ),
      );
  }, [contacts, animals, dropOffs, calvings, groups, invoices, semen, qbLinks, reviews, now]);

  // The list opens on "Here" when anyone has cattle on the farm, since that is
  // the question the screen is usually asked. A chip tapped while the records
  // are still loading keeps its choice, so "All" is not replaced by "Here" later.
  const hereCount = rows.filter((row) => row.profile.headHere > 0).length;
  const [tappedWhileLoading, setTappedWhileLoading] = useState(false);
  const [filter, setHashFilter] = useHashTab<Filter>(
    "filter",
    FILTERS.map(({ key }) => key),
    hereCount > 0 && !tappedWhileLoading ? "here" : "all",
  );
  const setFilter = (key: Filter) => {
    if (loading) setTappedWhileLoading(true);
    setHashFilter(key);
  };

  // Quick add: the sheet opens over this list and the list does not change under it.
  const [adding, setAdding] = useState<ContactDraft | undefined>();
  const [addErrors, setAddErrors] = useState<Record<string, string>>({});
  const [duplicates, setDuplicates] = useState<readonly Contact[] | undefined>();
  const [saving, setSaving] = useState(false);
  const mutations = useMutations<Contact>(
    "contacts",
    "contacts",
    contactSchema,
    propertyId,
    actorId,
  );
  const { show } = useToast();
  const router = useRouter();

  function closeAdd() {
    setAdding(undefined);
    setAddErrors({});
    setDuplicates(undefined);
  }

  /**
   * Save the new customer. A name or phone already on the list is not saved on
   * the first press: it is shown, and the button then reads "Add anyway".
   */
  async function saveNew(acceptDuplicates = false) {
    if (adding === undefined) return;
    setAddErrors({});
    const fields = contactFields(adding);
    if (!acceptDuplicates) {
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

    setSaving(true);
    try {
      const result = await mutations.create(fields as never);
      if (!result.ok) {
        setAddErrors(addErrorsFrom(result.error));
        return;
      }
      closeAdd();
      show({ message: `${fields.name} added`, tone: "success" });
      // The new customer's page is where their cows and requests go next.
      router.push(`/admin/customers/${result.value.id}`);
    } finally {
      setSaving(false);
    }
  }

  const matches = (row: Row) =>
    customerMatchesSearch(
      {
        name: row.contact.name,
        company: row.contact.company,
        phones: row.contact.phones.map((phone) => phone.number),
        tagTexts: row.animals.map(
          (a) => `${a.tagColor ?? ""} ${a.tagNumber ?? ""} ${a.secondTag ?? ""}`,
        ),
      },
      search,
    );
  const passes = (row: Row, key: Filter) =>
    key === "all" ||
    (key === "here" && row.profile.headHere > 0) ||
    (key === "bill" && row.profile.toEnterCount > 0) ||
    (key === "review" && row.profile.reviews.length > 0) ||
    (key === "none" && row.animals.length === 0) ||
    (key === "blocked" && row.contact.doNotBook === true);

  const shown = rows.filter((row) => matches(row) && passes(row, filter));
  const anyTagColors = shown.some((row) => row.animals.some((a) => a.tagColor !== undefined));
  // Letter jumps: only the letters the list has, and the first row under each.
  const letters = [...new Set(shown.map((row) => row.letter))];
  const firstRow = new Map<Ulid, string>();
  for (const letter of letters) {
    const first = shown.find((row) => row.letter === letter);
    if (first !== undefined) firstRow.set(first.contact.id, letter);
  }

  const fade = useScrollFade<HTMLDivElement>();
  return (
    <PageBody>
      <PageHeader
        title="Customers"
        subtitle={`${customersWord(rows.length)} · ${hereCount} with cattle here`}
        actions={
          <Button variant="secondary" onClick={() => setAdding(blankCustomer())}>
            Add a customer
          </Button>
        }
      />
      <TextInput
        label="Search customers"
        type="search"
        placeholder="Name, phone or tag"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div
        role="group"
        aria-label="Filter customers"
        ref={fade.ref}
        style={fade.style}
        className="-mx-1 flex items-center gap-1 overflow-x-auto px-1"
      >
        {FILTERS.map(({ key, label }) => {
          const on = filter === key;
          const count = rows.filter((row) => matches(row) && passes(row, key)).length;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(key)}
              className={[
                "inline-flex min-h-target shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm",
                "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                on
                  ? "bg-action/15 font-semibold text-action"
                  : "font-medium text-muted hover:bg-raised hover:text-ink",
              ].join(" ")}
            >
              {label}
              <span className="tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Phones find a letter by search, so the A to Z row is for wider screens. */}
      {letters.length > 1 ? (
        <nav aria-label="Jump to a letter" className="hidden flex-wrap gap-1 md:flex">
          {letters.map((letter) => (
            <a
              key={letter}
              href={`#customers-${letter}`}
              onClick={jumpTo}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-density px-2 font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
            >
              {letter === OTHER_LETTER ? "#" : letter}
            </a>
          ))}
        </nav>
      ) : null}

      {loading ? (
        <RecordsWait label="Loading customers…" />
      ) : shown.length === 0 ? (
        <EmptyState
          title={rows.length === 0 ? "No customers yet" : "Nobody matches"}
          detail={
            rows.length === 0
              ? "Add a person in People and tag them Customer, or put their cows in a breeding group."
              : "Try a shorter search, or pick All."
          }
        />
      ) : (
        <ul
          aria-label="Customers"
          className="flex flex-col divide-y divide-rule overflow-hidden rounded-density border border-rule bg-panel"
        >
          {shown.map(({ contact, profile, animals: theirs }) => {
            const phone = primaryPhone(contact);
            const colors = [
              ...new Set(theirs.map((a) => a.tagColor).filter((c) => c !== undefined)),
            ].slice(0, 4);
            return (
              <li
                key={contact.id}
                id={firstRow.has(contact.id) ? `customers-${firstRow.get(contact.id)}` : undefined}
                className="flex scroll-mt-20 items-center bg-panel"
              >
                <Link
                  href={`/admin/customers/${contact.id}`}
                  className="flex min-h-[76px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                >
                  {/* Kept when she has no tag colors, so every name starts on one line down the list. */}
                  {!anyTagColors ? null : (
                    <span
                      aria-hidden="true"
                      className="flex w-[72px] shrink-0 overflow-hidden max-sm:w-[48px] max-sm:[&>i:nth-child(n+4)]:hidden"
                    >
                      {colors.map((color) => (
                        <i
                          key={color}
                          className="-ml-1 block h-[26px] w-[20px] rounded-t-[4px] rounded-b-[8px] border border-ink/25 first:ml-0"
                          style={{ backgroundColor: TAG_SWATCH[color].bg }}
                        />
                      ))}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-heading text-lg font-semibold text-ink">
                      {contact.name}
                      {contact.doNotBook === true ? (
                        <span className="ml-2 font-sans text-sm font-semibold text-danger">
                          Do not book
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={`text-sm sm:truncate ${profile.headHere > 0 ? "font-medium text-calm" : "text-muted"}`}
                    >
                      {herdLine(profile)}
                    </span>
                    {profile.reviews.length > 0 ? (
                      <span className="mt-0.5 w-fit rounded-md bg-action/10 px-2 py-0.5 text-sm font-semibold text-action">
                        {profile.reviews.length} cattle to check
                      </span>
                    ) : null}
                    {profile.toEnterCount > 0 ? (
                      <span className="mt-0.5 w-fit rounded-md bg-danger/10 px-2 py-0.5 text-sm font-semibold text-danger">
                        {dollars(profile.toEnterCents)} to enter in QuickBooks
                      </span>
                    ) : null}
                  </span>
                </Link>
                {/* A stored number with no digits in it would make a dead tel: link. */}
                {phone === undefined || phoneDigits(phone) === "" ? null : (
                  <span className="flex shrink-0 items-center pr-1">
                    <a
                      href={phoneHref("tel", phone)}
                      aria-label={`Call ${contact.name}`}
                      className="inline-flex min-h-target min-w-target items-center justify-center rounded-full text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                    >
                      <Phone aria-hidden size={18} />
                    </a>
                    <a
                      href={phoneHref("sms", phone)}
                      aria-label={`Text ${contact.name}`}
                      className="inline-flex min-h-target min-w-target items-center justify-center rounded-full text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                    >
                      <ChatCircleText aria-hidden size={18} />
                    </a>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {adding === undefined ? null : (
        <Modal
          title="Add a customer"
          onClose={closeAdd}
          footer={
            <>
              <Button
                variant="primary"
                busy={saving}
                onClick={() => void saveNew(duplicates !== undefined)}
              >
                {duplicates === undefined ? "Add customer" : "Add anyway"}
              </Button>
              <Button onClick={closeAdd}>Cancel</Button>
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
            compact
            draft={adding}
            errors={addErrors}
            onChange={(next) => {
              setDuplicates(undefined);
              setAdding(next);
            }}
          />
        </Modal>
      )}
    </PageBody>
  );
}

/** Field errors for the quick add, on the field they belong to (as the People form shows them). */
function addErrorsFrom(error: CrudError): Record<string, string> {
  return error.kind === "validation"
    ? Object.fromEntries(
        error.issues.map((issue) => [
          String(issue.path[0]),
          humanizeValidationMessage(issue.message),
        ]),
      )
    : { name: "Could not save. Check the fields and try again." };
}
