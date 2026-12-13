import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Contact, Ulid } from "@galaxy-farm/core";

/**
 * Log > Move, for a mix of owners (decision 68): the "For …" line names our
 * cow by Name Tag and a customer's cow by her owner's last name. It printed
 * "Brahman" and "106J" for customers' cows before.
 */

const stored = vi.hoisted(() => ({ current: {} as Record<string, readonly unknown[]> }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({ create: async () => ({ ok: true, value: {} }) }),
}));

const { MoveDetails } = await import("../app/(admin)/admin/log/_components/move-details.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const WALLER = "01ARZ3NDEKTSV4RRFFQ69G5CW1" as Ulid;

const OURS = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5A01",
  propertyId: PROPERTY,
  species: "cattle",
  sex: "female",
  status: "active",
  ownership: "own",
  name: "Andromeda",
  tagNumber: "6001A",
  safetyLevel: 1,
} as unknown as Animal;

const CUSTOMER = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5A02",
  propertyId: PROPERTY,
  species: "cattle",
  sex: "female",
  status: "boarding",
  ownership: "client",
  ownerId: WALLER,
  tagNumber: "52",
  safetyLevel: 1,
} as unknown as Animal;

const OWNER = {
  id: WALLER,
  propertyId: PROPERTY,
  name: "Bob Waller",
  firstName: "Bob",
  lastName: "Waller",
} as unknown as Contact;

describe("Log > Move: who is moved, for a mix of owners", () => {
  beforeEach(() => {
    stored.current = { animals: [OURS, CUSTOMER], contacts: [OWNER] };
  });

  it("names a customer's cow by her owner, and ours by name and tag", () => {
    render(
      <MoveDetails
        propertyId={PROPERTY}
        actorId={ACTOR}
        kind="move"
        onKind={() => {}}
        animals={[OURS, CUSTOMER]}
        onSaved={() => {}}
      />,
    );

    expect(screen.getByText("For Andromeda 6001A, Waller 52")).toBeInTheDocument();
  });
});
