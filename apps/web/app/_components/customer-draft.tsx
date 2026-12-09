"use client";

import { Button, useToast } from "@galaxy-farm/ui";

import { draftAsText, mailtoHref, type CustomerDraftText } from "@/lib/customer-draft";

/**
 * A note to a customer, ready for Eli to send (Eli, 2026-12-07). It shows the
 * text and offers Copy, and Open mail when there is an address on file. It
 * sends nothing itself.
 */
export function CustomerDraftButtons({
  draft,
  email,
}: {
  readonly draft: CustomerDraftText;
  readonly email?: string | undefined;
}) {
  const { show } = useToast();
  const href = mailtoHref(email, draft);

  async function copy() {
    try {
      await navigator.clipboard.writeText(draftAsText(draft));
      show({ message: "Copied the note", tone: "success" });
    } catch {
      show({ message: "Could not copy. Select the text and copy it by hand.", tone: "danger" });
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-density border border-rule bg-panel p-3 text-sm text-ink">
        <p className="font-semibold">{draft.subject}</p>
        <p className="mt-2 whitespace-pre-wrap">{draft.body}</p>
      </div>
      <p className="text-sm text-muted">
        {href === undefined
          ? "No email on file. Copy the note and send it another way."
          : "Read it, then open it in your mail app to send. Nothing goes out until you do."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button className="min-h-target" onClick={() => void copy()}>
          Copy note
        </Button>
        {href === undefined ? null : (
          <a
            href={href}
            className="inline-flex min-h-target items-center rounded-density border border-rule px-3 text-action underline"
          >
            Open in mail
          </a>
        )}
      </div>
    </div>
  );
}
