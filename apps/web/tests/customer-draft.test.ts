import { describe, expect, it } from "vitest";

import {
  askReplyDraft,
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

  it("drafts the request reply with what was asked, the service and the next step", () => {
    const reply = requestReceivedDraft({
      ownerName: "Sam Lee",
      asked: "Breeding, about 4 head.",
      startsOn: "Mar 3",
      service: "Everything here",
    });
    expect(reply.subject).toBe("We have your request");
    expect(reply.body).toContain("Hi Sam,");
    expect(reply.body).toContain("Here is what we have: Breeding, about 4 head.");
    expect(reply.body).toContain("You would like to start Mar 3.");
    expect(reply.body).toContain("Service: Everything here.");
    expect(reply.body).toContain("Next, we will call you to go over the dates and the next group.");
    expect(reply.body).toContain("(/account)");
  });

  it("leaves out the start and service lines when the ask has none", () => {
    const reply = requestReceivedDraft({ ownerName: "Sam", asked: "Boarding, about 2 head" });
    expect(reply.body).not.toContain("You would like to start");
    expect(reply.body).not.toContain("Service:");
  });

  it("drafts the reply to an ask, naming the service only for breeding", () => {
    const breeding = askReplyDraft({
      ownerName: "Sam Lee",
      kind: "breeding",
      headCount: 3,
      service: "own_cidr",
      waiting: false,
    });
    expect(breeding.body).toContain("Breeding, about 3 head.");
    expect(breeding.body).toContain("Service: You put the CIDRs in yourself.");
    expect(breeding.body).toContain("Next, we will confirm the dates and the group with you");
    const boarding = askReplyDraft({
      ownerName: "Sam Lee",
      kind: "boarding",
      headCount: 2,
      waiting: true,
    });
    expect(boarding.body).not.toContain("Service:");
    expect(boarding.body).toContain("Next, we will call you");
  });

  it("drafts the invoice note with the total and one line per charge, never naming QuickBooks", () => {
    const invoice = invoiceDraftedDraft({
      ownerName: "Sam Lee",
      total: "$480.00",
      lines: [
        { item: "Breeding", description: "Tag 12", quantity: 4, amount: "$400.00" },
        { item: "Semen storage", quantity: 1, amount: "$80.00" },
      ],
    });
    expect(invoice.subject).toBe("Your invoice is ready");
    expect(invoice.body).toContain("Your invoice is ready. It comes to $480.00.");
    expect(invoice.body).toContain("- Breeding x 4 (Tag 12): $400.00");
    expect(invoice.body).toContain("- Semen storage: $80.00");
    expect(invoice.body).toContain("(/account/invoices)");
    expect(invoice.body).not.toMatch(/quickbooks/i);
  });

  it("leaves the line summary out of an invoice note with no lines", () => {
    const invoice = invoiceDraftedDraft({ ownerName: "Sam", total: "$0.00", lines: [] });
    expect(invoice.body).not.toContain("It covers:");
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
