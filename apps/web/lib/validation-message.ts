/**
 * What a user reads when a save fails validation.
 *
 * Schema messages are written for developers. Two kinds reach the screen:
 *
 * - Hand-written ones that name a problem nobody on the farm can see, like
 *   "Not a valid ULID" from `ulidSchema` when a record id arrives malformed.
 *   A malformed id is not something the user did, and the one useful thing to
 *   tell them is to reload, so the raw message becomes a sentence that says so.
 * - Zod's own defaults for a schema that never set a message, like
 *   "String must contain at most 80 character(s)" or "Expected number, received
 *   string". These are rewritten into what the person should do next.
 *
 * Anything not listed passes through unchanged, so a message already written
 * for a person (the ones in the forms) is never rewritten.
 */

const RECORD_NOT_VALID =
  "That record looks damaged. Refresh the page and try again. If it still fails, contact support.";

const HUMAN_MESSAGES: Readonly<Record<string, string>> = {
  "Not a valid ULID": RECORD_NOT_VALID,
};

const NUMBER = String.raw`(-?\d+(?:\.\d+)?)`;

/** Zod's stock messages, in the order they are tried. */
const ZOD_DEFAULTS: ReadonlyArray<readonly [RegExp, (...groups: string[]) => string]> = [
  [/^Required$/, () => "Fill in this field."],
  [/^String must contain at least 1 character\(s\)$/, () => "Fill in this field."],
  [/^String must contain at least (\d+) character\(s\)$/, (n) => `Use at least ${n} characters.`],
  [/^String must contain at most (\d+) character\(s\)$/, (n) => `Use ${n} characters or fewer.`],
  [new RegExp(`^Number must be greater than or equal to ${NUMBER}$`), (n) => `Enter ${n} or more.`],
  [new RegExp(`^Number must be greater than ${NUMBER}$`), (n) => `Enter a number above ${n}.`],
  [new RegExp(`^Number must be less than or equal to ${NUMBER}$`), (n) => `Enter ${n} or less.`],
  [new RegExp(`^Number must be less than ${NUMBER}$`), (n) => `Enter a number below ${n}.`],
  [/^Expected integer, received float$/, () => "Enter a whole number."],
  [/^Expected number, received \w+$/, () => "Enter a number."],
  [/^Array must contain at least (\d+) element\(s\)$/, (n) => `Add at least ${n}.`],
  [/^Array must contain at most (\d+) element\(s\)$/, (n) => `Add no more than ${n}.`],
  [/^Invalid date$/, () => "Enter a valid date."],
  [/^Invalid email$/, () => "Enter an email address, like name@example.com."],
  [/^Invalid url$/, () => "Enter a full web address, starting with https://."],
  [/^Invalid (uuid|cuid|cuid2|ulid)$/, () => RECORD_NOT_VALID],
  [/^Invalid enum value\. Expected .+$/, () => "Pick one of the options."],
  [/^Invalid literal value, expected .+$/, () => "Pick one of the options."],
  [/^Invalid input$/, () => "That is not valid."],
  [/^Expected (boolean|string|array|object|date), received \w+$/, () => "That is not valid."],
];

export function humanizeValidationMessage(message: string): string {
  const exact = HUMAN_MESSAGES[message];
  if (exact !== undefined) return exact;

  for (const [pattern, say] of ZOD_DEFAULTS) {
    const match = pattern.exec(message);
    if (match !== null) return say(...match.slice(1).map((group) => group ?? ""));
  }

  return message;
}
