import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HiveSlot } from "@/app/(admin)/_components/hive-slot";

/**
 * The Hive slot must not be in the server markup, because hive-chrome.js writes
 * a button into it as soon as Hive answers, and that can land before React
 * hydrates. With the span in the server markup, React hydrates a child it did
 * not render and reports #418 on the first admin load after sign-in in Hive.
 */
describe("hive slot", () => {
  it("is not drawn on the server", () => {
    expect(renderToString(<HiveSlot />)).toBe("");
  });

  it("hydrates without a mismatch, then appears on the device", async () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<HiveSlot />);
    document.body.appendChild(container);

    const errors: unknown[] = [];
    await act(async () => {
      hydrateRoot(container, <HiveSlot />, { onRecoverableError: (error) => errors.push(error) });
    });

    expect(errors).toEqual([]);
    expect(container.querySelector("[data-hive-slot]")).not.toBeNull();
    container.remove();
  });
});
