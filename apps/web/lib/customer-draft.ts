/**
 * A note to a customer, written for Eli to send (Eli, 2026-12-07). Nothing in
 * the app sends one by itself: a draft is built here, shown, and handed to
 * the mail app (or copied) for him to send. Pure: the screen gives the facts.
 */

export interface CustomerDraftText {
  readonly subject: string;
  readonly body: string;
}

/** A mailto: link carrying the draft, or undefined when there is no address on file. */
export function mailtoHref(
  email: string | undefined,
  draft: CustomerDraftText,
): string | undefined {
  const to = email?.trim() ?? "";
  if (to === "") return undefined;
  return `mailto:${to}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;
}

/** The text of the draft as one block, for copying. */
export function draftAsText(draft: CustomerDraftText): string {
  return `Subject: ${draft.subject}\n\n${draft.body}`;
}

function firstName(name: string): string {
  const word = name.trim().split(/\s+/)[0] ?? "";
  return word === "" ? "there" : word;
}

/**
 * "Your cattle are ready to go home". `cows` are the labels to show, already
 * without the owner's name in front (decision 68): the owner reads their own
 * cows by their tag.
 */
export function pickupReadyDraft(input: {
  readonly ownerName: string;
  readonly cows: readonly string[];
  readonly pickUpOn?: string | undefined;
}): CustomerDraftText {
  const cows = input.cows.length === 0 ? "your cattle" : input.cows.join(", ");
  const when = input.pickUpOn === undefined ? "" : ` on ${input.pickUpOn}`;
  return {
    subject: "Pick-up for your cattle",
    body: [
      `Hi ${firstName(input.ownerName)},`,
      "",
      `${cows} ${input.cows.length === 1 ? "is" : "are"} ready to go home${when}. Let us know what time suits you.`,
      "",
      "You can see your cattle, their notes and the bill on your account page (/account).",
      "",
      "Thanks,",
      "Galaxy Farm",
    ].join("\n"),
  };
}

/** "We have your request". Sent once Eli has read it, not on the day it came in. */
export function requestReceivedDraft(input: {
  readonly ownerName: string;
  readonly summary: string;
}): CustomerDraftText {
  return {
    subject: "We have your request",
    body: [
      `Hi ${firstName(input.ownerName)},`,
      "",
      `Thanks for your request: ${input.summary.trim() === "" ? "we have it" : input.summary.trim()}.`,
      "We will get back to you about the next group and the dates. You can follow it on your account page (/account).",
      "",
      "Thanks,",
      "Galaxy Farm",
    ].join("\n"),
  };
}

/** "Your invoice is drafted". The amount is what the draft says, nothing more. */
export function invoiceDraftedDraft(input: {
  readonly ownerName: string;
  readonly total: string;
  readonly period: string;
}): CustomerDraftText {
  return {
    subject: `Your invoice for ${input.period}`,
    body: [
      `Hi ${firstName(input.ownerName)},`,
      "",
      `Your invoice for ${input.period} comes to ${input.total}. It is on your account page (/account), with each line.`,
      "",
      "Thanks,",
      "Galaxy Farm",
    ].join("\n"),
  };
}
