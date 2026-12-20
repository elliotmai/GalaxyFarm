"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { CaretRight, EnvelopeSimple, Phone, ChatCircleText } from "@phosphor-icons/react/dist/ssr";

import {
  Button,
  EmptyState,
  PageBody,
  PageHeader,
  buttonClass,
  useScrollFade,
  useToast,
} from "@galaxy-farm/ui";
import { primaryPhone, stateName, type Animal, type Contact, type Ulid } from "@galaxy-farm/core";
import type {
  BreedingGroup,
  BreedingRecord,
  CalvingRecord,
  CattleProfile,
  ExternalAnimal,
  WeightRecord,
  GroupDropOff,
  GroupInvoice,
  HealthRecord,
  HerdHistoryEvent,
  HistoryReviewItem,
  SemenInventory,
} from "@galaxy-farm/module-cattle";
import { dollars, historyReviewItemSchema } from "@galaxy-farm/module-cattle";

import { OwnerHerd } from "@/app/(admin)/admin/contacts/_components/owner-herd";
import { CustomerDraftButtons } from "@/app/_components/customer-draft";
import { CustomerForms } from "./customer-forms";
import { ageLabel } from "@/app/(admin)/admin/cattle/_components/herd-row";
import { RowTag } from "@/app/_components/ear-tag";
import { animalHref } from "@/lib/animal-slug";
import { labelerFor } from "@/lib/cattle-names";
import { askReplyDraft } from "@/lib/customer-draft";
import { calvesHere, presentCowIds } from "@/lib/customer-calves";
import {
  customerProfile,
  headHereWords,
  type HerdMember,
  type TimelineEntry,
} from "@/lib/customer-profile";
import { useHashTab, useLegacyQuery } from "@/lib/use-hash-state";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { SERVICE_LABELS, type ServiceRequest } from "@/lib/service-requests";

import { CalvesHere } from "./calves-here";

/**
 * One customer on one page (Eli, 2026-12-05): who they are, what is here now,
 * their herd as ear tags, and everything recorded about them.
 *
 * History that was parsed from a past invoice is thin on purpose: an entry
 * can be a date and a few words, and a missing field is left out rather than
 * guessed. Entries that came from an invoice say which one.
 */

import { formatPhone, phoneHref } from "@/lib/phone-format";
import { RecordsWait } from "@/app/_components/records-wait";
type Tab =
  "herd" | "visits" | "breeding" | "health" | "semen" | "invoices" | "forms" | "review" | "notes";

/** Every section, in the order the strip shows them (the open one is in the URL hash). */
const ALL_TABS: readonly Tab[] = [
  "herd",
  "breeding",
  "invoices",
  "semen",
  "visits",
  "health",
  "review",
  "forms",
  "notes",
];

/** Long histories draw this many entries, then offer the rest. */
const PAGE = 60;

const shortDate = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const dateWords = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

function Fact({
  label,
  value,
  hint,
  warn = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string | undefined;
  readonly warn?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
      <span className="text-sm text-muted">{label}</span>
      <span
        className={`font-heading text-2xl font-semibold tabular-nums ${warn ? "text-danger" : "text-ink"}`}
      >
        {value}
      </span>
      {hint === undefined ? null : <span className="text-sm text-muted">{hint}</span>}
    </div>
  );
}

