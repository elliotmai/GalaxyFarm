import Link from "next/link";

import { Callout, EmptyState, Pill, buttonClass } from "@galaxy-farm/ui";

import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import { SERVICE_LABELS, STATUS_LABELS } from "@/lib/service-requests";

import { WithdrawButton } from "./withdraw-button";

export const metadata = { title: "Requests" };
export const dynamic = "force-dynamic";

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
        <Callout tone="action" title="Your account is not approved yet">
          You can send requests once the farm has matched your account to your cattle.
        </Callout>
      ) : view.requests.length === 0 ? (
        <EmptyState
          title="No requests yet"
          detail="Ask for breeding, boarding or anything else."
          action={
            <Link href="/account/requests/new" className={buttonClass("primary")}>
              Ask for something
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {view.requests.map((request) => {
            const title = `${SERVICE_LABELS[request.kind]}, ${request.headCount} head`;
            return (
              <li
                key={request.id}
                className="flex flex-col gap-2 rounded-density border border-rule bg-panel p-density"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-heading text-xl font-semibold text-ink">{title}</h2>
                  <Pill
                    tone={
                      request.status === "approved"
                        ? "calm"
                        : request.status === "declined"
                          ? "danger"
                          : "neutral"
                    }
                  >
                    {STATUS_LABELS[request.status]}
                  </Pill>
                </div>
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
          })}
        </ul>
      )}
    </>
  );
}
