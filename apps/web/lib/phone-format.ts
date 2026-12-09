/**
 * How a phone number reads on screen, and what a Call or Text link carries.
 *
 * One helper for every customer card, so "555-0100" and "5550101" cannot both
 * show up on the farm. A US number reads "(555) 010-0100"; a seven-digit one
 * reads "555-0100"; anything else is shown as it was typed. The tel: and sms:
 * links always carry digits only, as the phone expects.
 */

/** The digits of a number, and nothing else. */
export function phoneDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}

/** The number as a person reads it on a card. */
export function formatPhone(raw: string): string {
  const trimmed = raw.trim();
  let digits = phoneDigits(trimmed);
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return trimmed;
}

/** The href for a Call (`tel`) or Text (`sms`) link: digits only, so the phone can dial it. */
export function phoneHref(scheme: "tel" | "sms", raw: string): string {
  return `${scheme}:${phoneDigits(raw)}`;
}
