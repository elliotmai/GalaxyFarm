import { describe, expect, it } from "vitest";

import { contactPickerLabels, findDuplicateContacts, nameKey } from "../lib/contact-duplicates.js";

const people = [
  { id: "a", name: "Pat ZZ Test", phones: ["(555) 555-0199"] },
  { id: "b", name: "Sam Other", phones: ["555-0123 ext 4"] },
];
const view = (person: { name: string; phones: string[] }) => person;

describe("findDuplicateContacts", () => {
  it("matches the same name typed the other way round", () => {
    expect(findDuplicateContacts({ name: "ZZ Test, Pat", phones: [] }, people, view)).toEqual([
      people[0],
    ]);
    expect(nameKey("Test Pat")).toBe(nameKey("pat TEST"));
  });

  it("matches a phone number whatever its punctuation", () => {
    expect(
      findDuplicateContacts({ name: "Someone New", phones: ["5555550199"] }, people, view),
    ).toEqual([people[0]]);
  });

  it("does not treat a short number as a phone", () => {
    expect(findDuplicateContacts({ name: "New", phones: ["0123"] }, people, view)).toEqual([]);
  });

  it("finds nothing for a new name and number", () => {
    expect(
      findDuplicateContacts({ name: "Lee Brand", phones: ["555-7777"] }, people, view),
    ).toEqual([]);
  });
});

describe("contactPickerLabels", () => {
  const contact = (id: string, name: string, email?: string, phone?: string) => ({
    id,
    name,
    emails: email === undefined ? [] : [{ address: email }],
    phones: phone === undefined ? [] : [{ number: phone }],
  });

  it("tells two people with one name apart by a second detail", () => {
    const labels = contactPickerLabels([
      contact("a", "Pat ZZ Test", "pat@example.com"),
      contact("b", "Pat ZZ Test", undefined, "555-0199"),
      contact("c", "Sam Other"),
    ]);
    expect(labels.get("a")).toBe("Pat ZZ Test (pat@example.com)");
    expect(labels.get("b")).toBe("Pat ZZ Test (555-0199)");
    expect(labels.get("c")).toBe("Sam Other");
  });

  it("keeps a name on file once as it is, and a duplicate with nothing to tell it by", () => {
    const labels = contactPickerLabels([
      contact("a", "Pat ZZ Test"),
      contact("b", "pat zz test"),
      contact("c", "Lee Brand", "lee@example.com"),
    ]);
    expect(labels.get("a")).toBe("Pat ZZ Test");
    expect(labels.get("c")).toBe("Lee Brand");
  });
});
