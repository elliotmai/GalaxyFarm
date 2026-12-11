import Link from "next/link";

import type { Actor } from "@galaxy-farm/core";
import { FORM_TEMPLATES, signatureFor, type FormTemplate } from "@galaxy-farm/module-business";

import { customerContact, signedForms } from "@/app/(account)/account/forms/_data";
import { ownerShowCalves } from "@/lib/glxy-portal-store";
import { customerBilling } from "@/lib/portal-billing";

/**
 * Home's paperwork and show-calf entries. Each one is read on its own inside
 * a Suspense boundary, so the rest of Home is not held up by these reads.
 * The reads are the forms and invoices pages' own loaders, for the signed-in
 * customer only: nothing here takes an id from the browser.
 */

type Read<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

async function read<T>(label: string, work: () => Promise<T>): Promise<Read<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    console.error(`[account:${label}]`, error);
    return { ok: false };
  }
}

const ROW =
  "flex min-h-target items-center justify-between gap-3 py-2 font-semibold text-action underline-offset-4 hover:underline";

export async function WaitingForYou({ actor }: { readonly actor: Actor }) {
  const now = new Date();
  const forms = await read("home-forms", async (): Promise<readonly FormTemplate[]> => {
    const who = await customerContact(actor);
    if (who === undefined) return [];
    const signed = await signedForms(who);
    return FORM_TEMPLATES.filter(
      (template) => signatureFor(template.id, template.version, signed) === undefined,
    );
  });
  const invoices = await read("home-billing", async () => {
    const billing = await customerBilling(actor, now);
    return billing === undefined ? 0 : billing.invoices.filter((invoice) => invoice.issued).length;
  });

  const unsigned = forms.ok ? forms.value : [];
  const toLookAt = invoices.ok ? invoices.value : 0;
  if (forms.ok && invoices.ok && unsigned.length === 0 && toLookAt === 0) return null;

  return (
    <section
      aria-labelledby="waiting-for-you"
      className="flex flex-col gap-1 rounded-density border border-rule bg-panel p-density"
    >
      <h2 id="waiting-for-you" className="font-heading text-xl font-semibold text-ink">
        Waiting for you
      </h2>
      <ul className="flex flex-col divide-y divide-rule">
        {unsigned.map((template) => (
          <li key={template.id}>
            <Link href={`/account/forms/${template.id}`} className={ROW}>
              Sign the {template.title.toLowerCase()}
            </Link>
          </li>
        ))}
        {toLookAt === 0 ? null : (
          <li>
            <Link href="/account/invoices" className={ROW}>
              {toLookAt} {toLookAt === 1 ? "invoice" : "invoices"} to look at
            </Link>
          </li>
        )}
      </ul>
      {forms.ok && invoices.ok ? null : (
        <p className="text-sm text-muted">
          Could not check your paperwork just now. Try again in a minute.
        </p>
      )}
    </section>
  );
}

/** A link to the show-calf page, for a customer with a calf on the GLXY program. */
export async function ShowCalvesLink({ actor }: { readonly actor: Actor }) {
  const calves = await read("home-shows", async () => (await ownerShowCalves(actor)).calves.length);
  if (!calves.ok || calves.value === 0) return null;

  return (
    <section
      aria-labelledby="show-calves-link"
      className="flex flex-col gap-1 rounded-density border border-rule bg-panel p-density"
    >
      <h2 id="show-calves-link" className="font-heading text-xl font-semibold text-ink">
        Show calves
      </h2>
      <Link href="/account/shows" className={ROW}>
        Progress, photos and the bill
      </Link>
    </section>
  );
}
