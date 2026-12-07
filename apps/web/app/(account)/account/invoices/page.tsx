import Link from "next/link";

import { EmptyState, buttonClass } from "@galaxy-farm/ui";

export const metadata = { title: "Invoices" };

/**
 * Invoices and stored straws are Phase 5. Until they are built this page says
 * what is coming and shows no figures: a bill drawn from sample numbers would
 * be the one thing on it a customer could take for real.
 */
export default function AccountInvoicesPage() {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Invoices</h1>
        <p className="text-density text-muted">Your bills, and any straws the farm is storing.</p>
      </header>
      <EmptyState
        title="Bills are coming soon"
        detail="Your bills, and any straws the farm keeps for you, will show here once invoicing is set up. Until then, ask the farm about anything you owe."
        action={
          <Link href="/account/requests/new" className={buttonClass("secondary")}>
            Ask the farm
          </Link>
        }
      />
    </>
  );
}
