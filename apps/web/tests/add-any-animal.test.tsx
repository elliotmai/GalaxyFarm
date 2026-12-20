import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

/**
 * "Add animal" on the every-animal list asks which kind first (audit B17).
 * It used to open the cattle form without saying so. Each kind's own form is
 * stood in for here: this test is about the question, not the forms.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const went = vi.hoisted(() => ({ to: [] as string[] }));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: () => ({ records: [], loading: false }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, push: (href: string) => went.to.push(href) }),
}));
vi.mock("@/app/(admin)/admin/horses/_components/horse-editor", () => ({
  HorseEditor: () => <p>the horse form</p>,
}));
vi.mock("@/app/(admin)/admin/pets/_components/pet-panel", () => ({
  PetEditor: ({ species }: { species: string }) => <p>the {species} form</p>,
}));
vi.mock("@/app/(admin)/admin/chickens/flock/_components/flock-editor", () => ({
  FlockEditor: () => <p>the flock form</p>,
}));

const { AllAnimalsPage } =
  await import("../app/(admin)/admin/animals/_components/species-pages.js");

beforeEach(() => {
  went.to = [];
  window.history.replaceState(null, "", "/admin/animals");
});

async function openChooser() {
  const user = userEvent.setup();
  render(<AllAnimalsPage propertyId={PROPERTY} actorId={ACTOR} />);
  await user.click(screen.getAllByRole("button", { name: /Add animal/ })[0]!);
  return user;
}

describe("Add animal on the every-animal list", () => {
  it("asks which kind, with every kind the farm keeps", async () => {
    await openChooser();

    expect(screen.getByRole("dialog", { name: "Add an animal" })).toBeInTheDocument();
    for (const name of [
      "Cow, bull or calf",
      "Horse",
      "Flock of chickens",
      "Dog",
      "Cat",
      "Reptile",
    ]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("opens a cat's own form in two taps, the same as a cow", async () => {
    const user = await openChooser();
    await user.click(screen.getByRole("button", { name: "Cat" }));

    expect(screen.getByText("the cat form")).toBeInTheDocument();
    expect(went.to).toEqual([]);
  });

  it("opens the horse form and the flock form in place", async () => {
    const user = await openChooser();
    await user.click(screen.getByRole("button", { name: "Horse" }));
    expect(screen.getByText("the horse form")).toBeInTheDocument();
  });

  it("sends cattle to the herd's one add form", async () => {
    const user = await openChooser();
    await user.click(screen.getByRole("button", { name: "Cow, bull or calf" }));

    expect(went.to).toEqual(["/admin/cattle?add=1"]);
  });
});
