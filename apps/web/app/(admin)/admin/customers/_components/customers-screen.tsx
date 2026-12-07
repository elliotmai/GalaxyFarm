"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Phone } from "@phosphor-icons/react/dist/ssr";

import {
  EmptyState,
  PageBody,
  PageHeader,
  TextInput,
  buttonClass,
  useHashSearch,
  useHashTab,
} from "@galaxy-farm/ui";
import { primaryPhone, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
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
  byLastName,
  customerProfile,
  headHereWords,
  lastNameKey,
  type CustomerProfile,
} from "@/lib/customer-profile";
import { customerMatchesSearch } from "@/lib/customer-search";
import { phoneHref } from "@/lib/phone-format";
import { useRecords } from "@/lib/local/use-records";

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

/** "6 head here (2 calves), pickup Dec 14 · 2 at home · 20 went home". Every cow counts, not just the ones here. */
function herdLine(profile: CustomerProfile): string {
  const count = (kind: "home" | "gone") =>
    profile.herd.filter((member) => member.where.kind === kind).length;
  const home = count("home");
  const gone = count("gone");
  const parts = [
    profile.headHere > 0
      ? `${headHereWords(profile)}${profile.nextPickUp === undefined ? "" : `, pickup ${day(profile.nextPickUp)}`}`
      : undefined,
    home > 0 ? `${home} at home` : undefined,
    gone > 0 ? `${gone} went home` : undefined,
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? "No cattle on file" : parts.join(" · ");
}

function day(date: Date): string {
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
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

export function CustomersScreen({
  propertyId,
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
  const [filter, setFilter] = useHashTab<Filter>(
    "filter",
    FILTERS.map(({ key }) => key),
    "all",
  );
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
  // Letter jumps: only the letters the list has, and the first row under each.
  const letters = [...new Set(shown.map((row) => row.letter))];
  const firstRow = new Map<Ulid, string>();
  for (const letter of letters) {
    const first = shown.find((row) => row.letter === letter);
    if (first !== undefined) firstRow.set(first.contact.id, letter);
  }
  const hereCount = rows.filter((row) => row.profile.headHere > 0).length;
  // Every open item, including any with no owner, which no customer's row can
  // carry: the count says what is waiting, the rows say whose it is.
  const toCheck = reviews.filter(
    (item) => item.deletedAt === undefined && item.resolvedAt === undefined,
  ).length;

  return (
    <PageBody>
      <PageHeader
        title="Customers"
        subtitle={`${customersWord(rows.length)} · ${hereCount} on the farm now${toCheck === 0 ? "" : ` · ${toCheck} to check`}`}
        actions={
          <Link href="/admin/contacts?add=1" className={buttonClass("secondary")}>
            Add a customer
          </Link>
        }
      />
      <TextInput
        label="Search customers"
        hideLabel
        type="search"
        placeholder={'Name, "Last, First", phone, tag like "green 75"'}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div
        role="group"
        aria-label="Filter customers"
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

      {letters.length > 1 ? (
        <nav aria-label="Jump to a letter" className="flex flex-wrap gap-1">
          {letters.map((letter) => (
            <a
              key={letter}
              href={`#customers-${letter}`}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-density px-2 font-semibold text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
            >
              {letter === OTHER_LETTER ? "#" : letter}
            </a>
          ))}
        </nav>
      ) : null}

      {loading ? (
        <p className="text-muted">Loading customers…</p>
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
                      {profile.straws > 0 ? ` · ${profile.straws} straws in our tank` : ""}
                    </span>
                    {profile.reviews.length > 0 ? (
                      <span className="mt-0.5 w-fit rounded-md bg-action/10 px-2 py-0.5 text-sm font-semibold text-action">
                        {profile.reviews.length} to check
                      </span>
                    ) : null}
                    {profile.toEnterCount > 0 ? (
                      <span className="mt-0.5 w-fit rounded-md bg-danger/10 px-2 py-0.5 text-sm font-semibold text-danger">
                        {dollars(profile.toEnterCents)} to enter in QuickBooks
                      </span>
                    ) : null}
                  </span>
                  <span className="min-w-[56px] shrink-0 text-right font-heading text-xl font-semibold tabular-nums text-ink">
                    {theirs.length}
                    <span className="block font-sans text-xs font-normal text-muted">head</span>
                  </span>
                </Link>
                {phone === undefined ? (
                  <span aria-hidden="true" className="mr-1 min-w-target" />
                ) : (
                  <a
                    href={phoneHref("tel", phone)}
                    aria-label={`Call ${contact.name}`}
                    className="mr-1 inline-flex min-h-target min-w-target shrink-0 items-center justify-center rounded-full text-action hover:bg-raised focus-visible:outline-2 focus-visible:outline-action"
                  >
                    <Phone aria-hidden size={18} />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </PageBody>
  );
}
