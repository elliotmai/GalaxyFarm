import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { BullPicker } from "../app/(admin)/admin/cattle/_shared/bull-picker";
import { planBefore } from "../app/(breeder)/breeder/_components/bull-picker";
import type { BreederStraw } from "../lib/breeder-store";

/**
 * The one bull picker, both ways it is used: the breeding log's sire field
 * (embedded, owned by its form) and the heat sheet's "Mark bred" (a self-
 * contained choice that reports the straw).
 */

const STRAW = "01ARZ3NDEKTSV4RRFFQ69G5FAV" as Ulid;
const BULL = "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid;

const options = [
  { value: `straw:${STRAW}`, label: "Waller Clean Up", detail: "2 straws", group: "In the tank" },
  { value: `bull:${BULL}`, label: "Andromeda 6001A", detail: "6001A", group: "Bulls here" },
];

function embedded(overrides: Partial<Parameters<typeof BullPicker>[0]> = {}) {
  const onChange = vi.fn();
  const ui = (value: string | undefined, method: "AI" | "natural" | "ET" = "AI") => (
    <form onSubmit={(event) => event.preventDefault()}>
      <BullPicker
        label="Sire"
        method={method}
        typed
        options={options}
        value={value}
        onChange={onChange}
        {...overrides}
      />
    </form>
  );
  return { onChange, ui };
}

