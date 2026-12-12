import { phoneParts } from "@galaxy-farm/core";

/**
 * How a phone number reads on screen, and what a Call or Text link carries.
 *
 * One helper for every customer card, so "555-0100" and "5550101" cannot both
 * show up on the farm. A US number reads "(555) 010-0100"; a seven-digit one
 * reads "555-0100"; anything else, and anything with words in it, is shown as
 * it was typed. The tel: and sms: links carry the number alone (`phoneParts`):
 * never an extension, and never the digits of a second number or of "after
 * 5pm" run on the end.
 */

/** The digits a phone dials for a box as it was typed; empty when it holds no number. */
export function phoneDigits(raw: string): string {
  return phoneParts(raw).dial.replace(/\D/g, "");
}

/** The number as a person reads it on a card. */
export function formatPhone(raw: string): string {
  const trimmed = raw.trim();
  const { dial, extension, plain } = phoneParts(trimmed);
  // Words in the box are the owner's own ("after 5pm"), and stay. So does a
  // number abroad, which has its own grouping.
  if (!plain || dial.startsWith("+")) return trimmed;
  let digits = phoneDigits(trimmed);
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  const tail = extension === undefined ? "" : ` ext. ${extension}`;
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}${tail}`;
  }
  if (digits.length === 7) return `${digits.slice(0, 3)}-${digits.slice(3)}${tail}`;
  return trimmed;
}

/** The href for a Call (`tel`) or Text (`sms`) link: what the phone can dial, and no more. */
export function phoneHref(scheme: "tel" | "sms", raw: string): string {
  return `${scheme}:${phoneParts(raw).dial}`;
}
