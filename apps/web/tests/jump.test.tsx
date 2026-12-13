import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { jumpTo } from "../lib/jump.js";

/**
 * An in-page jump must not add a history entry: the browser's own entry for a
 * bare `#hash` is one the router did not write, and Back to it from another
 * page leaves that page on the screen.
 */
describe("an in-page jump", () => {
  function page() {
    return render(
      <>
        <a href="#there" onClick={jumpTo}>
          Go there
        </a>
        <a href="#nowhere" onClick={jumpTo}>
          Go nowhere
        </a>
        <section id="there">There</section>
      </>,
    );
  }

  it("moves focus to the part and leaves the address and the history alone", () => {
    page();
    const entries = window.history.length;
    const address = window.location.href;

    const went = fireEvent.click(screen.getByRole("link", { name: "Go there" }));

    // `fireEvent` answers false when the default (the browser's own jump) was stopped.
    expect(went).toBe(false);
    expect(document.activeElement).toBe(document.getElementById("there"));
    expect(window.location.href).toBe(address);
    expect(window.history.length).toBe(entries);
  });

  it("leaves a link to a part that is not on the page to the browser", () => {
    page();

    expect(fireEvent.click(screen.getByRole("link", { name: "Go nowhere" }))).toBe(true);
  });

  it("leaves a click meant for a new tab to the browser", () => {
    page();

    expect(fireEvent.click(screen.getByRole("link", { name: "Go there" }), { ctrlKey: true })).toBe(
      true,
    );
  });
});
