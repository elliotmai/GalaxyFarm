import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";

import { forgetLogDrafts, useLogDraft } from "../lib/log-draft";

/**
 * Typed text in the ＋ Log forms survives Back and a refresh, until the entry
 * is saved or closed (audit J3, part B).
 */

function Field({ draftKey }: { readonly draftKey: string }) {
  const [value, setValue] = useLogDraft(draftKey, "");
  return (
    <label>
      Notes
      <input value={value} onChange={(event) => setValue(event.target.value)} />
    </label>
  );
}

beforeEach(() => {
  window.sessionStorage.clear();
});

describe("useLogDraft", () => {
  it("brings back what was typed after the form is closed and opened again", async () => {
    const user = userEvent.setup();
    const first = render(<Field draftKey="weight.notes" />);
    await user.type(screen.getByLabelText("Notes"), "Pen 3");
    expect(window.sessionStorage.getItem("gf:log-draft:weight.notes")).toBe("Pen 3");
    first.unmount();

    render(<Field draftKey="weight.notes" />);
    expect(screen.getByLabelText("Notes")).toHaveValue("Pen 3");
  });

  it("keeps each key on its own", () => {
    window.sessionStorage.setItem("gf:log-draft:treatment.notes", "Shade");
    render(<Field draftKey="weight.notes" />);
    expect(screen.getByLabelText("Notes")).toHaveValue("");
  });

  it("still works when session storage is blocked", async () => {
    const user = userEvent.setup();
    const blocked = () => {
      throw new Error("Storage is blocked");
    };
    const original = Object.getOwnPropertyDescriptor(window, "sessionStorage");
    Object.defineProperty(window, "sessionStorage", { configurable: true, get: blocked });
    try {
      render(<Field draftKey="death.cause" />);
      await user.type(screen.getByLabelText("Notes"), "Colic");
      expect(screen.getByLabelText("Notes")).toHaveValue("Colic");
    } finally {
      if (original === undefined) Reflect.deleteProperty(window, "sessionStorage");
      else Object.defineProperty(window, "sessionStorage", original);
    }
  });
});

describe("forgetLogDrafts", () => {
  it("removes every log draft and leaves other session keys alone", () => {
    window.sessionStorage.setItem("gf:log-draft:weight.notes", "1180");
    window.sessionStorage.setItem("gf:log-draft:death.cause", "Colic");
    window.sessionStorage.setItem("gf:other", "keep");

    forgetLogDrafts();

    expect(window.sessionStorage.getItem("gf:log-draft:weight.notes")).toBeNull();
    expect(window.sessionStorage.getItem("gf:log-draft:death.cause")).toBeNull();
    expect(window.sessionStorage.getItem("gf:other")).toBe("keep");
  });

  it("means the next mount starts empty", () => {
    window.sessionStorage.setItem("gf:log-draft:weight.notes", "1180");
    forgetLogDrafts();
    render(<Field draftKey="weight.notes" />);
    expect(screen.getByLabelText("Notes")).toHaveValue("");
  });
});
