import Link from "next/link";

import { Callout } from "@galaxy-farm/ui";

import { portalPage } from "@/app/(account)/account/_components/portal";
import { SERVICE_KINDS, type ServiceKind } from "@/lib/service-requests";

import { RequestForm } from "./request-form";

export const metadata = { title: "New request" };
export const dynamic = "force-dynamic";

export default async function NewRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const asked = typeof params["kind"] === "string" ? params["kind"] : "breeding";
  const kind = (SERVICE_KINDS as readonly string[]).includes(asked)
    ? (asked as ServiceKind)
    : "breeding";
  const { view, unavailable } = await portalPage("/account/requests/new");

  return (
    <>
      <Link
        href="/account/requests"
        className="inline-flex min-h-target items-center font-semibold text-action underline-offset-4 hover:underline"
      >
        Your requests
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Ask the farm</h1>
        <p className="text-density text-muted">
          The farm gets your request straight away and answers here.
        </p>
      </header>
      {unavailable ? (
        <Callout tone="danger" title="Could not load your account">
          Try again in a minute.
        </Callout>
      ) : view.state !== "linked" ? (
        <Callout tone="action" title="Your account is not approved yet">
          You can send requests once the farm has matched your account to your cattle.
        </Callout>
      ) : (
        <RequestForm initialKind={kind} />
      )}
    </>
  );
}
