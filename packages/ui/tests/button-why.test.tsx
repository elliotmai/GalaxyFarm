import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "../src/primitives/button.js";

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

  it("is a plain disabled button with no reason given, and an enabled one ignores the reason", () => {
    const { rerender } = render(<Button disabled>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    rerender(<Button why="unused">Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).not.toHaveAttribute("title");
  });
});
