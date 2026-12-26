import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RELOAD_BUSY_MS, ReloadButton } from "@/app/_components/reload-button";

describe("ReloadButton", () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
  afterEach(() => vi.useRealTimers());

  it("answers the first tap and ignores the ones after it", async () => {
    const reload = vi.fn();
    render(<ReloadButton label="Reload to update" onReload={reload} />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(screen.getByRole("button", { name: "Reload to update" }));
    const busy = screen.getByRole("button", { name: "Reloading…" });
    expect(busy).toBeDisabled();
    await user.click(busy);

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("comes back when the page did not go away", async () => {
    const reload = vi.fn();
    render(<ReloadButton label="Reload to update" onReload={reload} />);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    await user.click(screen.getByRole("button", { name: "Reload to update" }));
    act(() => {
      vi.advanceTimersByTime(RELOAD_BUSY_MS + 1);
    });

    const again = screen.getByRole("button", { name: "Reload to update" });
    expect(again).toBeEnabled();
    await user.click(again);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});
