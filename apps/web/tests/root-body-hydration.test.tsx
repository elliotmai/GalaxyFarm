import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

/**
 * The document is hydrated as a whole (`hydrateRoot(document, …)`), so React
 * owns the children of <body> too. These tests mirror the layout's body (two
 * inline scripts, a child) and hydrate the real document against it.
 *
 * What is pinned here:
 * - Nodes appended to <body> before hydration are not a mismatch. React does
 *   not check the tail of the body, so an outside script or div added at the end
 *   hydrates cleanly.
 * - Moving a script React rendered into <body> is a mismatch (React #418 with
 *   args "HTML"). That is the control: it shows the harness does catch it. The
 *   layout keeps Hive's scripts out of the server markup for this reason
 *   (root-body-hydration wiring is in root-html-wiring.test.ts).
 */
function layoutBody() {
  return (
    <html lang="en">
      <head />
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: "window.__framed=1" }} />
        <script dangerouslySetInnerHTML={{ __html: "window.__start=1" }} />
        <main>
          <p>page</p>
        </main>
      </body>
    </html>
  );
}

function writeDocument() {
  document.open();
  document.write("<!doctype html>" + renderToString(layoutBody()));
  document.close();
}

async function hydrateDocument() {
  const errors: string[] = [];
  let root: { unmount: () => void } | undefined;
  await act(async () => {
    root = hydrateRoot(document, layoutBody(), {
      onRecoverableError: (error: unknown) => {
        errors.push(String((error as Error).message));
      },
    });
  });
  // Read what hydration left in place before the root is torn down.
  const hydrated = {
    errors,
    page: document.querySelector("main p")?.textContent ?? null,
    outside: document.querySelector("[data-outside]") !== null,
  };
  await act(async () => {
    root?.unmount();
  });
  return hydrated;
}

describe("hydrating the document body", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("hydrates with an extra div and script appended to <body>, no recoverable error", async () => {
    writeDocument();
    const div = document.createElement("div");
    div.setAttribute("data-outside", "1");
    document.body.appendChild(div);
    const script = document.createElement("script");
    script.textContent = "window.__outside=1";
    document.body.appendChild(script);

    const { errors, page, outside } = await hydrateDocument();

    expect(errors).toEqual([]);
    expect(page).toBe("page");
    expect(outside).toBe(true);
  });

  it("reports the mismatch when a React-rendered script is moved within <body> (control)", async () => {
    writeDocument();
    const first = document.querySelector("body > script");
    if (first) document.body.appendChild(first);

    const { errors } = await hydrateDocument();

    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toContain("Hydration failed because the server rendered HTML");
  });
});