describe("BullPicker, embedded in the breeding log", () => {
  it("lists the options under their own headings, with the method's hint", () => {
    const { ui } = embedded();
    render(ui(""));

    const field = within(screen.getByRole("group", { name: "Sire" }));
    expect(field.getByRole("heading", { name: "In the tank" })).toBeTruthy();
    expect(field.getByRole("heading", { name: "Bulls here" })).toBeTruthy();
    expect(
      field.getByText(/A straw from the tank, a bull on file, or a name typed in\./),
    ).toBeTruthy();
  });

  it("chooses a row by its value and un-chooses it on a second press", async () => {
    const user = userEvent.setup();
    const { onChange, ui } = embedded();
    const { rerender } = render(ui(""));

    await user.click(screen.getByRole("button", { name: /Waller Clean Up/ }));
    expect(onChange).toHaveBeenLastCalledWith(`straw:${STRAW}`);

    rerender(ui(`straw:${STRAW}`));
    expect(
      screen.getByRole("button", { name: /Waller Clean Up/ }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: /Waller Clean Up/ }).textContent).not.toContain("✓");

    await user.click(screen.getByRole("button", { name: /Waller Clean Up/ }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("uses a typed bull only when it is said with Use this bull", async () => {
    const user = userEvent.setup();
    const { onChange, ui } = embedded();
    render(ui(""));

    const field = within(screen.getByRole("group", { name: "Sire" }));
    await user.type(field.getByRole("textbox", { name: "Type a bull" }), "Bandwagon");
    expect(onChange).not.toHaveBeenCalled();

    await user.click(field.getByRole("button", { name: "Use this bull" }));
    expect(onChange).toHaveBeenLastCalledWith("Bandwagon");
  });

  it("does not let Enter in the typed box submit the form around it", async () => {
    const user = userEvent.setup();
    const submit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault());
    const onChange = vi.fn();
    render(
      <form onSubmit={submit}>
        <BullPicker
          label="Sire"
          method="natural"
          typed
          options={options}
          value=""
          onChange={onChange}
        />
      </form>,
    );

    await user.type(screen.getByRole("textbox", { name: "Type a bull" }), "Nichols{Enter}");

    expect(submit).not.toHaveBeenCalled();
    expect(onChange).toHaveBeenLastCalledWith("Nichols");
  });

  it("says a name carried over is not on file, and never shows it as a row", () => {
    const { ui } = embedded();
    render(ui("ZNT Montego Bay"));

    const field = within(screen.getByRole("group", { name: "Sire" }));
    expect(field.getByRole("status")).toHaveTextContent("Using ZNT Montego Bay, not on file.");
    expect(field.queryAllByRole("button", { pressed: true })).toHaveLength(0);
  });

  it("offers Not recorded for an embryo, and clears the sire with it", async () => {
    const user = userEvent.setup();
    const { onChange, ui } = embedded();
    render(ui(`bull:${BULL}`, "ET"));

    await user.click(screen.getByRole("button", { name: "Not recorded" }));
    expect(onChange).toHaveBeenLastCalledWith("");
  });

  it("offers no Not recorded for a natural service or an AI breeding", () => {
    const { ui } = embedded();
    const { unmount } = render(ui("", "natural"));
    expect(screen.queryByRole("button", { name: "Not recorded" })).toBeNull();
    unmount();

    render(ui("", "AI"));
    expect(screen.queryByRole("button", { name: "Not recorded" })).toBeNull();
  });
});

describe("BullPicker, heat sheet (self-contained)", () => {
  const tank: BreederStraw[] = [
    { id: STRAW, sireName: "Waller Clean Up", strawsOnHand: 2, where: "Tank 1" },
  ];
  const cow = { id: "c", label: "Waller 52" };

  it("reports the straw and the note, and nothing more", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <BullPicker
        cow={cow}
        tank={tank}
        mode="breed"
        pending={false}
        onSubmit={onSubmit}
        onCancel={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Waller Clean Up/ }));
    await user.click(screen.getByRole("button", { name: "Bred to Waller Clean Up" }));

    expect(onSubmit).toHaveBeenCalledWith({ strawId: STRAW });
  });

  it("still says Mark bred with no bull picked, which saves without one", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <BullPicker
        cow={cow}
        tank={tank}
        mode="breed"
        pending={false}
        onSubmit={onSubmit}
        onCancel={() => {}}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Mark bred" }));
    expect(onSubmit).toHaveBeenCalledWith({});
  });

  it("shows no herd or typed sections, and no Not in the tank heading", () => {
    render(
      <BullPicker
        cow={cow}
        tank={tank}
        mode="breed"
        pending={false}
        onSubmit={() => {}}
        onCancel={() => {}}
      />,
    );

    expect(screen.queryByRole("textbox", { name: "Type a bull" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Not in the tank" })).toBeNull();
  });
});

describe("BullPicker, the bull read off his sheet afterwards (mode name)", () => {
  const tank: BreederStraw[] = [
    { id: STRAW, sireName: "Night Train", strawsOnHand: 2, where: "Tank 1" },
  ];
  const cow = { id: "c", label: "Yellow 52" };

  function named(value: string, onSubmit = vi.fn(), onChange = vi.fn()) {
    return {
      onSubmit,
      onChange,
      ui: (
        <BullPicker
          cow={cow}
          tank={tank}
          mode="name"
          typed
          value={value}
          onChange={onChange}
          onSubmit={onSubmit}
          onCancel={() => {}}
        />
      ),
    };
  }

  it("saves the straw picked, and says whose name it is saving", async () => {
    const user = userEvent.setup();
    const { ui, onSubmit, onChange } = named(`straw:${STRAW}`);
    render(ui);

    expect(screen.getByRole("group", { name: "Bull for Yellow 52" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Save Night Train" }));

    expect(onSubmit).toHaveBeenCalledWith({ strawId: STRAW });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("takes a bull that is in no tank, typed as the sheet has him", async () => {
    const user = userEvent.setup();
    const { ui, onChange } = named("");
    const { rerender } = render(ui);

    await user.type(screen.getByRole("textbox", { name: "Type a bull" }), "Dusty Road");
    await user.click(screen.getByRole("button", { name: "Use this bull" }));
    expect(onChange).toHaveBeenLastCalledWith("Dusty Road");

    const again = named("Dusty Road");
    rerender(again.ui);
    expect(screen.getByRole("status")).toHaveTextContent("Using Dusty Road, not on file.");
    await user.click(screen.getByRole("button", { name: "Save Dusty Road" }));
    expect(again.onSubmit).toHaveBeenCalledWith({ sireName: "Dusty Road" });
  });

  it("saves with no bull when none is picked, and asks for no note", async () => {
    const user = userEvent.setup();
    const { ui, onSubmit } = named("");
    render(ui);

    expect(screen.queryByRole("button", { name: "Add a note" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Save with no bull" }));
    expect(onSubmit).toHaveBeenCalledWith({});
  });

  it("with an empty tank, says to type the bull instead of marking her bred", () => {
    render(
      <BullPicker
        cow={cow}
        tank={[]}
        mode="name"
        typed
        value=""
        onChange={() => {}}
        onSubmit={() => {}}
        onCancel={() => {}}
      />,
    );

    expect(
      screen.getByText("No straws in the tank for her. Type the bull's name below."),
    ).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Type a bull" })).toBeTruthy();
  });
});

describe("planBefore: what Undo on a new plan writes back", () => {
  it("is the straw she was planned to, when there was one", () => {
    expect(planBefore({ sire: "Waller Clean Up", strawId: STRAW })).toEqual({ strawId: STRAW });
  });

  it("is no plan at all when she had none", () => {
    expect(planBefore({ sire: undefined, strawId: undefined })).toEqual({});
  });

  it("is nothing to write when the plan only named a bull outside the tank", () => {
    // This page cannot write a bare name back, so it offers no Undo rather
    // than one that would wipe her plan.
    expect(planBefore({ sire: "A neighbor's bull", strawId: undefined })).toBeUndefined();
  });
});
