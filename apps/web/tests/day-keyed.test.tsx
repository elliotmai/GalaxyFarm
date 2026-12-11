// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DayKeyed } from "../app/_components/day-keyed.js";

/** A board the way the kiosk writes them: "today" is worked out once, on opening. */
function Board() {
  const [opened] = useState(() => new Date().toDateString());
  return <p>{opened}</p>;
}

describe("a screen left on overnight", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 14, 23, 58));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("starts its boards over once the day changes, and not before", () => {
    render(
      <DayKeyed>
        <Board />
      </DayKeyed>,
    );
    expect(screen.getByText("Mon Dec 14 2026")).toBeTruthy();

    act(() => void vi.advanceTimersByTime(60_000));
    expect(screen.getByText("Mon Dec 14 2026")).toBeTruthy();

    act(() => void vi.advanceTimersByTime(120_000));
    expect(screen.getByText("Tue Dec 15 2026")).toBeTruthy();
  });
});
