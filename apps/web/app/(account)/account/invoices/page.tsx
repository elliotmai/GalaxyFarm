import Link from "next/link";

import { dollars, tankLocation } from "@galaxy-farm/module-cattle";
import { Callout, EmptyState, StatusChip } from "@galaxy-farm/ui";

import { formatDay, portalPage } from "@/app/(account)/account/_components/portal";
import { customerBilling } from "@/lib/portal-billing";
import type { PortalBilling, PortalInvoice, PortalStraw } from "@/lib/portal-billing-view";

export const metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

function InvoiceCard({
  invoice,
  timeZone,
}: {
  readonly invoice: PortalInvoice;
  readonly timeZone: string;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold text-ink">
          {formatDay(invoice.date, timeZone)}
        </h3>
        <StatusChip kind={invoice.issued ? "done" : "info"} label={invoice.statusLabel} />
      </div>
      {invoice.quickbooksNumber === undefined ? null : (
        <p className="text-sm text-muted">Invoice number {invoice.quickbooksNumber}</p>
      )}
      <ul className="flex flex-col gap-2 border-t border-rule pt-3">
        {invoice.lines.map((line, index) => (
          <li key={`${line.item}-${index}`} className="flex flex-col gap-0.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold text-ink">{line.item}</span>
              <span className="text-ink">{dollars(line.lineCents)}</span>
            </div>
            {line.description.trim() === "" ? null : (
              <p className="whitespace-pre-line text-sm text-muted">{line.description}</p>
            )}
            <p className="text-sm text-muted">
              {line.quantity} x {dollars(line.unitCents)}
            </p>
          </li>
        ))}
      </ul>
      <p className="flex justify-between gap-2 border-t border-rule pt-3 font-semibold text-ink">
        <span>Total</span>
        <span>{dollars(invoice.totalCents)}</span>
      </p>
    </li>
  );
}

function StrawCard({
  straw,
  timeZone,
}: {
  readonly straw: PortalStraw;
  readonly timeZone: string;
}) {
  const where = tankLocation(straw);
  return (
    <li className="flex flex-col gap-2 rounded-density border border-rule bg-panel p-density">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading text-xl font-semibold text-ink">{straw.sireName}</h3>
        <span className="font-semibold text-ink">
          {straw.straws} {straw.straws === 1 ? "straw" : "straws"}
        </span>
      </div>
      {where === undefined ? null : <p className="text-sm text-muted">Kept in {where}</p>}
      <p className="text-sm text-muted">Went in {formatDay(straw.storedOn, timeZone)}</p>
    </li>
  );
}

/** Bills the farm has prepared for the customer, and the straws it keeps for them. */
export default async function AccountInvoicesPage() {
  const { actor, view, unavailable } = await portalPage("/account/invoices");
  const { timeZone } = view;

  let billing: PortalBilling | undefined;
  let failed = unavailable;
  if (!unavailable) {
    try {
      billing = await customerBilling(actor, new Date());
    } catch (error) {
      console.error("[account:billing]", error);
      failed = true;
    }
  }

  return (
    <>
      <Link
        href="/account/paperwork"
        className="inline-flex min-h-target items-center text-sm font-semibold text-action underline-offset-4 hover:underline"
      >
        Back to Paperwork
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Invoices</h1>
        <p className="text-density text-muted">Your bills, and any straws the farm is storing.</p>
      </header>

      {failed ? (
        <Callout tone="danger" title="Could not load your invoices">
          Try again in a minute.
        </Callout>
      ) : billing === undefined ? (
        <Callout tone="action" title="The farm is setting up your account">
          Your bills and stored straws will show here once the farm has matched your account.
        </Callout>
      ) : (
        <>
          <section aria-labelledby="invoices-heading" className="flex flex-col gap-3">
            <h2 id="invoices-heading" className="font-heading text-2xl font-semibold text-ink">
              Invoices
            </h2>
            {billing.invoices.length === 0 ? (
              <EmptyState
                title="No invoices yet"
                detail="Bills the farm prepares for you will show here."
              />
            ) : (
              <ul className="flex flex-col gap-4">
                {billing.invoices.map((invoice) => (
                  <InvoiceCard key={invoice.id} invoice={invoice} timeZone={timeZone} />
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="straws-heading" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="straws-heading" className="font-heading text-2xl font-semibold text-ink">
                Stored straws
              </h2>
              {billing.straws.length === 0 ? null : (
                <p className="text-sm text-muted">
                  {billing.strawsTotal} {billing.strawsTotal === 1 ? "straw" : "straws"} stored in
                  total
                </p>
              )}
            </div>
            {billing.straws.length === 0 ? (
              <EmptyState
                title="No straws stored for you"
                detail="Straws the farm keeps in its tanks for you will show here."
              />
            ) : (
              <ul className="flex flex-col gap-4">
                {billing.straws.map((straw) => (
                  <StrawCard key={straw.id} straw={straw} timeZone={timeZone} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
