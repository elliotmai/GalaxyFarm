"use client";

import { useEffect, useState } from "react";

import { Callout, EmptyState } from "@galaxy-farm/ui";
import { formTemplate } from "@galaxy-farm/module-business";

import type { StoredForm } from "@/lib/forms-store";

import { customerSignedForms } from "../_actions";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * The forms this customer has signed, read only. A signed record is never
 * edited or deleted here: a new version is signed by the customer on their
 * own account.
 */

const dayWords = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

export function CustomerForms({ contactId }: { readonly contactId: string }) {
  const [forms, setForms] = useState<readonly StoredForm[] | undefined>();
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    let live = true;
    void customerSignedForms(contactId).then((result) => {
      if (!live) return;
      if (result.ok) setForms(result.forms);
      else setError(result.error);
    });
    return () => {
      live = false;
    };
  }, [contactId]);

  if (error !== undefined) {
    return (
      <Callout tone="danger" title="Could not load their forms">
        {error}
      </Callout>
    );
  }
  if (forms === undefined) return <RecordsWait label="Loading forms…" />;
  if (forms.length === 0) {
    return (
      <EmptyState
        title="Nothing signed yet"
        detail="Forms they sign on their account show here with the date and their name."
      />
    );
  }

  return (
    <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
      {forms.map((form) => {
        const title = formTemplate(form.formId)?.title ?? form.formId;
        return (
          <li key={form.id} className="flex flex-col gap-1 px-4 py-3">
            <span className="font-semibold text-ink">
              {title}, version {form.formVersion}
            </span>
            <span className="text-sm text-muted">
              Signed as {form.signedName} on {dayWords(form.signedAt)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
