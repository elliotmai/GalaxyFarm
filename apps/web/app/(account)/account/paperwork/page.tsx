import Link from "next/link";
import { redirect } from "next/navigation";

import { currentActor } from "@/lib/auth";

export const metadata = { title: "Paperwork" };
export const dynamic = "force-dynamic";

/** The three kinds of paper a customer keeps with the farm, one tap each. */
const ITEMS = [
  {
    href: "/account/forms",
    title: "Forms",
    detail: "The forms the farm asks you to sign, such as the boarding agreement.",
  },
  {
    href: "/account/invoices",
    title: "Invoices",
    detail: "Bills the farm has prepared for you.",
  },
  {
    href: "/account/invoices#straws-heading",
    title: "Stored straws",
    detail: "Straws the farm keeps in its tanks for you.",
  },
] as const;

export default async function AccountPaperworkPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/account/paperwork");

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Paperwork</h1>
        <p className="text-density text-muted">Forms, bills and the straws kept for you.</p>
      </header>

      <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
        {ITEMS.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              className="flex min-h-[4.5rem] flex-col justify-center gap-0.5 px-density py-3 hover:bg-canvas"
            >
              <span className="font-heading text-xl font-semibold text-ink">{item.title}</span>
              <span className="text-sm text-muted">{item.detail}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
