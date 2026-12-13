import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../src/primitives/button.js";
import { ToastProvider } from "../src/primitives/toast.js";

/** AI-R25: a disabled button says why. */
describe("a disabled button with a reason", () => {
  it("says why on hover and to a screen reader, and stays in reach", () => {
    render(
      <Button disabled why="Pick a flock first">
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button).toHaveAttribute("title", "Pick a flock first");
    expect(button).toHaveAccessibleDescription("Pick a flock first");
    expect(button).not.toBeDisabled();
  });

  it("does nothing when pressed, and does not submit its form", () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: Event) => event.preventDefault());
    render(
      <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
        <Button type="submit" disabled why="Say what was given" onClick={onClick}>
          Save
        </Button>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows the reason in words once tapped, for a phone with no hover", () => {
    render(
      <Button disabled why="Pick a flock first" aria-describedby="hint">
        Save
      </Button>,
    );
    const reason = screen.getByText("Pick a flock first");
    expect(reason).toHaveClass("sr-only");
    const button = screen.getByRole("button", { name: "Save" });
    expect(button.getAttribute("aria-describedby")).toBe(`hint ${reason.id}`);
    fireEvent.click(button);
    expect(reason).not.toHaveClass("sr-only");
  });

  it("says why in a toast where there is one, leaving the row as it was", () => {
    render(
      <ToastProvider>
        <Button disabled why="Pick a flock first">
          Save
        </Button>
      </ToastProvider>,
    );
    const reason = screen.getByText("Pick a flock first");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(reason).toHaveClass("sr-only");
    expect(screen.getAllByText("Pick a flock first")).toHaveLength(2);
  });

  it("says why in place inside a dialog, where a toast would sit underneath", () => {
    render(
      <ToastProvider>
        <dialog open>
          <Button disabled why="None left to draw">
            Draw one
          </Button>
        </dialog>
      </ToastProvider>,
    );
    const reason = screen.getByText("None left to draw");
    fireEvent.click(screen.getByRole("button", { name: "Draw one" }));
    expect(reason).not.toHaveClass("sr-only");
    expect(screen.getAllByText("None left to draw")).toHaveLength(1);
  });

  it("starts quiet again after it has been on in between", () => {
    const { rerender } = render(
      <Button disabled why="Type a reason">
        Save
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    rerender(<Button why="Type a reason">Save</Button>);
    rerender(
      <Button disabled why="Type a reason">
        Save
      </Button>,
    );
    expect(screen.getByText("Type a reason")).toHaveClass("sr-only");
  });

  it("is a plain disabled button with no reason given, and an enabled one ignores the reason", () => {
    const { rerender } = render(<Button disabled>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    rerender(<Button why="unused">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).not.toHaveAttribute("title");
  });
});
