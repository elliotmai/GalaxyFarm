import Link from "next/link";
import { CheckCircle, Circle } from "@phosphor-icons/react/dist/ssr";

import { Callout, EmptyState, StatusChip, buttonClass, type StatusKind } from "@galaxy-farm/ui";

import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import {
  REQUEST_SERVICE_LABELS,
  SERVICE_LABELS,
  STATUS_LABELS,
  type RequestStatus,
  type ServiceRequest,
} from "@/lib/service-requests";

import { WithdrawButton } from "./withdraw-button";

export const metadata = { title: "Requests" };
export const dynamic = "force-dynamic";

const TERMINAL: Readonly<Partial<Record<RequestStatus, StatusKind>>> = {
  declined: "withheld",
  withdrawn: "neutral",
};

/**
 * The three steps every ask goes through (decision 60): asked, the farm got in
 * touch, added to a group. A declined or withdrawn ask ends where it stopped,
 * with its own chip, rather than a step that never comes.
 */
function Steps({ status }: { readonly status: RequestStatus }) {
  const touched = status === "contacted" || status === "approved";
  const grouped = status === "approved";
  const steps = [
    { label: "Asked", done: true },
    { label: "Farm got in touch", done: touched },
    { label: "Added to a group", done: grouped },
  ] as const;
  const current = grouped ? 2 : touched ? 1 : 0;
  const ended = TERMINAL[status] !== undefined;

  return (
    <ol className="flex flex-col gap-2 sm:flex-row sm:gap-4" aria-label="Where this request stands">
      {steps.map((step, index) => {
        const Glyph = step.done ? CheckCircle : Circle;
        const now = !ended && index === current;
        return (
          <li
            key={step.label}
            aria-current={now ? "step" : undefined}
            className={[
              "flex min-h-target items-center gap-2 text-sm",
              step.done ? "font-semibold text-ink" : "text-muted",
            ].join(" ")}
          >
            <Glyph
              aria-hidden
              size={20}
              weight={step.done ? "fill" : "regular"}
              className={step.done ? "shrink-0 text-ok" : "shrink-0"}
            />
            <span>
              {step.label}
              {now ? <span className="sr-only"> (now)</span> : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function RequestCard({
  request,
  timeZone,
}: {
  readonly request: ServiceRequest;
  readonly timeZone: string;
}) {
  const title = `${SERVICE_LABELS[request.kind]}, ${request.headCount} head`;
  const ended = TERMINAL[request.status];
  return (
    <li className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold text-ink">{title}</h2>
        {ended === undefined ? (
          <StatusChip
            kind={request.status === "approved" ? "done" : "info"}
            label={STATUS_LABELS[request.status]}
          />
        ) : (
          <StatusChip kind={ended} label={STATUS_LABELS[request.status]} />
        )}
      </div>
      {request.service === undefined ? null : (
        <p className="text-sm text-muted">Service: {REQUEST_SERVICE_LABELS[request.service]}</p>
      )}
      <Steps status={request.status} />
      <p className="text-sm text-muted">
        Sent {formatDay(request.createdAt, timeZone)}
        {request.preferredOn === undefined
          ? null
          : `, drop-off around ${formatDay(request.preferredOn, timeZone)}`}
      </p>
      {request.notes === undefined ? null : (
        <p className="whitespace-pre-line text-density text-ink">{request.notes}</p>
      )}
      {request.reply === undefined ? null : (
        <p className="rounded-density bg-canvas p-density text-density text-ink">
          <span className="font-semibold">The farm said:</span> {request.reply}
        </p>
      )}
      {request.status === "requested" || request.status === "contacted" ? (
        <div>
          <WithdrawButton id={request.id} label={title} />
        </div>
      ) : null}
    </li>
  );
}

/** Everything they have asked the farm for, and what the farm said. */
export default async function AccountRequestsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const { view, unavailable } = await portalPage("/account/requests");
  const { timeZone } = view;

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-ink">Requests</h1>
          <p className="text-density text-muted">What you have asked the farm for, newest first.</p>
        </div>
        {view.state === "linked" ? (
          <Link href="/account/requests/new" className={buttonClass("primary")}>
            Ask for something
          </Link>
        ) : null}
      </header>

      {params["sent"] === "1" ? (
        <Callout tone="calm" title="Request sent">
          The farm has it. Their answer shows here.
        </Callout>
      ) : null}

      {unavailable ? (
        <Callout tone="danger" title="Could not load your requests">
          Try again in a minute.
        </Callout>
      ) : view.state !== "linked" ? (
        <Callout tone="action" title="The farm is setting up your account">
          You can send requests once the farm has matched your account to your cattle.
        </Callout>
      ) : view.requests.length === 0 ? (
        <EmptyState
          title="No requests yet"
          detail="Ask for breeding, boarding or anything else. The farm gets in touch before any cows join a group."
          action={
            <Link href="/account/requests/new" className={buttonClass("primary")}>
              Ask for something
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {view.requests.map((request) => (
            <RequestCard key={request.id} request={request} timeZone={timeZone} />
          ))}
        </ul>
      )}
    </>
  );
}
