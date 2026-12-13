import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";
import { toDateInput } from "@/lib/date-input";
import type { Animal, AnimalPaper, Ulid } from "@galaxy-farm/core";

/**
 * The papers she travels on, on her page (CATTLE-R9, CATTLE-R31, SHOW-R7):
 * what is on file and whether it has run out, and the add, change and
 * take-off, which asks first.
 */

const stored = vi.hoisted(() => ({
  updates: [] as Record<string, unknown>[],
  refuse: undefined as { path: (string | number)[]; message: string } | undefined,
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    update: async (_id: string, patch: Record<string, unknown>) => {
      if (stored.refuse !== undefined) {
        return { ok: false, error: { kind: "validation", issues: [stored.refuse] } };
      }
      stored.updates.push(patch);
      return { ok: true, value: patch };
    },
  }),
}));

const { HealthPapersSection } =
  await import("../app/(admin)/admin/cattle/[id]/_components/health-papers-section.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

function juniper(papers?: readonly AnimalPaper[]): Animal {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5A01" as Ulid,
    propertyId: PROPERTY,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
    species: "cattle",
    name: "Juniper",
    sex: "female",
    dobIsEstimate: false,
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    ...(papers === undefined ? {} : { papers }),
  } as Animal;
}

/** Days from today at noon, so "good through" and "ran out" hold whenever this runs. */
function inDays(days: number): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 12);
}

function cvi(over: Partial<AnimalPaper> = {}): AnimalPaper {
  return {
    id: "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid,
    kind: "cvi",
    number: "TX-48211",
    issuedOn: inDays(-5),
    expiresOn: inDays(25),
    ...over,
  };
}

function view(animal: Animal) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <HealthPapersSection animal={animal} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  stored.updates = [];
  stored.refuse = undefined;
});

