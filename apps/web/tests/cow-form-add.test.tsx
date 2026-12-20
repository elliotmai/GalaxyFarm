import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";

import type { OwnerCow } from "../lib/owner-cattle-store";

/**
 * A customer adding cows (audit H2): color is enough to start, the rest waits
 * under "More about her", and the form stays put for the next cow with the
 * ones already added listed above it.
 */

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh: () => {} }),
}));

const { CowForm } = await import("../app/_components/cow-form.js");

function view(props: Partial<Parameters<typeof CowForm>[0]> = {}) {
  let next = 0;
  const save = vi.fn(async () => ({ ok: true as const, id: `cow-${++next}` }));
  render(
    <ToastProvider>
      <ConfirmProvider>
        <CowForm
          save={save}
          remove={async () => ({ ok: true })}
          doneHref="/account/animals"
          {...props}
        />
      </ConfirmProvider>
    </ToastProvider>,
  );
  return save;
}

describe("adding a cow", () => {
  it("asks for color, tag and name first and keeps the rest under More about her", () => {
    view();

    expect(screen.getByLabelText(/^Color/)).toBeVisible();
    expect(screen.getByLabelText("Tag (optional)")).toBeVisible();
    expect(screen.getByLabelText("Name (optional)")).toBeVisible();

    const more = screen.getByText("More about her").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(false);
    expect(within(more).getByLabelText("Breed (optional)")).toBeInTheDocument();
    expect(within(more).getByLabelText("Age in years")).toBeInTheDocument();
  });

  it("stays on the form after a save, emptied, with the cow listed above it", async () => {
    const user = userEvent.setup();
    const save = view();

    await user.type(screen.getByLabelText(/^Color/), "Black");
    await user.type(screen.getByLabelText("Tag (optional)"), "A12");
    await user.click(screen.getByRole("button", { name: "Add cow" }));

    const added = await screen.findByRole("region", { name: "Added so far" });
    expect(within(added).getByText("1 cow added")).toBeInTheDocument();
    expect(within(added).getByText("A12, Black")).toBeInTheDocument();
    expect(within(added).getByRole("link", { name: "Edit" })).toHaveAttribute(
      "href",
      "/account/animals/cow-1/edit",
    );
    expect(within(added).getByRole("link", { name: "Done" })).toHaveAttribute(
      "href",
      "/account/animals",
    );
    expect(screen.getByLabelText(/^Color/)).toHaveValue("");
    expect(screen.getByLabelText("Tag (optional)")).toHaveValue("");
    expect(push).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/^Color/), "Red");
    await user.click(screen.getByRole("button", { name: "Add cow" }));

    expect(await screen.findByText("2 cows added")).toBeInTheDocument();
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("opens More about her for a cow that already has some of it on file", () => {
    view({
      cow: {
        id: "01ARZ3NDEKTSV4RRFFQ69G5C01",
        tag: "A12",
        color: "Black",
        breed: "Angus",
        bornIsEstimate: true,
        status: "active",
        editable: true,
        carriers: { TH: "unknown", PHA: "unknown", DS: "unknown" },
      } as OwnerCow,
    });

    const more = screen.getByText("More about her").closest("details") as HTMLDetailsElement;
    expect(more.open).toBe(true);
    // Not beside Save: on its own line, below it.
    const off = screen.getByRole("button", { name: "Take her off my list" });
    expect(off.parentElement).not.toBe(screen.getByRole("button", { name: "Save" }).parentElement);
  });
});
