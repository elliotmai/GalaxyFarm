"use client";

import {
  Card,
  DataTable,
  DetailList,
  EmptyState,
  Pill,
  Section,
  StatRow,
  Tile,
  type Column,
} from "@galaxy-farm/ui";
import {
  displayName,
  formatMoney,
  isDialable,
  ownedName,
  stateName,
  type Animal,
  type Contact,
  type PurchaseCandidate,
  type Ulid,
} from "@galaxy-farm/core";
import Link from "next/link";

import { OwnerHerd } from "./owner-herd";

import type {
  AcquisitionRecord,
  BreedingGroup,
  BreedingRecord,
  GroupDropOff,
  SemenInventory,
  HealthRecord,
  ProcessingRecord,
  SaleRecord,
} from "@galaxy-farm/module-cattle";
import { calvesAtSide, dropHead } from "@galaxy-farm/module-cattle";
import type { FeedPurchase, FeedType } from "@galaxy-farm/module-feed";

import {
  contactLedger,
  linkedHistory,
  type ContactLink,
  type ContactLinkKind,
} from "@/lib/contact-links";
import { TAG_LABELS } from "@/app/(admin)/admin/contacts/_components/contact-form";
import { useRecords } from "@/lib/local/use-records";
import { formatPhone, phoneHref } from "@/lib/phone-format";

/**
 * One contact, and everything the farm has done with them (spec §5.1).
 *
 * The history is read here rather than on the list screen, and that is the
 * point of the component existing at all: seven live queries over records
 * nobody is looking at would run on a screen whose usual job is to find a
 * phone number. Mounted only when a card is opened, they cost nothing until
 * somebody asks.
 */

const KIND_LABELS: Readonly<Record<ContactLinkKind, string>> = {
  acquisition: "Bought from them",
  sale: "Sold to them",
  treatment: "Treatment",
  breeding: "Bred",
  processing: "Processing",
  cut_sale: "Cuts sold",
  feed_purchase: "Feed",
  candidate: "Listing",
};

const KIND_TONES: Readonly<Record<ContactLinkKind, "neutral" | "action" | "calm" | "identity">> = {
  acquisition: "action",
  sale: "calm",
  treatment: "identity",
  breeding: "identity",
  processing: "neutral",
  cut_sale: "calm",
  feed_purchase: "action",
  candidate: "neutral",
};

function formatDate(value: Date): string {
  return value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
}

