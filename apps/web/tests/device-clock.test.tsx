import { act, type ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { AfterMount, useMounted } from "@/lib/device-clock";

/**
 * The hydration failure behind React error #418: the server draws a page in
 * UTC and the device draws it in its own zone, so the same instant reads as two
 * different times. These tests draw the markup on the server in UTC, then hydrate
 * it in Texas, and count what React reports as a mismatch.
 *
 * 03:00 UTC on the 6th is 9 p.m. on the 5th in Texas, so the two disagree.
 */
const INSTANT = new Date(Date.UTC(2026, 11, 6, 3, 0));

function Clock() {
  return <p>{INSTANT.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</p>;
}

function GatedClock() {
  return (
    <AfterMount>
      <Clock />
    </AfterMount>
  );
}

function MountState() {
  return <p>{useMounted() ? "device" : "server"}</p>;
}

let savedZone: string | undefined;

beforeEach(() => {
  savedZone = process.env.TZ;
});

afterEach(() => {
  if (savedZone === undefined) delete process.env.TZ;
  else process.env.TZ = savedZone;
});

/** Node reads TZ on each formatting call, so changing it here changes the clock. */
function inZone(zone: string): void {
  process.env.TZ = zone;
}

/** Hydrates server markup into the document and returns what React reported. */
async function hydrateServerMarkup(markup: string, ui: ReactNode) {
  const errors: unknown[] = [];
  const container = document.createElement("div");
  container.innerHTML = markup;
  document.body.appendChild(container);
  await act(async () => {
    hydrateRoot(container, ui, { onRecoverableError: (error) => errors.push(error) });
  });
  return { container, errors };
}

describe("device clock", () => {
  it("is not mounted on the server and is mounted on the device", () => {
    expect(renderToString(<MountState />)).toContain("server");

    render(<MountState />);
    expect(screen.getByText("device")).toBeTruthy();
  });

  it("reports a hydration mismatch for a time drawn from the clock without a gate", async () => {
    inZone("UTC");
    const markup = renderToString(<Clock />);

    inZone("America/Chicago");
    const { errors, container } = await hydrateServerMarkup(markup, <Clock />);

    expect(errors.length).toBeGreaterThan(0);
    // React keeps the device's time after a mismatch, so the screen is right
    // but the server's markup was wrong to start with.
    expect(container.textContent).toMatch(/(9|21):00/);
  });

  it("draws a gated screen nothing on the server and cleanly on the device", async () => {
    inZone("UTC");
    const markup = renderToString(<GatedClock />);
    expect(markup).toBe("");

    inZone("America/Chicago");
    const { errors, container } = await hydrateServerMarkup(markup, <GatedClock />);

    expect(errors).toEqual([]);
    expect(container.textContent).toMatch(/(9|21):00/);
  });
});
