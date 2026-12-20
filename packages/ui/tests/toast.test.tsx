import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import {
  ACTIONABLE_TOAST_MS,
  DEFAULT_TOAST_MS,
  ToastProvider,
  useToast,
  type ToastOptions,
} from "../src/primitives/toast.js";

/**
 * The undo toast, which is half of §4.5 clause 3.
 *
 * A Standard-tier delete is a dialog plus an undo, and an undo the user never
 * manages to reach is not an undo. So the timing is asserted rather than
 * eyeballed: an actionable toast waits twice as long as an informational one,
 * and reaching for it with a mouse stops the clock.
 */

/** A controllable clock, so the tests assert timing instead of waiting it out. */
function fakeTimers() {
  const scheduled = new Map<number, { fn: () => void; ms: number }>();
  let next = 1;

  return {
    setTimer: (fn: () => void, ms: number) => {
      const handle = next++;
      scheduled.set(handle, { fn, ms });
      return handle;
    },
    clearTimer: (handle: number) => {
      scheduled.delete(handle);
    },
    /** Fire everything due within `ms`. Wrapped in act — these fire state updates. */
    advance(ms: number) {
      act(() => {
        for (const [handle, timer] of [...scheduled]) {
          if (timer.ms <= ms) {
            scheduled.delete(handle);
            timer.fn();
          }
        }
      });
    },
    pending: () => [...scheduled.values()],
  };
}

function Harness({ toast }: { toast: ToastOptions }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show(toast)}>
      trigger
    </button>
  );
}

async function raise(toast: ToastOptions, timers = fakeTimers()) {
  const view = render(
    <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
      <Harness toast={toast} />
    </ToastProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "trigger" }));
  return { ...timers, unmount: view.unmount };
}

