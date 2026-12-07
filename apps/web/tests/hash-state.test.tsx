import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  HASH_EVENT,
  readHashValue,
  setHashValue,
  Tabs,
  useHashTab,
  writeHashValue,
} from "@galaxy-farm/ui";

const TABS = [
  { id: "herd", label: "Cattle" },
  { id: "breeding", label: "Breeding" },
  { id: "notes", label: "Notes" },
];

function selectedTab(): string {
  const selected = screen
    .getAllByRole("tab")
    .find((tab) => tab.getAttribute("aria-selected") === "true");
  return selected?.textContent ?? "";
}

function go(path: string) {
  window.history.replaceState(null, "", path);
}

afterEach(() => {
  go("/");
});

describe("reading and writing the hash", () => {
  it("reads a bare part for the strip with no key", () => {
    expect(readHashValue("#breeding", undefined)).toBe("breeding");
    expect(readHashValue("#breeding", "history")).toBeUndefined();
  });

  it("reads key=value parts for a keyed strip, and leaves other parts alone", () => {
    expect(readHashValue("#herd&history=used", "history")).toBe("used");
    expect(readHashValue("#token=abc", undefined)).toBeUndefined();
    expect(readHashValue("#token=abc", "token")).toBe("abc");
    expect(readHashValue("", undefined)).toBeUndefined();
  });

  it("writes a value, replacing only its own part and keeping foreign ones", () => {
    expect(writeHashValue("#token=abc", undefined, "breeding", ["herd", "breeding"])).toBe(
      "token=abc&breeding",
    );
    expect(writeHashValue("#herd&token=abc", undefined, undefined, ["herd", "breeding"])).toBe(
      "token=abc",
    );
    expect(writeHashValue("#history=used&herd", "history", "types", ["herd"])).toBe(
      "herd&history=types",
    );
  });

  it("writes nothing for the default: an empty hash, no trailing #", () => {
    go("/admin/x?a=1#herd");
    setHashValue(undefined, undefined, ["herd"]);
    expect(window.location.hash).toBe("");
    expect(window.location.href).toBe(`${window.location.origin}/admin/x?a=1`);
  });

  it("replaces the entry instead of adding one, keeps the query, and announces the change", () => {
    go("/admin/customers/c1?q=1");
    const before = window.history.length;
    const heard = vi.fn();
    window.addEventListener(HASH_EVENT, heard);
    try {
      setHashValue(undefined, "breeding", ["breeding", "notes"]);
      setHashValue(undefined, "notes", ["breeding", "notes"]);
    } finally {
      window.removeEventListener(HASH_EVENT, heard);
    }
    expect(window.history.length).toBe(before);
    expect(window.location.pathname).toBe("/admin/customers/c1");
    expect(window.location.search).toBe("?q=1");
    expect(window.location.hash).toBe("#notes");
    expect(heard).toHaveBeenCalledTimes(2);
  });
});

describe("useHashTab", () => {
  function Probe({
    ids = ["herd", "breeding"],
    fallback = "herd",
  }: {
    ids?: string[];
    fallback?: string;
  }) {
    const [active, select] = useHashTab(undefined, ids, fallback);
    return (
      <div>
        <p>active:{active}</p>
        {ids.map((id) => (
          <button key={id} onClick={() => select(id)}>
            {id}
          </button>
        ))}
      </div>
    );
  }

  it("opens on the hash it is given, and falls back for an unknown id", () => {
    go("/admin/customers/c1#breeding");
    const { unmount } = render(<Probe />);
    expect(screen.getByText("active:breeding")).toBeInTheDocument();
    unmount();

    go("/admin/customers/c1#nonsense");
    render(<Probe />);
    expect(screen.getByText("active:herd")).toBeInTheDocument();
  });

  it("writes the hash on select, and clears it on the default", async () => {
    go("/admin/customers/c1");
    render(<Probe />);
    await userEvent.click(screen.getByRole("button", { name: "breeding" }));
    expect(window.location.hash).toBe("#breeding");
    expect(screen.getByText("active:breeding")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "herd" }));
    expect(window.location.hash).toBe("");
    expect(screen.getByText("active:herd")).toBeInTheDocument();
  });

  it("follows Back and manual edits to the hash", () => {
    go("/admin/customers/c1#breeding");
    render(<Probe />);
    act(() => {
      go("/admin/customers/c1");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByText("active:herd")).toBeInTheDocument();
  });
});