export function ContactDetail({
  contact,
  propertyId,
  actorId,
}: {
  readonly contact: Contact;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: contacts } = useRecords<Contact>("contacts", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: acquisitions } = useRecords<AcquisitionRecord>("acquisitionRecords", query);
  const { records: sales } = useRecords<SaleRecord>("saleRecords", query);
  const { records: treatments } = useRecords<HealthRecord>("healthRecords", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: processing } = useRecords<ProcessingRecord>("processingRecords", query);
  const { records: feedPurchases } = useRecords<FeedPurchase>("feedPurchases", query);
  const { records: feedTypes } = useRecords<FeedType>("feedTypes", query);
  const { records: candidates } = useRecords<PurchaseCandidate>("purchaseCandidates", query);
  const { records: groups } = useRecords<BreedingGroup>("breedingGroups", query);
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", query);
  const { records: semen } = useRecords<SemenInventory>("semenInventory", query);

  const theirCows = animals.filter((animal) => animal.ownerId === contact.id);
  const theirDrops = dropOffs
    .filter((drop) => drop.ownerId === contact.id)
    .sort((left, right) => right.droppedOffOn.getTime() - left.droppedOffOn.getTime());
  const theirStraws = semen.filter(
    (line) => line.ownerContactId === contact.id && line.strawsOnHand > 0,
  );
  const withZnt = theirDrops.length + theirStraws.length > 0;
  // Their herd (Eli, 2026-12-01): every animal they own, whatever her status,
  // so a cow who went home is still here when she comes back.
  const herd = theirCows
    .filter((animal) => animal.deletedAt === undefined && animal.ownership === "client")
    .sort((a, b) =>
      ownedName(a, undefined).localeCompare(ownedName(b, undefined), undefined, { numeric: true }),
    );

  const links = linkedHistory(contact.id, {
    acquisitions,
    sales,
    treatments,
    breedings,
    processing,
    feedPurchases,
    candidates,
  });
  const ledger = contactLedger(links);

  const animalName = (id: Ulid | undefined) => {
    if (id === undefined) return undefined;
    const animal = animals.find((held) => held.id === id);
    return animal === undefined ? "an animal since deleted" : displayName(animal);
  };

  /**
   * A feed purchase names a feed, not an animal.
   *
   * Resolved here rather than in `linkedHistory`, which deliberately knows
   * nothing about what a record points at — it returns ids, and naming them is
   * the screen's job.
   */
  const feedName = (link: ContactLink) => {
    if (link.kind !== "feed_purchase") return undefined;
    const purchase = feedPurchases.find((held) => held.id === link.recordId);
    return feedTypes.find((type) => type.id === purchase?.feedTypeId)?.name ?? "a feed";
  };

  const columns: readonly Column<ContactLink>[] = [
    { key: "date", header: "Date", render: (link) => formatDate(link.date) },
    {
      key: "kind",
      header: "What",
      render: (link) => <Pill tone={KIND_TONES[link.kind]}>{KIND_LABELS[link.kind]}</Pill>,
    },
    {
      key: "subject",
      header: "Concerning",
      render: (link) =>
        animalName(link.animalId) ??
        (feedName(link) === undefined ? "—" : `${link.detail ?? ""} ${feedName(link)}`.trim()),
    },
    {
      key: "detail",
      header: "Detail",
      render: (link) => (link.kind === "feed_purchase" ? "—" : (link.detail ?? "—")),
    },
    {
      key: "amount",
      header: "Amount",
      render: (link) => {
        if (link.amount === undefined) return <span className="text-muted">not priced</span>;
        return (
          <span className={link.direction === "received" ? "text-calm" : undefined}>
            {link.direction === "paid" ? "−" : link.direction === "received" ? "+" : ""}
            {formatMoney(link.amount)}
          </span>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-density">
      {contact.doNotBook === true ? (
        <p
          role="note"
          className="rounded-density border border-danger bg-panel p-density text-density font-semibold text-danger"
        >
          We don&rsquo;t take their cattle.
        </p>
      ) : null}
      {/* One column: this is read in a side panel, narrower than the page. */}
      <DetailList
        columns={1}
        items={[
          { label: "Address", value: contact.address ?? "—" },
          ...(contact.state === undefined
            ? []
            : [{ label: "Cattle come from", value: stateName(contact.state) }]),
          {
            label: "Phones",
            value:
              contact.phones.length === 0 ? (
                "—"
              ) : (
                <ul className="flex flex-col gap-1">
                  {contact.phones.map((phone) => (
                    <li key={`${phone.label}-${phone.number}`}>
                      {/* A box with no number in it ("n/a") is read, not dialed. */}
                      {isDialable(phone.number) ? (
                        <a
                          className="inline-flex min-h-target items-center text-action underline"
                          href={phoneHref("tel", phone.number)}
                        >
                          {formatPhone(phone.number)}
                        </a>
                      ) : (
                        phone.number
                      )}
                      {phone.label === "" ? null : (
                        <span className="text-muted"> · {phone.label}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ),
          },
          {
            label: "Emails",
            value:
              contact.emails.length === 0 ? (
                "—"
              ) : (
                <ul className="flex flex-col gap-1">
                  {contact.emails.map((email) => (
                    <li key={`${email.label}-${email.address}`}>
                      <a className="text-action underline" href={`mailto:${email.address}`}>
                        {email.address}
                      </a>
                      {email.label === "" ? null : (
                        <span className="text-muted"> · {email.label}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ),
          },
          {
            label: "Tagged",
            value:
              contact.tags.length === 0 ? (
                "—"
              ) : (
                <span className="flex flex-wrap gap-1">
                  {contact.tags.map((tag) => (
                    <Pill key={tag} tone={tag === "emergency" ? "danger" : "neutral"}>
                      {TAG_LABELS[tag]}
                    </Pill>
                  ))}
                </span>
              ),
            wide: true,
          },
          ...(contact.notes === undefined
            ? []
            : [{ label: "Farm notes", value: contact.notes, wide: true }]),
        ]}
      />

      {contact.tags.includes("customer") || herd.length > 0 ? (
        <OwnerHerd
          contact={contact}
          herd={herd}
          animals={animals}
          contacts={contacts}
          propertyId={propertyId}
          actorId={actorId}
        />
      ) : null}

      {!withZnt ? null : (
        <Section title="With ZNT" description="Their cows, groups and straws in our tanks.">
          <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
            {theirDrops.map((drop) => (
              <li key={drop.id} className="flex flex-col gap-0.5 px-4 py-2">
                <span className="text-density font-semibold text-ink">
                  {groups.find((group) => group.id === drop.groupId)?.name ?? "A breeding group"}
                </span>
                <span className="text-sm text-muted">
                  {dropHead(drop)} head
                  {calvesAtSide(drop).size === 0
                    ? ""
                    : ` (${calvesAtSide(drop).size} with a calf at side)`}
                  , dropped off {formatDate(drop.droppedOffOn)}
                  {drop.pickedUpOn !== undefined
                    ? `, went home ${formatDate(drop.pickedUpOn)}`
                    : drop.pickUpOn !== undefined
                      ? `, picking up ${formatDate(drop.pickUpOn)}`
                      : ""}
                </span>
              </li>
            ))}
            {theirStraws.map((line) => (
              <li key={line.id} className="flex flex-col gap-0.5 px-4 py-2">
                <span className="text-density font-semibold text-ink">
                  {line.sireName}: {line.strawsOnHand}{" "}
                  {line.strawsOnHand === 1 ? "straw" : "straws"}
                </span>
                {line.tank === undefined ? null : (
                  <span className="text-sm text-muted">{line.tank} tank</span>
                )}
              </li>
            ))}
          </ul>
          <Link
            href="/admin/requests"
            className="inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-4 hover:underline"
          >
            Open requests
          </Link>
        </Section>
      )}

      <Section title="History" description="Every record that names them.">
        {links.length === 0 ? (
          <EmptyState title="Nothing recorded with them yet" />
        ) : (
          <div className="flex flex-col gap-density">
            <StatRow>
              <Tile label="What we have paid them" value={formatMoney(ledger.paid)} />
              <Tile label="What they have paid us" value={formatMoney(ledger.received)} />
              <Tile
                label="Net"
                value={formatMoney(ledger.net)}
                emphasis
                hint={
                  ledger.unpriced === 0
                    ? undefined
                    : `${ledger.unpriced} record${ledger.unpriced === 1 ? "" : "s"} with no figure on it, so this is a floor`
                }
              />
            </StatRow>

            <Card>
              <DataTable
                caption={`Everything recorded with ${contact.name}`}
                columns={columns}
                rows={links}
                rowKey={(link) => `${link.kind}-${link.recordId}`}
              />
            </Card>
          </div>
        )}
      </Section>
    </div>
  );
}
