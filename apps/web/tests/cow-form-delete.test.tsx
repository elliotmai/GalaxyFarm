import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ConfirmProvider, ToastProvider } from "@galaxy-farm/ui";

import type { OwnerCow } from "../lib/owner-cattle-store";

/**
 * Taking a cow off a customer's list (spec §4.5 clause 3; decision 99): she
 * is a whole animal with her history, so what she goes by is typed to delete
 * her. A cow with no tag and no color has nothing to type, and is asked about
 * with the elevated dialog instead.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

const { CowForm } = await import("../app/_components/cow-form.js");

const cow = (over: Partial<OwnerCow>): OwnerCow =>
  ({
    id: "01ARZ3NDEKTSV4RRFFQ69G5C01",
    tag: "No tag",
    bornIsEstimate: true,
    status: "active",
    editable: true,
    carriers: { TH: "unknown", PHA: "unknown", DS: "unknown" },
    ...over,
  }) as OwnerCow;

function view(record: OwnerCow) {
  const remove = vi.fn(async () => ({ ok: true as const }));
  render(
    <ToastProvider>
      <ConfirmProvider>
        <CowForm cow={record} save={async () => ({ ok: true })} remove={remove} onDone={() => {}} />
      </ConfirmProvider>
    </ToastProvider>,
  );
  return remove;
}

describe("taking a cow off the list", () => {
  it("asks for her tag to be typed, and deletes nothing until it is", async () => {
    const user = userEvent.setup();
    const remove = view(cow({ tag: "A12" }));

    await user.click(screen.getByRole("button", { name: "Take her off my list" }));
    const box = screen.getByLabelText("Type A12 to confirm");
    const dialog = box.closest("dialog") as HTMLElement;
    const confirm = [...dialog.querySelectorAll("button")].at(-1) as HTMLButtonElement;
    expect(confirm).toBeDisabled();

    await user.type(box, "A12");
    expect(confirm).toBeEnabled();
    await user.click(confirm);

    expect(remove).toHaveBeenCalledWith("01ARZ3NDEKTSV4RRFFQ69G5C01");
  });

  it("asks for her color when she has no tag", async () => {
    const user = userEvent.setup();
    view(cow({ color: "Red baldy" }));

    await user.click(screen.getByRole("button", { name: "Take her off my list" }));

    expect(screen.getByLabelText("Type Red baldy to confirm")).toBeInTheDocument();
  });

  it("has nothing to type for a cow with no tag and no color, and still asks", async () => {
    const user = userEvent.setup();
    const remove = view(cow({}));

    await user.click(screen.getByRole("button", { name: "Take her off my list" }));

    expect(screen.queryByLabelText(/^Type .* to confirm$/)).toBeNull();
    expect(screen.getByTestId("undo-hint")).toBeInTheDocument();
    expect(remove).not.toHaveBeenCalled();
  });
});
