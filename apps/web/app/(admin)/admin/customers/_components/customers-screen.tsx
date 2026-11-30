"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { Ulid } from "@galaxy-farm/core";
import {
  Button,
  Callout,
  EmptyState,
  PageHeader,
  Pill,
  Section,
  Select,
  TextArea,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";

import type { PendingCustomer } from "@/lib/portal-store";
import { SERVICE_LABELS, STATUS_LABELS, type ServiceRequest } from "@/lib/service-requests";

import { answerRequest, approveAccount, declineAccount } from "./customer-actions";

export interface OwnerOption {
  readonly id: Ulid;
  readonly name: string;
  readonly phones: readonly string[];
  readonly emails: readonly string[];
}

export type RequestRow = ServiceRequest & { readonly ownerName: string };

function day(date: Date): string {
  return new Date(date).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const digits = (value: string) => value.replace(/\D/g, "").slice(-10);

/** Owners on file who look like this sign-up: same email, phone or name. */
function likelyOwners(person: PendingCustomer, owners: readonly OwnerOption[]): Set<Ulid> {
  const phone = person.phone === undefined ? "" : digits(person.phone);
  const name = person.name.trim().toLowerCase();
  const first = name.split(/\s+/)[0] ?? "";
  return new Set(
    owners
      .filter(
        (owner) =>
          owner.emails.includes(person.email.toLowerCase()) ||
          (phone.length >= 7 && owner.phones.some((number) => digits(number) === phone)) ||
          owner.name.trim().toLowerCase() === name ||
          (first.length > 2 && owner.name.trim().toLowerCase() === first),
      )
      .map((owner) => owner.id),
  );
}

function PendingCard({
  person,
  owners,
}: {
  readonly person: PendingCustomer;
  readonly owners: readonly OwnerOption[];
}) {
  const router = useRouter();
  const { show } = useToast();
  const confirm = useConfirmDelete();
  const [busy, startTransition] = useTransition();
  const likely = likelyOwners(person, owners);
  const ordered = [
    ...owners.filter((owner) => likely.has(owner.id)),
    ...owners.filter((owner) => !likely.has(owner.id)),
  ];
  const [choice, setChoice] = useState<string>(ordered.find((o) => likely.has(o.id))?.id ?? "");

  function approve() {
    startTransition(async () => {
      const result = await approveAccount(person.id, choice);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `${person.name} can see their cattle now`, tone: "success" });
      router.refresh();
    });
  }

  async function turnAway() {
    const ok = await confirm({
      tier: "standard",
      recordName: `${person.name}'s account`,
      entity: "account",
      dependents: [],
    });
    if (!ok) return;
    startTransition(async () => {
      const result = await declineAccount(person.id);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: `${person.name}'s account removed`, tone: "success" });
      router.refresh();
    });
  }

  return (
    <article className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold text-ink">{person.name}</h3>
        <span className="text-sm text-muted">Signed up {day(person.createdAt)}</span>
      </header>
      <p className="text-density text-ink">
        {person.email}
        {person.phone === undefined ? null : <> · {person.phone}</>}
      </p>
      <Select
        label="Which owner is this?"
        value={choice}
        onChange={(event) => setChoice(event.target.value)}
        options={[
          { value: "", label: `New owner: ${person.name}` },
          ...ordered.map((owner) => ({
            value: owner.id,
            label: likely.has(owner.id) ? `${owner.name} (looks like a match)` : owner.name,
          })),
        ]}
        hint="Their account shows the cattle of the owner you pick, and nobody else's."
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" busy={busy} onClick={approve}>
          Approve
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void turnAway()}>
          Turn away
        </Button>
      </div>
    </article>
  );
}

function RequestCard({ request }: { readonly request: RequestRow }) {
  const router = useRouter();
  const { show } = useToast();
  const [busy, startTransition] = useTransition();
  const [reply, setReply] = useState("");
  const open = request.status === "requested";

  function answer(approve: boolean) {
    startTransition(async () => {
      const result = await answerRequest(request.id, approve, reply);
      if (!result.ok) {
        show({ message: result.error, tone: "danger" });
        return;
      }
      show({ message: approve ? "Approved" : "Declined", tone: "success" });
      router.refresh();
    });
  }

  return (
    <article className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold text-ink">
          {request.ownerName}: {SERVICE_LABELS[request.kind]}, {request.headCount} head
        </h3>
        <Pill
          tone={
            request.status === "approved"
              ? "calm"
              : request.status === "declined"
                ? "danger"
                : request.status === "requested"
                  ? "action"
                  : "neutral"
          }
        >
          {request.status === "requested" ? "Waiting on you" : STATUS_LABELS[request.status]}
        </Pill>
      </header>
      <p className="text-sm text-muted">
        Asked {day(request.createdAt)}
        {request.preferredOn === undefined ? null : <> · would like {day(request.preferredOn)}</>}
      </p>
      {request.notes === undefined ? null : (
        <p className="whitespace-pre-line text-density text-ink">{request.notes}</p>
      )}
      {open ? (
        <>
          <TextArea
            label="Your answer"
            value={reply}
            onChange={(event) => setReply(event.target.value)}
            hint="They see this. Needed when you decline."
            rows={2}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" busy={busy} onClick={() => answer(true)}>
              Approve
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => answer(false)}>
              Decline
            </Button>
          </div>
        </>
      ) : request.reply === undefined ? null : (
        <p className="text-sm text-ink">
          <span className="text-muted">You said:</span> {request.reply}
        </p>
      )}
    </article>
  );
}

export function CustomersScreen({
  pending,
  owners,
  requests,
  mayApprove,
  unavailable,
}: {
  readonly pending: readonly PendingCustomer[];
  readonly owners: readonly OwnerOption[];
  readonly requests: readonly RequestRow[];
  readonly mayApprove: boolean;
  readonly unavailable: boolean;
}) {
  const open = requests.filter((request) => request.status === "requested");
  const answered = requests.filter((request) => request.status !== "requested").slice(0, 30);

  return (
    <>
      <PageHeader
        title="Customers"
        subtitle="People who signed themselves up, and what customers have asked for."
      />

      {unavailable ? (
        <Callout tone="danger" title="Could not reach the farm's records">
          Try again in a minute.
        </Callout>
      ) : null}

      {mayApprove ? (
        <Section
          title="Waiting for approval"
          description="A new account sees no cattle until you say which owner it is."
        >
          {pending.length === 0 ? (
            <EmptyState title="Nobody waiting" detail="New sign-ups show up here." />
          ) : (
            <div className="flex flex-col gap-4">
              {pending.map((person) => (
                <PendingCard key={person.id} person={person} owners={owners} />
              ))}
            </div>
          )}
        </Section>
      ) : null}

      <Section title="Requests" description="Breeding, boarding and anything else they ask for.">
        {open.length === 0 ? (
          <EmptyState title="Nothing to answer" detail="New requests show up here." />
        ) : (
          <div className="flex flex-col gap-4">
            {open.map((request) => (
              <RequestCard key={request.id} request={request} />
            ))}
          </div>
        )}
      </Section>

      {answered.length === 0 ? null : (
        <Section title="Answered">
          <div className="flex flex-col gap-4">
            {answered.map((request) => (
              <RequestCard key={request.id} request={request} />
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
