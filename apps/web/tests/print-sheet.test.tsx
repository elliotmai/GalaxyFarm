import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PrintSheet, sheetStamp, useMadeAt } from "../app/_components/print-sheet";
import { SheetTable } from "../app/(admin)/admin/cattle/group/_components/sheet-screen";
import type { BlankSheet } from "../app/(admin)/admin/cattle/group/_components/sheet";

/**
 * A sheet printed from the app (X-R4, AI-R17; spec decision 96): one template
 * with a head, the caller's sections and a foot that says when it was made
 * and how old its records are. Every name here is made up.
 */

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/_components/sync-provider", () => ({
  useSyncStatus: () => ({ lastSyncedAt: undefined }),
}));

const sheet: BlankSheet = {
  owner: "Tess Marlow",
  group: "Spring round",
  facts: [
    { label: "Head", value: "3" },
    { label: "Service", value: "They do CIDRs, we pull them" },
  ],
  steps: [
    { key: "cidr_in", label: "CIDR in", day: "Mon, Mar 1", atHome: true },
    { key: "gnrh", label: "GnRH", day: "Mon, Mar 1", atHome: true },
    { key: "cidr_out", label: "CIDR out", day: "Mon, Mar 8", atHome: false },
    { key: "lutalyse", label: "Lutalyse", day: "Mon, Mar 8", atHome: false },
  ],
  rows: [
    { id: "a", cow: "Yellow 7", detail: "black, white face", planned: "Night Train" },
    { id: "b", cow: "Yellow 52" },
    { id: "blank-0" },
  ],
  note: "Ring before pick-up",
};

function printed(madeAt: Date | undefined = new Date(2027, 2, 6, 19, 42)) {
  return render(
    <PrintSheet
      title={sheet.owner}
      subtitle={sheet.group}
      facts={sheet.facts}
      madeAt={madeAt}
      syncedAt={new Date(2027, 2, 6, 19, 40)}
    >
      <SheetTable sheet={sheet} />
    </PrintSheet>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the one sheet template", () => {
  it("is marked as a printed document, which is what the print stylesheet goes by", () => {
    const { container } = printed();

    expect(container.querySelector('article[data-print="sheet"]')).not.toBeNull();
  });

  it("is headed by whose sheet it is, what it belongs to and the facts given", () => {
    printed();

    expect(screen.getByRole("heading", { level: 2, name: "Tess Marlow" })).toBeInTheDocument();
    expect(screen.getByText("Spring round")).toBeInTheDocument();
    expect(screen.getByText("Service").nextElementSibling).toHaveTextContent(
      "They do CIDRs, we pull them",
    );
  });

  it("says at its foot when it was made and when the device last synced", () => {
    printed();

    expect(
      screen.getByText(
        "Made Sat, Mar 6, 2027, 7:42 PM, from the copy on this device. Last synced 7:40 PM.",
      ),
    ).toBeInTheDocument();
  });

  it("names the sync day when it is not the day the sheet was made", () => {
    expect(sheetStamp(new Date(2027, 2, 6, 19, 42), new Date(2027, 2, 4, 6, 5))).toBe(
      "Made Sat, Mar 6, 2027, 7:42 PM, from the copy on this device. Last synced Thu, Mar 4, 6:05 AM.",
    );
  });

  it("says so when the device has not synced, and nothing before it has a clock", () => {
    expect(sheetStamp(new Date(2027, 2, 6, 19, 42), undefined)).toBe(
      "Made Sat, Mar 6, 2027, 7:42 PM, from the copy on this device. Not synced yet on this device.",
    );
    expect(sheetStamp(undefined, new Date(2027, 2, 6))).toBe("");
  });

  it("is dated again the moment somebody prints", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 2, 6, 19, 42));
    const { result } = renderHook(() => useMadeAt());
    expect(result.current).toEqual(new Date(2027, 2, 6, 19, 42));

    // The tab sat open overnight; paper carries the time it was printed.
    vi.setSystemTime(new Date(2027, 2, 7, 6, 15));
    act(() => {
      window.dispatchEvent(new Event("beforeprint"));
    });
    expect(result.current).toEqual(new Date(2027, 2, 7, 6, 15));
  });
});

