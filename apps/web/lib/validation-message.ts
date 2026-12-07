/**
 * What a user reads when a save fails validation.
 *
 * Schema messages are written for developers: "Not a valid ULID" is what
 * `ulidSchema` says when a record id arrives malformed, and it reached the
 * screen as-is. A malformed id is not something the user did, and the one
 * useful thing to tell them is to reload, so the raw message is swapped for a
 * sentence that says that. Anything not listed passes through unchanged, so a
 * message written for a person (the ones in the forms) is never rewritten.
 */

const HUMAN_MESSAGES: Readonly<Record<string, string>> = {
  "Not a valid ULID": "That record is not valid any more. Reload and try again.",
};

export function humanizeValidationMessage(message: string): string {
  return HUMAN_MESSAGES[message] ?? message;
}
