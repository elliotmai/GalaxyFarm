import { describe, expect, it } from "vitest";

import {
  draftAsText,
  invoiceDraftedDraft,
  mailtoHref,
  pickupReadyDraft,
  requestReceivedDraft,
} from "@/lib/customer-draft";

/**
 * Customer notes are drafts only (Eli, 2026-12-07): the text is built here and
 * Eli sends it. These pin the wording rules: cows without the owner's name in
 * front, the portal link as /account, and mail links only with an address.
 */
describe("customer drafts", () => {
  it("drafts a pick-up note with the cows by their own labels, not the owner's name", () => {
    const draft = pickupReadyDraft({
      ownerName: "Jane Waller",
      cows: ["Green 75", "Blue 12"],
      pickUpOn: "Dec 14",
    });
    expect(draft.subject).toBe("Pick-up for your cattle");
    expect(draft.body).toContain("Hi Jane,");
    expect(draft.body).toContain("Green 75, Blue 12 are ready to go home on Dec 14.");
    expect(draft.body).toContain("(/account)");
    expect(draft.body).not.toContain("Waller 75");
  });

  it("uses the singular verb for one cow and a plain fallback with none", () => {
    expect(pickupReadyDraft({ ownerName: "Jo", cows: ["Red 3"] }).body).toContain(
      "Red 3 is ready to go home.",
    );
    expect(pickupReadyDraft({ ownerName: "Jo", cows: [] }).body).toContain("your cattle are ready");
  });

  it("drafts the request reply and the invoice note", () => {
    expect(requestReceivedDraft({ ownerName: "Sam Lee", summary: "" }).body).toContain(
      "Thanks for your request: we have it.",
    );
    const invoice = invoiceDraftedDraft({
      ownerName: "Sam Lee",
      total: "$480.00",
      period: "November",
    });
    expect(invoice.subject).toBe("Your invoice for November");
    expect(invoice.body).toContain("comes to $480.00");
  });

  it("opens mail only with an address on file, encoding the subject and body", () => {
    const draft = { subject: "Hi & bye", body: "a b\nc" };
    expect(mailtoHref(undefined, draft)).toBeUndefined();
    expect(mailtoHref("  ", draft)).toBeUndefined();
    expect(mailtoHref("jane@example.com", draft)).toBe(
      "mailto:jane@example.com?subject=Hi%20%26%20bye&body=a%20b%0Ac",
    );
  });

  it("copies the subject above the body", () => {
    expect(draftAsText({ subject: "S", body: "B" })).toBe("Subject: S\n\nB");
  });
});