describe("his breeding sheet's rows", () => {
  it("has a column for the cow, each step with its day, heat, bred, the bull and notes", () => {
    printed();

    expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Cow",
      "CIDR inMon, Mar 1",
      "GnRHMon, Mar 1",
      "CIDR outMon, Mar 8",
      "LutalyseMon, Mar 8",
      "Heat seen",
      "Bredday and time",
      "Bull",
      "Notes",
    ]);
  });

  it("prints what is known about a cow, and leaves the rest of her row empty", () => {
    printed();

    const row = screen.getByRole("row", { name: /Yellow 7/ });
    expect(within(row).getByRole("rowheader")).toHaveTextContent("Yellow 7 black, white face");
    const cells = within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
    // Two steps her owner does at home, two for the farm, heat, bred, bull, notes.
    expect(cells).toEqual(["at home", "at home", "", "", "", "", "Plan: Night Train", ""]);
  });

  it("leaves a blank row to be written on, but for the steps her owner does at home", () => {
    printed();

    const rows = screen.getAllByRole("row");
    const blank = rows[rows.length - 1]!;
    expect(within(blank).queryByRole("rowheader")).toBeNull();
    // A cow written in by hand is the same owner's, so the same two steps are theirs.
    expect(
      within(blank)
        .getAllByRole("cell")
        .map((cell) => cell.textContent),
    ).toEqual(["", "at home", "at home", "", "", "", "", "", ""]);
  });

  it("prints the note under the rows", () => {
    printed();

    expect(screen.getByText("Ring before pick-up")).toBeInTheDocument();
  });
});

/** Read as text: jsdom has no print medium to apply the stylesheet in. */
const CSS = readFileSync(join(process.cwd(), "apps/web/app/globals.css"), "utf8");

function printBlock(): string {
  const start = CSS.indexOf("@media print {");
  let depth = 0;
  for (let index = CSS.indexOf("{", start); index < CSS.length; index += 1) {
    if (CSS[index] === "{") depth += 1;
    if (CSS[index] === "}") {
      depth -= 1;
      if (depth === 0) return CSS.slice(start, index);
    }
  }
  throw new Error("Unclosed @media print block");
}

describe("the print stylesheet, for a sheet", () => {
  const block = printBlock();

  it("takes the app off the page for any printed document, not the guide alone", () => {
    expect(block).toMatch(
      /body:has\(\[data-print\]\)\s*\*:not\(:has\(\[data-print\]\)\):not\(\[data-print\], \[data-print\] \*\)\s*\{\s*display:\s*none\s*!important/,
    );
    expect(block).toMatch(
      /body:has\(\[data-print\]\) :has\(\[data-print\]\)\s*\{\s*display:\s*block\s*!important/,
    );
    // Scoped: a page with no printed document on it prints as the browser would.
    expect(block).not.toMatch(/^\s*\*:not\(/m);
  });

  it("starts each sheet after the first on a page of its own", () => {
    expect(block).toMatch(
      /\[data-print="sheet"\] \+ \[data-print="sheet"\]\s*\{\s*break-before:\s*page/,
    );
  });

  it("lays the sheet on its side without turning the guide, and fits the table to the page", () => {
    expect(block).toMatch(/\[data-print="sheet"\]\s*\{[^}]*page:\s*sheet/);
    expect(block).toMatch(/@page sheet\s*\{[^}]*size:\s*landscape/);
    expect(block).toMatch(/\[data-print="sheet"\] table\s*\{[^}]*min-width:\s*0\s*!important/);
  });

  it("never cuts a cow's row in two, and sets her tag at 14 point", () => {
    expect(block).toMatch(/\[data-print="sheet"\] tr\s*\{\s*break-inside:\s*avoid/);
    expect(block).toMatch(/\[data-print-part="cow"\]\s*\{\s*font-size:\s*14pt/);
  });

  it("keeps a row one line of handwriting tall, and her description small", () => {
    expect(block).toMatch(/\[data-print="sheet"\] tbody tr\s*\{\s*height:\s*9mm/);
    expect(block).toMatch(/\[data-print-part="detail"\]\s*\{\s*font-size:\s*9pt/);
  });

  it("lets a herd longer than a page break onto the next one", () => {
    // A box that scrolls is printed in one piece, and cut where the page ends.
    expect(block).toMatch(/\[data-print-part="scroll"\]\s*\{\s*overflow:\s*visible/);
    // The theme keeps every table whole; a 30-cow sheet then started on page two.
    expect(block).toMatch(/\[data-print="sheet"\] table\s*\{[^}]*break-inside:\s*auto/);
  });
});