function CowCard({ member, label, now }: { member: HerdMember; label: string; now: Date }) {
  const { animal, where, breedings } = member;
  const facts = [animal.color, animal.breed, ageLabel(animal, now)]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");
  const away = where.kind === "gone" ? "Went home" : "At home";
  const wentHome = where.kind === "gone" ? where.wentHome : undefined;
  return (
    <div className="flex flex-col rounded-density border border-rule bg-panel">
      <Link
        href={animalHref(animal)}
        className="flex min-h-[84px] items-center gap-3 rounded-density p-2.5 hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
      >
        <RowTag animal={animal} />
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-semibold text-ink">{label}</span>
          {facts === "" ? null : <span className="truncate text-sm text-muted">{facts}</span>}
          <span
            className={`w-fit rounded-md px-2 py-0.5 text-sm font-semibold ${
              where.kind === "here" ? "bg-calm/15 text-calm" : "bg-raised text-muted"
            }`}
          >
            {where.kind === "here"
              ? "Here now"
              : wentHome !== undefined
                ? `Went home ${dateWords(wentHome)}`
                : where.lastHere === undefined
                  ? away
                  : `${away}, last seen ${dateWords(where.lastHere)}`}
          </span>
        </span>
      </Link>
      {breedings.length === 0 ? null : (
        <details className="group border-t border-rule">
          <summary className="flex min-h-target cursor-pointer list-none items-center justify-between px-3 text-sm font-semibold text-action focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
            <span>
              Bred {breedings.length} {breedings.length === 1 ? "time" : "times"}
              <span className="font-normal text-muted">
                {breedings[0]?.bull === undefined ? "" : `, last to ${breedings[0].bull}`}
              </span>
            </span>
            <span
              aria-hidden="true"
              className="text-muted transition-transform group-open:rotate-90"
            >
              <CaretRight aria-hidden focusable="false" size="1em" weight="bold" />
            </span>
          </summary>
          <ul className="flex flex-col gap-1.5 px-3 pb-3">
            {breedings.map((row) => (
              <li key={row.id} className="text-sm text-ink">
                <span className="font-semibold tabular-nums">{dateWords(row.date)}</span>
                {row.bull === undefined ? ", bull not recorded" : `, to ${row.bull}`}
                {row.uncertain === true ? (
                  <span className="ml-2 rounded bg-danger/10 px-1.5 text-xs font-semibold text-danger">
                    Check
                  </span>
                ) : null}
                {row.source === undefined ? null : (
                  <span className="ml-2 rounded border border-dashed border-muted px-1.5 text-xs text-muted">
                    {row.source}
                  </span>
                )}
                {row.steps.length === 0 ? null : (
                  <span className="mt-0.5 block text-muted">
                    Breeding steps:{" "}
                    {row.steps
                      .map(
                        (step) =>
                          `${step.drug.replace(/^Other:/, "")}${
                            step.date === undefined ? "" : ` ${shortDate(step.date)}`
                          }`,
                      )
                      .join(", ")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Timeline({ entries, empty }: { entries: readonly TimelineEntry[]; empty: string }) {
  const [shown, setShown] = useState(PAGE);
  if (entries.length === 0) return <EmptyState title={empty} />;
  return (
    <>
      <ul className="flex flex-col gap-3 border-l-2 border-rule pl-5">
        {entries.slice(0, shown).map((entry) => (
          <li key={entry.id} className="relative flex flex-col">
            <span
              aria-hidden="true"
              className={`absolute -left-[27px] top-1.5 size-2.5 rounded-full ${
                entry.source === undefined ? "bg-action" : "border-2 border-muted bg-panel"
              }`}
            />
            <span className="text-density text-ink">
              <span className="font-semibold">{dateWords(entry.date)}</span> {entry.title}
              {entry.detail === undefined ? "" : `, ${entry.detail}`}
              {entry.uncertain === true ? (
                <span className="ml-2 rounded bg-danger/10 px-1.5 text-xs font-semibold text-danger">
                  Check
                </span>
              ) : null}
              {entry.source === undefined ? null : (
                <span className="ml-2 rounded border border-dashed border-muted px-1.5 text-xs text-muted">
                  {entry.source}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {entries.length > shown ? (
        <Button onClick={() => setShown(shown + PAGE)}>
          Show more ({entries.length - shown} older)
        </Button>
      ) : null}
    </>
  );
}

export function CustomerPage({
  contactId,
  propertyId,
  actorId,
  openAsks = [],
}: {
  readonly contactId: string;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  /** This customer's requests the farm still has to act on, read on the server. */
  readonly openAsks?: readonly ServiceRequest[];
}) {
  const query = { propertyId };
  const { records: contacts, loading } = useRecords<Contact>("contacts", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: dropOffs } = useRecords<GroupDropOff>("groupDropOffs", query);
  const { records: groups } = useRecords<BreedingGroup>("breedingGroups", query);
  const { records: invoices } = useRecords<GroupInvoice>("invoiceDrafts", query);
  const { records: semen } = useRecords<SemenInventory>("semenInventory", query);
  const { records: breedings } = useRecords<BreedingRecord>("breedingRecords", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: history } = useRecords<HerdHistoryEvent>("herdHistoryEvents", query);
  const { records: reviewItems } = useRecords<HistoryReviewItem>("historyReviewItems", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: calvingRecords } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: weightRecords } = useRecords<WeightRecord>("weightRecords", query);
  const { records: externals } = useRecords<ExternalAnimal>("externalAnimals", query);
  const reviewApi = useMutations<HistoryReviewItem>(
    "historyReviewItems",
    "historyReviewItems",
    historyReviewItemSchema,
    propertyId,
    actorId,
  );
  const [editing, setEditing] = useState(false);
  const { show } = useToast();
  // Settling writes two fields at once; Undo puts back exactly what they were.
  async function settle(item: HistoryReviewItem) {
    const result = await reviewApi.update(item.id, {
      resolvedAt: new Date(),
      resolution: "Settled on the customer page",
    });
    if (!result.ok) return;
    show({
      message: "Marked settled",
      tone: "success",
      action: {
        label: "Undo",
        onAct: () =>
          void reviewApi.update(item.id, {
            resolvedAt: item.resolvedAt,
            resolution: item.resolution,
          }),
      },
    });
  }
  // The clock is read after mount, so server and first client render agree.
  const [now, setNow] = useState<Date>(() => new Date(0));
  useEffect(() => setNow(new Date()), []);

  const contact = contacts.find((held) => held.id === contactId && held.deletedAt === undefined);
  const profile = useMemo(
    () =>
      contact === undefined
        ? undefined
        : customerProfile(
            contact,
            {
              animals,
              dropOffs,
              calvings: calvingRecords,
              groups,
              invoices,
              semen,
              breedings,
              health,
              history,
              reviews: reviewItems,
            },
            now,
          ),
    [
      contact,
      animals,
      dropOffs,
      calvingRecords,
      groups,
      invoices,
      semen,
      breedings,
      health,
      history,
      reviewItems,
      now,
    ],
  );

  // Old `?tab=` links (`?tab=invoices`) land in the hash once, on arrival; a
  // hash that already names a section wins (decision 79).
  useLegacyQuery([["tab", undefined]]);
  // The open section is in the URL (`#breeding`), so a refresh or a shared
  // link lands on it. "To check" exists only when there is something to check.
  const sections = ALL_TABS.filter((key) => key !== "review" || (profile?.reviews.length ?? 0) > 0);
  const [tab, setTab] = useHashTab<Tab>(undefined, sections, "herd");
  // The tab row scrolls sideways on a phone: it fades the cut side, and brings the
  // open tab into view on load and on each change (audit A10).
  const tabStrip = useScrollFade<HTMLDivElement>();

  // The browser tab shows the customer's name, not the kind of page (audit C7).
  const tabName = contact?.name;
  useEffect(() => {
    if (tabName) document.title = tabName;
  }, [tabName]);

  if (contact === undefined || profile === undefined) {
    return (
      <PageBody>
        {loading ? (
          <RecordsWait label="Loading customer…" />
        ) : (
          <EmptyState
            title="Customer not found"
            detail="They may have been merged into someone else or moved to Trash."
            action={
              <Link href="/admin/customers" className={buttonClass("secondary")}>
                Back to customers
              </Link>
            }
          />
        )}
      </PageBody>
    );
  }

  const label = labelerFor(contacts);
  const calves = calvesHere({
    animals,
    profiles,
    calvings: calvingRecords,
    weights: weightRecords,
    asOf: now,
    presentIds: presentCowIds(dropOffs, now),
    ownerId: contact.id,
    label,
    sireName: (ref) => externals.find((external) => external.id === ref.id)?.name,
  });
  // Any of their cows can have a calf recorded: a female on file, not gone home.
  const calvingCows = animals.filter(
    (animal) =>
      animal.ownerId === contact.id &&
      animal.deletedAt === undefined &&
      animal.sex === "female" &&
      animal.status !== "departed",
  );
  const sorted = [...profile.herd].sort((a, b) =>
    label(a.animal).localeCompare(label(b.animal), undefined, { numeric: true }),
  );
  const here = sorted.filter((member) => member.where.kind === "here");
  const home = sorted.filter((member) => member.where.kind === "home");
  const goneAll = sorted.filter((member) => member.where.kind === "gone");
  // Cattle that went home in the last two weeks stay in sight; older ones fold away.
  const recentCutoff = now.getTime() - 14 * 24 * 60 * 60 * 1000;
  const wentRecently = (member: HerdMember) =>
    member.where.kind === "gone" &&
    member.where.wentHome !== undefined &&
    member.where.wentHome.getTime() >= recentCutoff;
  const goneRecent = goneAll.filter(wentRecently);
  const gone = goneAll.filter((member) => !wentRecently(member));
  const mine = invoices
    .filter((draft) => draft.deletedAt === undefined && draft.ownerId === contact.id)
    .sort((a, b) => new Date(b.invoiceDate).getTime() - new Date(a.invoiceDate).getTime());
  const of = (kind: TimelineEntry["kind"]) => profile.timeline.filter((e) => e.kind === kind);
  const phone = primaryPhone(contact);
  const email = contact.emails[0]?.address;
  const subtitle = [
    phone === undefined ? undefined : formatPhone(phone),
    contact.company,
    contact.address,
    contact.state === undefined ? undefined : `Cattle from ${stateName(contact.state)}`,
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");

  const tabs: readonly { key: Tab; label: string; count?: number }[] = [
    // The four that matter first: their cattle, breeding, invoices and semen.
    // Visits, health, to-check and notes follow, unchanged.
    { key: "herd", label: "Cattle", count: profile.herd.length },
    { key: "breeding", label: "Breeding", count: of("breeding").length },
    { key: "invoices", label: "Invoices", count: mine.length },
    { key: "semen", label: "Semen", count: profile.semen.length + of("semen").length },
    { key: "visits", label: "Visits", count: of("visit").length },
    { key: "health", label: "Health", count: of("health").length },
    ...(profile.reviews.length === 0
      ? []
      : [{ key: "review" as const, label: "To check", count: profile.reviews.length }]),
    { key: "forms", label: "Forms" },
    { key: "notes", label: "Notes" },
  ];

  const stats = [
    profile.headHere > 0 && (
      <Fact
        key="here"
        label="Head here now"
        value={headHereWords(profile)}
        hint={`${profile.herd.length} on file`}
      />
    ),
    profile.nextPickUp !== undefined && (
      <Fact key="pick-up" label="Picking up" value={dateWords(profile.nextPickUp)} />
    ),
    profile.toEnterCount > 0 && (
      <Fact
        key="qb"
        label="Not entered in QuickBooks"
        value={dollars(profile.toEnterCents)}
        hint={`${profile.toEnterCount} to enter`}
        warn
      />
    ),
    profile.straws > 0 && (
      <Fact key="straws" label="Straws stored" value={`${profile.straws}`} hint="In our tank" />
    ),
  ];

  // A herd section, one card per cow. The same markup for on the farm and at home.
  const herdSection = (title: string, members: readonly HerdMember[]) =>
    members.length === 0 ? null : (
      <section key={title} className="flex flex-col gap-2">
        <h2 className="font-heading text-xl font-semibold text-ink">
          {title}
          <span className="ml-2 font-sans text-base font-normal text-muted tabular-nums">
            {members.length} head
          </span>
        </h2>
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {members.map((member) => (
            <li key={member.animal.id}>
              <CowCard member={member} label={label(member.animal)} now={now} />
            </li>
          ))}
        </ul>
      </section>
    );

  const calvesHereView = (
    <CalvesHere
      calves={calves}
      animals={animals}
      label={label}
      customerName={contact.name}
      email={email}
      propertyId={propertyId}
      actorId={actorId}
      cows={calvingCows}
    />
  );

  return (
    <PageBody>
      <PageHeader
        title={contact.name}
        subtitle={subtitle === "" ? undefined : subtitle}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {phone === undefined ? null : (
              <>
                <a href={phoneHref("tel", phone)} className={buttonClass("secondary")}>
                  <Phone aria-hidden size={18} /> Call
                </a>
                <a href={phoneHref("sms", phone)} className={buttonClass("secondary")}>
                  <ChatCircleText aria-hidden size={18} /> Text
                </a>
              </>
            )}
            {email === undefined ? null : (
              <a href={`mailto:${email}`} className={buttonClass("ghost")}>
                <EnvelopeSimple aria-hidden size={18} /> Email
              </a>
            )}
            <Link href={`/admin/contacts?open=${contact.id}`} className={buttonClass("ghost")}>
              Edit
            </Link>
            <Link
              href={`/admin/customers/${contact.id}/invoice`}
              className={buttonClass("secondary")}
            >
              Build invoice
            </Link>
          </div>
        }
      />

      {contact.doNotBook === true ? (
        <p
          role="note"
          className="rounded-density border border-danger bg-panel p-density font-semibold text-danger"
        >
          We don&rsquo;t take their cattle.
        </p>
      ) : null}

      {/* A stat is drawn only when it has a value, and the block only when one does. */}
      {stats.some(Boolean) ? (
        <div className="grid grid-cols-2 divide-rule rounded-density border border-rule bg-panel md:grid-cols-4 md:divide-x [&>*:nth-child(-n+2)]:border-b [&>*:nth-child(-n+2)]:border-rule md:[&>*]:border-b-0">
          {stats}
        </div>
      ) : null}

      {openAsks.length === 0 ? null : (
        <section aria-labelledby="open-asks-heading" className="flex flex-col gap-2">
          <h2 id="open-asks-heading" className="font-heading text-xl font-semibold text-ink">
            Open requests
          </h2>
          <ul className="flex flex-col gap-3">
            {openAsks.map((ask) => (
              <li
                key={ask.id}
                className="flex flex-col gap-2 rounded-density border border-rule bg-panel p-density"
              >
                <p className="text-density text-ink">
                  {SERVICE_LABELS[ask.kind]}, about {ask.headCount} head
                  {ask.preferredOn === undefined ? null : (
                    <>, would like to start {dateWords(ask.preferredOn)}</>
                  )}
                </p>
                <CustomerDraftButtons
                  email={email}
                  draft={askReplyDraft({
                    ownerName: contact.name,
                    kind: ask.kind,
                    headCount: ask.headCount,
                    startsOn:
                      ask.preferredOn === undefined ? undefined : dateWords(ask.preferredOn),
                    service: ask.service,
                    waiting: ask.status === "requested",
                  })}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div
        role="tablist"
        aria-label="Customer sections"
        ref={tabStrip.ref}
        style={tabStrip.style}
        className="-mx-1 flex gap-1 overflow-x-auto border-b border-rule px-1 [scrollbar-width:none]"
      >
        {tabs.map((item) => (
          <button
            key={item.key}
            id={`tab-${item.key}`}
            role="tab"
            type="button"
            aria-selected={tab === item.key}
            aria-controls="customer-panel"
            onClick={() => setTab(item.key)}
            className={`flex min-h-target shrink-0 items-center gap-1.5 border-b-2 px-3 text-density focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action ${
              tab === item.key
                ? "border-action font-semibold text-ink"
                : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {item.label}
            {item.count === undefined || item.count === 0 ? null : (
              <span className="tabular-nums text-muted">{item.count}</span>
            )}
          </button>
        ))}
      </div>

      <div
        id="customer-panel"
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="flex flex-col gap-density"
      >
        {tab === "herd" ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-muted">Every animal of theirs on file, here or at home.</p>
              <Button
                variant={editing ? "secondary" : "primary"}
                onClick={() => setEditing(!editing)}
              >
                {editing ? "Done editing" : "Add or edit cows"}
              </Button>
            </div>
            {editing ? (
              <>
                {calvesHereView}
                <OwnerHerd
                  contact={contact}
                  herd={profile.herd.map((member) => member.animal)}
                  animals={animals}
                  contacts={contacts}
                  propertyId={propertyId}
                  actorId={actorId}
                />
              </>
            ) : profile.herd.length === 0 ? (
              <>
                {calvesHereView}
                <EmptyState
                  title="No cattle on file"
                  detail={
                    profile.timeline.length > 0
                      ? "Their invoices never name a cow. Their stays and breedings are under Visits and Breeding."
                      : "Add their cows, or they appear here when they are put in a breeding group."
                  }
                  action={
                    <Button variant="primary" onClick={() => setEditing(true)}>
                      Add a cow
                    </Button>
                  }
                />
              </>
            ) : (
              <>
                {herdSection("On the farm", here)}
                {calvesHereView}
                {herdSection("At home", home)}
                {herdSection("Went home lately", goneRecent)}
                {gone.length === 0 ? null : (
                  // Folded: the cattle that went home are history, and they are long.
                  <details className="group flex flex-col gap-2">
                    <summary className="flex min-h-target cursor-pointer list-none items-center gap-2 font-heading text-xl font-semibold text-ink focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action [&::-webkit-details-marker]:hidden">
                      {/* A heading inside the summary keeps this section in the heading list. */}
                      <h2 className="font-heading text-xl font-semibold text-ink">
                        {gone.length} went home
                      </h2>
                      <span className="font-sans text-base font-semibold text-action group-open:hidden">
                        · Show
                      </span>
                      <span className="hidden font-sans text-base font-semibold text-action group-open:inline">
                        · Hide
                      </span>
                    </summary>
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {gone.map((member) => (
                        <li key={member.animal.id}>
                          <CowCard member={member} label={label(member.animal)} now={now} />
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </>
        ) : null}

        {tab === "visits" ? (
          <Timeline entries={of("visit")} empty="No visits recorded yet" />
        ) : null}
        {tab === "breeding" ? (
          <Timeline entries={of("breeding")} empty="No breedings recorded yet" />
        ) : null}
        {tab === "health" ? (
          <Timeline entries={of("health")} empty="No shots or treatments recorded yet" />
        ) : null}

        {tab === "semen" ? (
          <>
            <section className="flex flex-col gap-2">
              <h2 className="font-heading text-xl font-semibold text-ink">
                In our tank
                <span className="ml-2 font-sans text-base font-normal text-muted tabular-nums">
                  {profile.straws} straws
                </span>
              </h2>
              {profile.semen.length === 0 ? (
                <EmptyState
                  title="No straws of theirs in our tank"
                  detail="Straws we hold for them show here with the tank and canister."
                />
              ) : (
                <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
                  {profile.semen.map((line) => (
                    <li key={line.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <span className="flex flex-col">
                        <span className="font-semibold text-ink">{line.sireName}</span>
                        <span className="text-sm text-muted">
                          {[
                            line.tank,
                            line.canister === undefined ? undefined : `canister ${line.canister}`,
                          ]
                            .filter((part) => part !== undefined)
                            .join(", ") || "Place not recorded"}
                        </span>
                      </span>
                      <span className="font-heading text-xl font-semibold tabular-nums">
                        {line.strawsOnHand}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="font-heading text-xl font-semibold text-ink">Storage charges</h2>
              <Timeline
                entries={of("semen").filter((entry) => entry.title === "Semen storage")}
                empty="No storage charges on their invoices"
              />
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="font-heading text-xl font-semibold text-ink">Semen bought</h2>
              <Timeline
                entries={of("semen").filter((entry) => entry.title !== "Semen storage")}
                empty="No semen sales on their invoices"
              />
            </section>
          </>
        ) : null}

        {tab === "invoices" ? (
          mine.length === 0 ? (
            <EmptyState
              title="No invoices yet"
              detail="Invoice drafts are built from a breeding group's records."
              action={
                <Link href="/admin/cattle/invoices" className={buttonClass("secondary")}>
                  Open invoices
                </Link>
              }
            />
          ) : (
            <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
              {mine.map((draft) => {
                const total = draft.lines.reduce(
                  (sum, line) => sum + Math.round(line.quantity * line.unitCents),
                  0,
                );
                return (
                  <li key={draft.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span className="flex flex-col">
                      <span className="font-semibold text-ink">{dateWords(draft.invoiceDate)}</span>
                      <span className="text-sm text-muted">
                        {draft.status === "entered"
                          ? `Entered in QuickBooks${draft.quickbooksNumber === undefined ? "" : `, invoice ${draft.quickbooksNumber}`}`
                          : draft.status === "ready"
                            ? "Ready to enter in QuickBooks"
                            : "Draft"}
                      </span>
                    </span>
                    <span className="font-heading text-xl font-semibold tabular-nums">
                      {dollars(total)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}

        {tab === "review" ? (
          <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
            {profile.reviews.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="flex min-w-0 flex-col">
                  <span className="text-density text-ink">{item.summary}</span>
                  <span className="text-sm text-muted">
                    Read from QuickBooks, so it needs a person to settle it.
                  </span>
                </span>
                <span className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  {item.animalId === undefined ? null : (
                    // Correcting the record means going to it: the cow this line was read for.
                    <Link
                      href={animalHref({ id: item.animalId })}
                      className={buttonClass("secondary")}
                    >
                      Open the animal
                    </Link>
                  )}
                  <Button onClick={() => void settle(item)}>Mark settled</Button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {tab === "forms" ? <CustomerForms contactId={contactId} /> : null}

        {tab === "notes" ? (
          contact.notes === undefined || contact.notes === "" ? (
            <EmptyState
              title="No notes"
              detail="Farm-only notes, like how they pay or how their cattle arrive, go on the contact."
              action={
                <Link href="/admin/contacts" className={buttonClass("secondary")}>
                  Open People
                </Link>
              }
            />
          ) : (
            <p className="max-w-[65ch] whitespace-pre-wrap rounded-density border border-rule bg-panel p-density text-density text-ink">
              {contact.notes}
            </p>
          )
        ) : null}
      </div>
    </PageBody>
  );
}
