/**
 * A note to a customer, written for Eli to send (Eli, 2026-12-07). Nothing in
 * the app sends one by itself: a draft is built here, shown, and handed to
 * the mail app (or copied) for him to send. Pure: the screen gives the facts.
 */

import {
  type GroupService,
  SERVICE_LABELS,
  type ServiceKind,
} from "@/lib/service-requests";

/**
 * The service as the farm says it to the customer: "you" is them and "we" is
 * the farm. The staff screens' own labels say "They do CIDRs", which in a
 * note to the customer points at nobody (audit H3).
 */
const SERVICE_TO_CUSTOMER: Readonly<Record<GroupService, string>> = {
  full: "We do everything here",
  own_cidr: "You put the CIDRs in yourself",
  own_cidr_lutalyse: "You do the CIDRs and Lutalyse yourself",
  on_site: "We breed them at your place",
};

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

/**
 * "We have your request": the reply to a new ask, sent once Eli has read it
 * and got in touch. It confirms what was asked, the service chosen (breeding
 * asks only) and the next step. Every phrase is passed in already in words.
 */
export function requestReceivedDraft(input: {
  readonly ownerName: string;
  /** What they asked for, e.g. "Breeding, about 4 head". */
  readonly asked: string;
  /** When they would like to start, e.g. "Mar 3", when they gave a day. */
  readonly startsOn?: string | undefined;
  /** The service chosen for a breeding ask, e.g. "Everything here". */
  readonly service?: string | undefined;
  /** The next step, as a sentence. Defaults to a call about dates and the group. */
  readonly nextStep?: string | undefined;
}): CustomerDraftText {
  const asked = input.asked.trim().replace(/\.$/, "");
  const next =
    input.nextStep?.trim() || "Next, we will call you to go over the dates and the next group";
  const lines = [
    `Hi ${firstName(input.ownerName)},`,
    "",
    `Thanks for your request. Here is what we have: ${asked}.`,
    ...(input.startsOn === undefined || input.startsOn.trim() === ""
      ? []
      : [`You would like to start ${input.startsOn.trim()}.`]),
    ...(input.service === undefined || input.service.trim() === ""
      ? []
      : [`Service: ${input.service.trim()}.`]),
    "",
    `${next.replace(/\.$/, "")}. You can follow it on your account page (/account).`,
    "",
    "Thanks,",
    "Galaxy Farm",
  ];
  return { subject: "We have your request", body: lines.join("\n") };
}

/**
 * The reply to an open ask, from the facts the screens hold. `startsOn` is the
 * start day already in words. A breeding ask names its service; `waiting`
 * is an ask the farm has not yet been in touch about.
 */
export function askReplyDraft(input: {
  readonly ownerName: string;
  readonly kind: ServiceKind;
  readonly headCount: number;
  readonly startsOn?: string | undefined;
  readonly service?: GroupService | undefined;
  readonly waiting: boolean;
}): CustomerDraftText {
  return requestReceivedDraft({
    ownerName: input.ownerName,
    asked: `${SERVICE_LABELS[input.kind]}, about ${input.headCount} head`,
    startsOn: input.startsOn,
    service: input.kind === "breeding" ? SERVICE_TO_CUSTOMER[input.service ?? "full"] : undefined,
    nextStep: input.waiting ? undefined : "Next, we will confirm the dates and the group with you",
  });
}

/** One line of an invoice as the customer reads it: "Breeding x 4 (Haney blue tag 12): $480.00". */
export interface InvoiceSummaryLine {
  readonly item: string;
  readonly description?: string | undefined;
  readonly quantity: number;
  /** The line's amount, already formatted, e.g. "$480.00". */
  readonly amount: string;
}

/**
 * "Your invoice is ready": the total and a line summary, for Eli to send.
 * Customers read their invoices on the account page; nothing here names any
 * outside bookkeeping system.
 */
export function invoiceDraftedDraft(input: {
  readonly ownerName: string;
  /** The total, already formatted, e.g. "$480.00". */
  readonly total: string;
  readonly lines: readonly InvoiceSummaryLine[];
}): CustomerDraftText {
  const summary = input.lines.map((line) => {
    const qty = line.quantity > 1 ? ` x ${line.quantity}` : "";
    const detail = line.description?.trim() ? ` (${line.description.trim()})` : "";
    return `- ${line.item}${qty}${detail}: ${line.amount}`;
  });
  return {
    subject: "Your invoice is ready",
    body: [
      `Hi ${firstName(input.ownerName)},`,
      "",
      `Your invoice is ready. It comes to ${input.total}.`,
      ...(summary.length === 0 ? [] : ["", "It covers:", ...summary]),
      "",
      "You can see it with each line on your invoices page (/account/invoices).",
      "",
      "Thanks,",
      "Galaxy Farm",
    ].join("\n"),
  };
}

/**
 * "A calf is born": the customer's cow has calved and the calf is on the farm.
 * Facts only, in words the form already has. The calf is named by its tag, or
 * by its color when it has none yet.
 */
export function calfBornDraft(input: {
  readonly ownerName: string;
  /** The cow, as the farm names her. */
  readonly damName: string;
  /** The day she calved, already in words, e.g. "Mar 3, 2027". */
  readonly bornOn: string;
  /** The calf, as it is named on the farm, e.g. "Green 76" or "black, no tag yet". */
  readonly calfName: string;
  readonly sex?: "bull" | "heifer" | undefined;
}): CustomerDraftText {
  const kind = input.sex === "bull" ? "bull calf" : input.sex === "heifer" ? "heifer calf" : "calf";
  return {
    subject: `Calf born: ${input.damName}`,
    body: [
      `Hi ${firstName(input.ownerName)},`,
      "",
      `${input.damName} calved on ${input.bornOn}. Her ${kind} is ${input.calfName}.`,
      "",
      "You can see the calf with her on your account page (/account/animals).",
      "",
      "Thanks,",
      "Galaxy Farm",
    ].join("\n"),
  };
}
