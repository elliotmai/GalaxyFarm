import Link from "next/link";

import { EmptyState, buttonClass } from "@galaxy-farm/ui";

export const metadata = { title: "Forms" };

/**
 * Forms are Phase 5: the signed liability forms are not built yet. The page
 * says so plainly and offers the one thing a customer can do now, rather than
 * a list of forms that do not exist.
 */
export default function AccountFormsPage() {
  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Forms</h1>
        <p className="text-density text-muted">The forms the farm asks you to sign.</p>
      </header>
      <EmptyState
        title="Forms are coming soon"
        detail="Once the farm starts sending forms here, you will sign them on this page. Nothing is waiting on you now."
        action={
          <Link href="/account/requests" className={buttonClass("secondary")}>
            Your requests
          </Link>
        }
      />
    </>
  );
}