describe("health papers on her page", () => {
  it("says none are recorded", () => {
    view(juniper());
    expect(screen.getByText("No health papers recorded.")).toBeTruthy();
  });

  it("shows a paper with its number, how long it is good for, the state and the vet", () => {
    view(juniper([cvi({ toState: "OK", vet: "Dr. Reyes" })]));

    expect(screen.getByText("TX-48211")).toBeTruthy();
    expect(screen.getByText(/^Dated .*, good through /)).toBeTruthy();
    expect(screen.getByText("For Oklahoma, Dr. Reyes")).toBeTruthy();
  });

  it("says a paper has run out once its last day is past", () => {
    view(juniper([cvi({ issuedOn: inDays(-60), expiresOn: inDays(-30) })]));
    expect(screen.getByText(/^Dated .*, ran out /)).toBeTruthy();
  });

  it("gives a health paper saved with no last day its thirty days", () => {
    view(juniper([cvi({ issuedOn: inDays(-45), expiresOn: undefined })]));
    expect(screen.getByText(/^Dated .*, ran out /)).toBeTruthy();
  });

  it("adds a health paper, good for thirty days from the day it was written", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add a paper" }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/^Certificate number/), "TX-48211");
    const dated = within(panel).getByLabelText(/^Dated/);
    await user.clear(dated);
    await user.type(dated, "2026-12-01");
    expect((within(panel).getByLabelText(/^Good through/) as HTMLInputElement).value).toBe(
      "2026-12-31",
    );
    await user.type(within(panel).getByLabelText(/^Vet/), "Dr. Reyes");
    await user.selectOptions(within(panel).getByLabelText(/^Written for/), "OK");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const written = stored.updates[0]?.["papers"] as AnimalPaper[];
    expect(written).toHaveLength(1);
    expect(written[0]).toMatchObject({
      kind: "cvi",
      number: "TX-48211",
      vet: "Dr. Reyes",
      toState: "OK",
    });
    expect(toDateInput(written[0]?.issuedOn)).toBe("2026-12-01");
    expect(toDateInput(written[0]?.expiresOn)).toBe("2026-12-31");
    expect(written[0]?.id).toMatch(/^[0-9A-Z]{26}$/);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps a day somebody typed for the last day, whatever the day it was written", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add a paper" }));
    const panel = screen.getByRole("dialog");
    await user.type(within(panel).getByLabelText(/^Certificate number/), "TX-1");
    const through = within(panel).getByLabelText(/^Good through/);
    await user.clear(through);
    await user.type(through, "2026-12-10");
    const dated = within(panel).getByLabelText(/^Dated/);
    await user.clear(dated);
    await user.type(dated, "2026-12-01");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const written = stored.updates[0]?.["papers"] as AnimalPaper[];
    expect(toDateInput(written[0]?.expiresOn)).toBe("2026-12-10");
  });

  it("adds a test with no number and no end", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add a paper" }));
    const panel = screen.getByRole("dialog");
    await user.selectOptions(within(panel).getByLabelText(/^Which/), "tb_test");
    expect((within(panel).getByLabelText(/^Good through/) as HTMLInputElement).value).toBe("");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const written = stored.updates[0]?.["papers"] as AnimalPaper[];
    expect(written[0]?.kind).toBe("tb_test");
    expect("number" in (written[0] ?? {})).toBe(false);
    expect("expiresOn" in (written[0] ?? {})).toBe(false);
  });

  it("does not save a health paper with no certificate number", async () => {
    const user = userEvent.setup();
    view(juniper());

    await user.click(screen.getByRole("button", { name: "Add a paper" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));

    expect(stored.updates).toEqual([]);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("says a refusal on the field it is about", async () => {
    const user = userEvent.setup();
    stored.refuse = {
      path: ["papers", 0, "expiresOn"],
      message: "It cannot run out before the day it was written",
    };
    view(juniper([cvi()]));

    await user.click(screen.getByRole("button", { name: /^Edit Health paper \(CVI\) TX-48211/ }));
    const panel = screen.getByRole("dialog");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const through = within(panel).getByLabelText(/^Good through/);
    await waitFor(() => expect(through.getAttribute("aria-invalid")).toBe("true"));
    expect(within(panel).getByText("It cannot run out before the day it was written")).toBeTruthy();
  });

  it("changes the paper that is there, keeping the others", async () => {
    const user = userEvent.setup();
    const test = cvi({
      id: "01ARZ3NDEKTSV4RRFFQ69G5P02" as Ulid,
      kind: "tb_test",
      number: undefined,
      issuedOn: inDays(-40),
      expiresOn: undefined,
    });
    view(juniper([cvi(), test]));

    await user.click(screen.getByRole("button", { name: /^Edit Health paper \(CVI\) TX-48211/ }));
    const panel = screen.getByRole("dialog");
    const number = within(panel).getByLabelText(/^Certificate number/);
    await user.clear(number);
    await user.type(number, "TX-50000");
    await user.click(within(panel).getByRole("button", { name: "Save" }));

    const written = stored.updates[0]?.["papers"] as AnimalPaper[];
    expect(written.map((paper) => paper.number)).toEqual(["TX-50000", undefined]);
    expect(toDateInput(written[0]?.expiresOn)).toBe(toDateInput(inDays(25)));
  });

  it("asks before taking a paper off, naming it, and writes nothing until told", async () => {
    const user = userEvent.setup();
    view(juniper([cvi()]));

    await user.click(screen.getByRole("button", { name: /^Edit Health paper \(CVI\) TX-48211/ }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Take off" }));

    const asking = (
      await screen.findByRole("heading", { name: "Take off health paper (CVI) TX-48211?" })
    ).closest("dialog") as HTMLElement;
    expect(stored.updates).toEqual([]);
    await user.click(within(asking).getByRole("button", { name: "Take off" }));

    await waitFor(() => expect(stored.updates[0]?.["papers"]).toEqual([]));
  });
});
