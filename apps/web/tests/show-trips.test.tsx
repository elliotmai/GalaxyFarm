import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { Animal, AnimalPaper, Property, Ulid } from "@galaxy-farm/core";
import type { ProgramEnrollment, ShowEntry } from "@galaxy-farm/module-business";

import { NeedsYou } from "../app/(admin)/admin/_components/needs-you.js";
import { showPapersNeed } from "../app/(admin)/admin/_components/show-papers-need.js";
import { showTripsShortOfPapers } from "../lib/show-trips.js";

/**
 * Shows in another state that are close enough to call the vet about, and the
 * one row they make on Today (SHOW-R7, SHOW-R23).
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const NOW = new Date(2026, 11, 11, 9);
const id = (kind: string, n: number) =>
  `01ARZ3NDEKTSV4RRFFQ69G5${kind}${String(n).padStart(2, "0")}` as Ulid;
const label = (animal: Pick<Animal, "name">) => animal.name ?? "Unnamed";
const day = (days: number) => new Date(2026, 11, 11 + days, 12);

const base = { propertyId: PROPERTY, createdAt: NOW, updatedAt: NOW };
const FARM = { ...base, id: PROPERTY, name: "Home Place", state: "TX" } as unknown as Property;

function calf(n: number, name: string, over: Partial<Animal> = {}): Animal {
  return {
    ...base,
    id: id("A", n),
    species: "cattle",
    name,
    sex: "female",
    status: "active",
    ownership: "customer",
    ...over,
  } as Animal;
}

function onProgram(n: number, over: Partial<ProgramEnrollment> = {}): ProgramEnrollment {
  return {
    ...base,
    id: id("E", n),
    animalId: id("A", n),
    active: true,
    ...over,
  } as ProgramEnrollment;
}

function show(n: number, over: Partial<ShowEntry> = {}): ShowEntry {
  return {
    ...base,
    id: id("S", n),
    enrollmentId: id("E", n),
    showName: "Tulsa State Fair",
    showDate: day(10),
    state: "OK",
    requestUsToShow: false,
    ...over,
  } as ShowEntry;
}

const paper: AnimalPaper = {
  id: id("P", 1),
  kind: "cvi",
  number: "TX-48211",
  issuedOn: day(-2),
  expiresOn: day(28),
};

function trips(over: Partial<Parameters<typeof showTripsShortOfPapers>[0]> = {}) {
  return showTripsShortOfPapers({
    shows: [show(1)],
    enrollments: [onProgram(1)],
    animals: [calf(1, "Juniper")],
    farm: FARM,
    now: NOW,
    ...over,
  });
}

describe("show trips short of papers", () => {
  it("finds a show in another state inside thirty days, with what she is short of", () => {
    const found = trips();
    expect(found).toHaveLength(1);
    expect(found[0]?.gaps.map((gap) => gap.what)).toEqual(["official_eartag", "cvi"]);
  });

  it("leaves out a show at home, one with no state, and a farm with no state", () => {
    expect(trips({ shows: [show(1, { state: "TX" })] })).toEqual([]);
    expect(trips({ shows: [show(1, { state: undefined })] })).toEqual([]);
    expect(trips({ farm: { ...FARM, state: undefined } as Property })).toEqual([]);
    expect(trips({ farm: undefined })).toEqual([]);
  });

  it("waits until the show is thirty days out, and drops it the day after", () => {
    expect(trips({ shows: [show(1, { showDate: day(31) })] })).toEqual([]);
    expect(trips({ shows: [show(1, { showDate: day(30) })] })).toHaveLength(1);
    expect(trips({ shows: [show(1, { showDate: day(0) })] })).toHaveLength(1);
    expect(trips({ shows: [show(1, { showDate: day(-1) })] })).toEqual([]);
  });

  it("leaves out a show with a result, a deleted one, and a calf that went home", () => {
    expect(trips({ shows: [show(1, { result: "3rd of 11" })] })).toEqual([]);
    expect(trips({ shows: [show(1, { deletedAt: NOW })] })).toEqual([]);
    expect(trips({ enrollments: [onProgram(1, { endedOn: day(-3) })] })).toEqual([]);
    expect(trips({ enrollments: [onProgram(1, { active: false })] })).toEqual([]);
  });

  it("is quiet once her eartag and her health paper are on file", () => {
    const ready = calf(1, "Juniper", {
      identifiers: [{ kind: "official_eartag", value: "840003123456789" }],
      papers: [paper],
    });
    expect(trips({ animals: [ready] })).toEqual([]);
  });

  it("follows the vet's list for the farm", () => {
    const tagged = calf(1, "Juniper", {
      identifiers: [{ kind: "official_eartag", value: "840003123456789" }],
      papers: [paper],
    });
    const found = trips({
      animals: [tagged],
      farm: { ...FARM, travelPapers: ["cvi", "tb_test"] } as Property,
    });
    expect(found[0]?.gaps.map((gap) => gap.what)).toEqual(["tb_test"]);
  });

  it("puts the nearest show first", () => {
    const found = trips({
      shows: [
        show(1, { showDate: day(20) }),
        show(2, { showDate: day(5), showName: "Ozark Classic" }),
      ],
      enrollments: [onProgram(1), onProgram(2)],
      animals: [calf(1, "Juniper"), calf(2, "Comet")],
    });
    expect(found.map((trip) => trip.animal.name)).toEqual(["Comet", "Juniper"]);
  });
});

describe("the show papers row on Today", () => {
  it("is not there when no trip is short", () => {
    expect(showPapersNeed([], label as never)).toBeUndefined();
  });

  it("names the one calf and show, says what is missing, and goes to her papers", () => {
    const need = showPapersNeed(trips(), label as never);
    if (need === undefined) throw new Error("no need");
    render(<NeedsYou needs={[need]} />);

    expect(screen.getByText("Juniper needs papers for Tulsa State Fair")).toBeTruthy();
    expect(
      screen.getByText(
        "Dec 21 in Oklahoma. No official eartag on file. No health paper (CVI) on file.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open her papers" }).getAttribute("href")).toBe(
      `/admin/cattle/${id("A", 1)}#papers`,
    );
  });

  it("counts several in one row and lists them, each a link to hers", async () => {
    const user = userEvent.setup();
    const need = showPapersNeed(
      trips({
        shows: [show(1), show(2, { showDate: day(5), showName: "Ozark Classic", state: "MO" })],
        enrollments: [onProgram(1), onProgram(2)],
        animals: [calf(1, "Juniper"), calf(2, "Comet")],
      }),
      label as never,
    );
    if (need === undefined) throw new Error("no need");
    render(<NeedsYou needs={[need]} />);

    expect(screen.getByText("2 show trips need papers")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "See which" }));
    const comet = screen.getByRole("link", { name: /Comet, Ozark Classic/ });
    expect(comet.getAttribute("href")).toBe(`/admin/cattle/${id("A", 2)}#papers`);
    expect(comet.textContent).toContain("Dec 16 in Missouri");
  });
});
