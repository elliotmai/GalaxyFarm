import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ReadState } from "../src/primitives/read-state.js";

/**
 * A read that failed and a read that found nothing both arrive as no rows.
 * These are the promises that keep a screen from confusing the two.
 */
const parts = {
  what: "the people list",
  empty: <p>Nobody but you</p>,
  retry: <button type="button">Try again</button>,
};

describe("ReadState", () => {
  it("draws the empty state only for a read that worked", () => {
    render(<ReadState {...parts} state="ready" isEmpty />);
    expect(screen.getByText("Nobody but you")).toBeTruthy();
    expect(screen.queryByText(/Could not/)).toBeNull();
  });

  it("says a failed read failed, offers the retry, and never the empty state", () => {
    render(
      <ReadState {...parts} state="failed" isEmpty failedNote="Adding is off until it loads." />,
    );
    expect(screen.getByRole("status").textContent).toContain("Could not load the people list");
    expect(screen.getByText("Adding is off until it loads.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("Nobody but you")).toBeNull();
  });

  it("keeps the last list that loaded under the failure", () => {
    render(
      <ReadState {...parts} state="failed" isEmpty={false}>
        <ul>
          <li>Dana</li>
        </ul>
      </ReadState>,
    );
    expect(screen.getByRole("status").textContent).toContain("This is what loaded last");
    expect(screen.getByText("Dana")).toBeTruthy();
  });

  it("holds the list's place while it loads, and tells a screen reader once", () => {
    render(
      <ReadState {...parts} state="loading" isEmpty>
        <ul>
          <li>Dana</li>
        </ul>
      </ReadState>,
    );
    expect(screen.getByRole("status").textContent).toBe("Loading the people list…");
    expect(screen.queryByText("Dana")).toBeNull();
    expect(screen.queryByText("Nobody but you")).toBeNull();
  });

  it("draws the list when there is one", () => {
    render(
      <ReadState {...parts} state="ready" isEmpty={false}>
        <p>Dana</p>
      </ReadState>,
    );
    expect(screen.getByText("Dana")).toBeTruthy();
    expect(screen.queryByText("Nobody but you")).toBeNull();
  });

  it("names the failure so a switched-off control can point at the reason", () => {
    const { container } = render(
      <ReadState {...parts} id="people-unread" state="failed" isEmpty />,
    );
    expect(container.querySelector("#people-unread")?.textContent).toContain("Could not load");
  });
});
