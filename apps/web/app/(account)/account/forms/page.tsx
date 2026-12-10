import Link from "next/link";
import { redirect } from "next/navigation";

import { Callout, StatusChip, buttonClass } from "@galaxy-farm/ui";
import { FORM_TEMPLATES, signatureFor, type FormTemplate } from "@galaxy-farm/module-business";

import { formatDay } from "@/app/(account)/account/_components/portal";
import { customerContact, signedForms } from "@/app/(account)/account/forms/_data";
import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { currentActor } from "@/lib/auth";
import type { StoredForm } from "@/lib/forms-store";

export const metadata = { title: "Forms" };
export const dynamic = "force-dynamic";

/**
 * The forms the farm asks you to sign, each with where it stands: not signed
 * yet, or signed on a day, for a given version. A new version of a form shows
 * as not signed until it is signed again.
 */
function FormCard({
  template,
  signed,
}: {
  readonly template: FormTemplate;
  readonly signed: StoredForm | undefined;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-density border border-rule bg-panel p-density">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-heading text-xl font-semibold text-ink">{template.title}</h2>
        {signed === undefined ? (
          <StatusChip kind="info" label="Not signed yet" />
        ) : (
          <StatusChip kind="done" label="Signed" />
        )}
      </div>
      <p className="text-sm text-muted">
        {signed === undefined
          ? `Version ${template.version}. ${template.intro}`
          : `Signed ${formatDay(signed.signedAt, DEFAULT_TIMEZONE)} as ${signed.signedName}, version ${signed.formVersion}.`}
      </p>
      <div>
        <Link
          href={`/account/forms/${template.id}`}
          className={buttonClass(signed === undefined ? "primary" : "secondary")}
        >
          {signed === undefined ? "Read and sign" : "View what you signed"}
        </Link>
      </div>
    </li>
  );
}

export default async function AccountFormsPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/account/forms");

  const who = await customerContact(actor);
  let forms: StoredForm[] = [];
  let unavailable = false;
  if (who !== undefined) {
    try {
      forms = await signedForms(who);
    } catch (error) {
      console.error("[account:forms]", error);
      unavailable = true;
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
        <h1 className="text-ink">Forms</h1>
        <p className="text-density text-muted">The forms the farm asks you to sign.</p>
      </header>

      {unavailable ? (
        <Callout tone="danger" title="Could not load your forms">
          Try again in a minute.
        </Callout>
      ) : who === undefined ? (
        <Callout tone="action" title="The farm is setting up your account">
          You can sign forms once the farm has matched your account to your cattle.
        </Callout>
      ) : (
        <ul className="flex flex-col gap-4">
          {FORM_TEMPLATES.map((template) => (
            <FormCard
              key={template.id}
              template={template}
              signed={signatureFor(template.id, template.version, forms)}
            />
          ))}
        </ul>
      )}
    </>
  );
}
