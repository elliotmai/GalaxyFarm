import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Callout } from "@galaxy-farm/ui";
import { formTemplate, signatureFor } from "@galaxy-farm/module-business";

import { formatDay } from "@/app/(account)/account/_components/portal";
import { customerContact, signedForms } from "@/app/(account)/account/forms/_data";
import { currentActor } from "@/lib/auth";
import { DEFAULT_TIMEZONE } from "@/lib/board-api";

import { SignForm } from "./_components/sign-form";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ form: string }> }) {
  const { form } = await params;
  return { title: formTemplate(form)?.title ?? "Form" };
}

/**
 * One form: read it, tick it and sign it. Once signed for this version, it
 * shows what was signed and when. An unknown form id is a 404, never a guess.
 */
export default async function AccountFormPage({
  params,
}: {
  readonly params: Promise<{ form: string }>;
}) {
  const { form } = await params;
  const template = formTemplate(form);
  if (template === undefined) notFound();

  const actor = await currentActor();
  if (actor === undefined) redirect(`/login?next=/account/forms/${encodeURIComponent(form)}`);

  const who = await customerContact(actor);
  const signed =
    who === undefined
      ? undefined
      : signatureFor(template.id, template.version, await signedForms(who));

  return (
    <>
      <header className="flex flex-col gap-1">
        <Link
          href="/account/forms"
          className="inline-flex min-h-target w-fit items-center text-sm font-semibold text-action"
        >
          Back to forms
        </Link>
        <h1 className="text-ink">{template.title}</h1>
        <p className="text-density text-muted">
          Version {template.version}. {template.intro}
        </p>
      </header>

      {who === undefined ? (
        <Callout tone="action" title="The farm is setting up your account">
          You can sign forms once the farm has matched your account to your cattle.
        </Callout>
      ) : signed !== undefined ? (
        <section className="flex max-w-[70ch] flex-col gap-4 rounded-density border border-rule bg-panel p-density">
          <h2 className="font-heading text-xl font-semibold text-ink">You signed this form</h2>
          <p className="text-density text-ink">
            Signed {formatDay(signed.signedAt, DEFAULT_TIMEZONE)} as{" "}
            <span className="font-semibold">{signed.signedName}</span>, version {signed.formVersion}
            .
          </p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5 text-density text-ink">
            {template.statements.map((statement) => (
              <li key={statement.key}>{statement.text}</li>
            ))}
          </ul>
        </section>
      ) : (
        <SignForm template={template} />
      )}
    </>
  );
}