describe("ToastProvider", () => {
  it("shows the message", async () => {
    await raise({ message: "Weight recorded" });

    expect(screen.getByText("Weight recorded")).toBeInTheDocument();
  });

  it("gives an actionable toast twice as long to be noticed", async () => {
    // An undo has to be seen, moved to, and pressed. Five seconds is enough
    // to read a confirmation and not enough to act on one.
    const informational = await raise({ message: "Saved" });
    expect(informational.pending()[0]?.ms).toBe(DEFAULT_TOAST_MS);
    informational.unmount();

    const actionable = await raise({
      message: "Animal deleted",
      action: { label: "Undo", onAct: () => {} },
    });
    expect(actionable.pending()[0]?.ms).toBe(ACTIONABLE_TOAST_MS);
    expect(ACTIONABLE_TOAST_MS).toBeGreaterThan(DEFAULT_TOAST_MS);
  });

  it("holds the clock while someone is reaching for Undo", async () => {
    // Watching the button you are moving towards disappear is the specific
    // failure this prevents.
    const timers = await raise({
      message: "Animal deleted",
      action: { label: "Undo", onAct: () => {} },
    });

    await userEvent.hover(screen.getByText("Animal deleted"));

    expect(timers.pending()).toHaveLength(0);
    timers.advance(60_000);
    expect(screen.getByText("Animal deleted")).toBeInTheDocument();
  });

  it("starts the clock again once the pointer leaves", async () => {
    // Held for good, a toast brushed past once sat over whatever was beneath
    // it — on a phone, the confirmation sheet's Delete button.
    const timers = await raise({ message: "Saved" });

    await userEvent.hover(screen.getByText("Saved"));
    await userEvent.unhover(screen.getByText("Saved"));

    expect(timers.pending()).toHaveLength(1);
    timers.advance(DEFAULT_TOAST_MS);
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("runs the action and closes when Undo is pressed", async () => {
    const onAct = vi.fn();
    await raise({ message: "Animal deleted", action: { label: "Undo", onAct } });

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(onAct).toHaveBeenCalledOnce();
    expect(screen.queryByText("Animal deleted")).not.toBeInTheDocument();
  });

  it("lets the others go once a tap has taken its toast out from under the pointer", async () => {
    // No leave comes for a toast removed under the pointer, so the hold it
    // started used to last for good and the toast beside it never left.
    const timers = fakeTimers();
    function Two() {
      const { show } = useToast();
      return (
        <button
          type="button"
          onClick={() => {
            show({ message: "Taken back" });
            show({ message: "Reading saved", action: { label: "Undo", onAct: () => {} } });
          }}
        >
          trigger
        </button>
      );
    }
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Two />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "trigger" }));

    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(screen.queryByText("Reading saved")).not.toBeInTheDocument();
    expect(timers.pending()).toHaveLength(1);
    timers.advance(DEFAULT_TOAST_MS);
    expect(screen.queryByText("Taken back")).not.toBeInTheDocument();
  });

  it("holds again when a mouse left on the stack after that tap moves", async () => {
    // The toast beside the one tapped slides under a mouse that never left.
    const timers = fakeTimers();
    function Two() {
      const { show } = useToast();
      return (
        <button
          type="button"
          onClick={() => {
            show({ message: "Taken back" });
            show({ message: "Reading saved", action: { label: "Undo", onAct: () => {} } });
          }}
        >
          trigger
        </button>
      );
    }
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Two />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "trigger" }));
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    fireEvent.mouseMove(screen.getByText("Taken back"));

    expect(timers.pending()).toHaveLength(0);
    timers.advance(60_000);
    expect(screen.getByText("Taken back")).toBeInTheDocument();
  });

  it("lets the others go when the toast that has the focus is replaced under its key", async () => {
    // A write's answer arrives while he is on the Undo of the toast it
    // replaces: no blur comes for a button that is removed.
    const timers = fakeTimers();
    let show: (toast: ToastOptions) => void = () => {};
    function Grab() {
      show = useToast().show;
      return null;
    }
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Grab />
      </ToastProvider>,
    );
    act(() => {
      show({ message: "Weight recorded" });
      show({ message: "Hay: done", key: "tick", action: { label: "Undo", onAct: () => {} } });
    });
    act(() => screen.getByRole("button", { name: "Undo" }).focus());
    expect(timers.pending()).toHaveLength(0);

    act(() => show({ message: "Taken back", key: "tick" }));

    expect(screen.queryByText("Hay: done")).not.toBeInTheDocument();
    expect(timers.pending()).toHaveLength(2);
    timers.advance(DEFAULT_TOAST_MS);
    expect(screen.queryByText("Weight recorded")).not.toBeInTheDocument();
  });

  it("keeps holding a replaced toast's neighbors while a pointer is on the stack", async () => {
    // The pointer's hold is not the focus's to end: its leave still comes.
    const timers = fakeTimers();
    let show: (toast: ToastOptions) => void = () => {};
    function Grab() {
      show = useToast().show;
      return null;
    }
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Grab />
      </ToastProvider>,
    );
    act(() => {
      show({ message: "Weight recorded" });
      show({ message: "Hay: done", key: "tick", action: { label: "Undo", onAct: () => {} } });
    });
    act(() => screen.getByRole("button", { name: "Undo" }).focus());
    const stack = screen.getByLabelText("Notifications");
    // jsdom follows no pointer, so the stack is told it is under one.
    const matches = vi
      .spyOn(stack, "matches")
      .mockImplementation((selector: string) => selector === ":hover");

    act(() => show({ message: "Taken back", key: "tick" }));
    matches.mockRestore();

    expect(timers.pending()).toHaveLength(1);
    timers.advance(60_000);
    expect(screen.getByText("Weight recorded")).toBeInTheDocument();

    // The leave, when it comes, lets them go.
    fireEvent.mouseLeave(stack);
    timers.advance(DEFAULT_TOAST_MS);
    expect(screen.queryByText("Weight recorded")).not.toBeInTheDocument();
  });

  it("keeps holding when the toast replaced is not the one that has the focus", async () => {
    const timers = fakeTimers();
    let show: (toast: ToastOptions) => void = () => {};
    function Grab() {
      show = useToast().show;
      return null;
    }
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Grab />
      </ToastProvider>,
    );
    act(() => {
      show({ message: "Bale counted", action: { label: "Undo", onAct: () => {} } });
      show({ message: "Hay: done", key: "tick" });
    });
    act(() => screen.getByRole("button", { name: "Undo" }).focus());

    act(() => show({ message: "Oats: done", key: "tick" }));

    // Only the new toast runs; the one he is on is still held.
    expect(timers.pending()).toHaveLength(1);
    timers.advance(60_000);
    expect(screen.getByText("Bale counted")).toBeInTheDocument();
  });

  it("goes away on its own when nothing happens", async () => {
    const timers = await raise({ message: "Saved" });

    timers.advance(DEFAULT_TOAST_MS);

    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("can be dismissed by hand", async () => {
    await raise({ message: "Saved" });

    await userEvent.click(screen.getByRole("button", { name: "Dismiss: Saved" }));

    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("announces a failure as an alert, and a confirmation once, in the one polite region", async () => {
    // A confirmation that interrupts is worse than one that waits; a failure
    // that waits may never be heard at all.
    const failure = await raise({ message: "Sync failed", tone: "danger" });
    expect(screen.getByRole("alert")).toHaveTextContent("Sync failed");
    failure.unmount();

    // The stack is the polite region. A confirmation inside it adds no role of
    // its own, so a screen reader does not say the same sentence twice (C14).
    await raise({ message: "Saved" });
    const region = screen.getByLabelText("Notifications");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("Saved");
    expect(region.querySelectorAll("[role]")).toHaveLength(0);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("stacks rather than replacing, so a fast logger loses nothing", async () => {
    const timers = fakeTimers();
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Harness toast={{ message: "Weight recorded" }} />
      </ToastProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "trigger" }));
    await userEvent.click(screen.getByRole("button", { name: "trigger" }));

    expect(screen.getAllByText("Weight recorded")).toHaveLength(2);
  });

  it("replaces the toast before it when both carry the same key", async () => {
    // A row of ticks is one toast, not a stack of them: the last tick is the
    // one Undo takes back.
    const timers = fakeTimers();
    function Ticks() {
      const { show } = useToast();
      return (
        <>
          <button type="button" onClick={() => show({ message: "Water: done", key: "tick" })}>
            water
          </button>
          <button type="button" onClick={() => show({ message: "Hay: done", key: "tick" })}>
            hay
          </button>
          <button type="button" onClick={() => show({ message: "Weight recorded" })}>
            weight
          </button>
        </>
      );
    }
    render(
      <ToastProvider setTimer={timers.setTimer} clearTimer={timers.clearTimer}>
        <Ticks />
      </ToastProvider>,
    );

    await userEvent.click(screen.getByRole("button", { name: "water" }));
    await userEvent.click(screen.getByRole("button", { name: "weight" }));
    await userEvent.click(screen.getByRole("button", { name: "hay" }));

    expect(screen.queryByText("Water: done")).toBeNull();
    expect(screen.getByText("Hay: done")).toBeInTheDocument();
    // A toast with no key is nobody's to replace.
    expect(screen.getByText("Weight recorded")).toBeInTheDocument();

    // The one that was replaced took its clock with it.
    expect(timers.pending()).toHaveLength(2);
  });

  it("refuses to be used outside a provider, rather than silently doing nothing", () => {
    // A delete whose undo toast never appears looks exactly like a delete
    // that worked.
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Harness toast={{ message: "orphan" }} />)).toThrow(/ToastProvider/);
    quiet.mockRestore();
  });
});