describe("the Tabs strip", () => {
  it("opens on the tab the hash names, and calls onTabChange so a parent follows", () => {
    go("/admin/customers/c1#breeding");
    const onTabChange = vi.fn();
    render(
      <Tabs label="Customer sections" tabs={TABS} activeTab="herd" onTabChange={onTabChange}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    expect(onTabChange).toHaveBeenCalledWith("breeding");
  });

  it("uncontrolled: opens on the hash, and shows the matching panel", () => {
    go("/x#notes");
    render(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    expect(selectedTab()).toBe("Notes");
    expect(screen.getByText("panel notes")).toBeInTheDocument();
  });

  it("writes the hash on a tap, and does not add a history entry", async () => {
    go("/x");
    const before = window.history.length;
    render(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Breeding" }));
    expect(window.location.hash).toBe("#breeding");
    expect(window.history.length).toBe(before);
    expect(selectedTab()).toBe("Breeding");
  });

  it("clears the hash when the default tab is chosen", async () => {
    go("/x#breeding");
    render(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Cattle" }));
    expect(window.location.hash).toBe("");
    expect(selectedTab()).toBe("Cattle");
  });

  it("ignores an unknown id in the hash and leaves it in place", () => {
    go("/x#nonsense");
    render(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    expect(selectedTab()).toBe("Cattle");
    expect(window.location.hash).toBe("#nonsense");
  });

  it("leaves another part of the hash alone (a sign-in token)", async () => {
    go("/x#token=abc");
    render(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    expect(selectedTab()).toBe("Cattle");
    await userEvent.click(screen.getByRole("tab", { name: "Notes" }));
    expect(window.location.hash).toBe("#token=abc&notes");
  });

  it("keeps two keyed strips on one page apart", async () => {
    go("/x#herd&history=used");
    render(
      <>
        <Tabs label="Outer" tabs={TABS}>
          {(id) => (
            <Tabs
              label="Inner"
              tabs={[
                { id: "used", label: "Used" },
                { id: "types", label: "Types" },
              ]}
              hashKey="history"
            >
              {(inner) => (
                <p>
                  outer {id} inner {inner}
                </p>
              )}
            </Tabs>
          )}
        </Tabs>
      </>,
    );
    const inner = screen.getByRole("tablist", { name: "Inner" });
    expect(within(inner).getByRole("tab", { name: "Used" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(within(inner).getByRole("tab", { name: "Types" }));
    expect(window.location.hash).toBe("#herd&history=types");
    const outer = screen.getByRole("tablist", { name: "Outer" });
    expect(within(outer).getByRole("tab", { name: "Cattle" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("can be kept out of the URL", async () => {
    go("/x");
    render(
      <Tabs label="Sections" tabs={TABS} syncHash={false}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    await userEvent.click(screen.getByRole("tab", { name: "Breeding" }));
    expect(selectedTab()).toBe("Breeding");
    expect(window.location.hash).toBe("");
  });

  it("still opens on a legacy ?tab= link when the hash names nothing", () => {
    go("/x?tab=notes");
    render(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    expect(selectedTab()).toBe("Notes");
    expect(window.location.hash).toBe("");
  });

  it("renders the default tab on the server, whatever the hash says", () => {
    go("/x#breeding");
    const html = renderToString(
      <Tabs label="Sections" tabs={TABS}>
        {(id) => <p>panel {id}</p>}
      </Tabs>,
    );
    expect(html).toMatch(/aria-selected="true"[^>]*>Cattle</);
    expect(html).not.toContain("breeding</p>");
  });
});
