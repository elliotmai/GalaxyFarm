import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  adoptLegacyQuery,
  HASH_EVENT,
  readHashValue,
  SEARCH_HASH_LIMIT,
  SEARCH_WRITE_DELAY_MS,
  setHashValue,
  Tabs,
  useHashFlag,
  useHashSearch,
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

  describe("a default that depends on the data (writeDefault)", () => {
    // The breeding group opens on Heats while a cow needs breeding, and on the
    // run sheet otherwise. The default moves with the data, so a tap must land
    // in the hash even when it is the default of the moment.
    it("writes the tab a tap chooses, when that tab is the default", async () => {
      go("/x");
      render(
        <Tabs label="Group" tabs={TABS} defaultTab="herd" writeDefault>
          {(id) => <p>panel {id}</p>}
        </Tabs>,
      );
      await userEvent.click(screen.getByRole("tab", { name: "Cattle" }));
      expect(window.location.hash).toBe("#herd");
      expect(selectedTab()).toBe("Cattle");
    });

    it("writes the default-of-the-moment too, when the data default is Heats", async () => {
      go("/x");
      render(
        <Tabs label="Group" tabs={TABS} defaultTab="breeding" writeDefault>
          {(id) => <p>panel {id}</p>}
        </Tabs>,
      );
      await userEvent.click(screen.getByRole("tab", { name: "Cattle" }));
      expect(window.location.hash).toBe("#herd");
      await userEvent.click(screen.getByRole("tab", { name: "Breeding" }));
      expect(window.location.hash).toBe("#breeding");
    });

    it("writes a tap after the data default moves on a later render", async () => {
      go("/x");
      const { rerender } = render(
        <Tabs label="Group" tabs={TABS} defaultTab="herd" writeDefault>
          {(id) => <p>panel {id}</p>}
        </Tabs>,
      );
      rerender(
        <Tabs label="Group" tabs={TABS} defaultTab="breeding" writeDefault>
          {(id) => <p>panel {id}</p>}
        </Tabs>,
      );
      await userEvent.click(screen.getByRole("tab", { name: "Breeding" }));
      expect(window.location.hash).toBe("#breeding");
    });

    it("opens on the hash after a reload even when the data default has moved", () => {
      go("/x#herd");
      render(
        <Tabs label="Group" tabs={TABS} defaultTab="breeding" writeDefault>
          {(id) => <p>panel {id}</p>}
        </Tabs>,
      );
      expect(selectedTab()).toBe("Cattle");
    });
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

describe("writing a value", () => {
  it("encodes the value, so a search with separators cannot split the hash", () => {
    const body = writeHashValue("", "q", "tom & jerry = 1#2", []);
    expect(body).toBe("q=tom%20%26%20jerry%20%3D%201%232");
    expect(readHashValue(`#${body}`, "q")).toBe("tom & jerry = 1#2");
  });

  it("leaves plain ids as they are", () => {
    expect(writeHashValue("", "status", "passed", [])).toBe("status=passed");
    expect(writeHashValue("", undefined, "breeding", [])).toBe("breeding");
  });
});

describe("useHashFlag", () => {
  function Switch({ name }: { name: string }) {
    const [on, set] = useHashFlag(name);
    return (
      <button type="button" aria-pressed={on} onClick={() => set(!on)}>
        archived {on ? "on" : "off"}
      </button>
    );
  }

  it("writes key=on when switched on, and no part at all when switched off", async () => {
    go("/admin/animals");
    render(<Switch name="archived" />);
    await userEvent.click(screen.getByRole("button", { name: "archived off" }));
    expect(window.location.hash).toBe("#archived=on");
    expect(screen.getByRole("button", { name: "archived on" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "archived on" }));
    expect(window.location.hash).toBe("");
  });

  it("opens on for a link that carries the switch", () => {
    go("/admin/animals#archived=on");
    render(<Switch name="archived" />);
    expect(screen.getByRole("button", { name: "archived on" })).toBeInTheDocument();
  });
});

describe("useHashSearch", () => {
  function Search({ name = "q" }: { name?: string }) {
    const [text, setText] = useHashSearch(name);
    return (
      <>
        <label>
          Find
          <input value={text} onChange={(event) => setText(event.target.value)} />
        </label>
        <p>shown:{text}</p>
      </>
    );
  }

  afterEach(() => {
    vi.useRealTimers();
  });

  it("narrows as you type, but writes the hash only after a pause", () => {
    vi.useFakeTimers();
    go("/admin/cattle");
    render(<Search />);
    const input = screen.getByLabelText("Find");
    fireEvent.change(input, { target: { value: "Cas" } });
    fireEvent.change(input, { target: { value: "Cass" } });
    expect(screen.getByText("shown:Cass")).toBeInTheDocument();
    expect(window.location.hash).toBe("");

    act(() => {
      vi.advanceTimersByTime(SEARCH_WRITE_DELAY_MS);
    });
    expect(window.location.hash).toBe("#q=Cass");
  });

  it("is seeded from the hash after mount, and clears its part when emptied", () => {
    vi.useFakeTimers();
    go("/admin/cattle#q=Orion");
    render(<Search />);
    expect(screen.getByText("shown:Orion")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(SEARCH_WRITE_DELAY_MS);
    });
    expect(window.location.hash).toBe("");
  });

  it("removes its part rather than hold text longer than the limit", () => {
    vi.useFakeTimers();
    go("/admin/cattle#q=short");
    render(<Search />);
    const long = "x".repeat(SEARCH_HASH_LIMIT + 1);
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: long } });
    act(() => {
      vi.advanceTimersByTime(SEARCH_WRITE_DELAY_MS);
    });
    expect(window.location.hash).toBe("");
    expect(screen.getByText(`shown:${long}`)).toBeInTheDocument();
  });

  it("follows Back, but leaves a foreign token alone", () => {
    vi.useFakeTimers();
    go("/x#token=abc&q=one");
    render(<Search />);
    expect(screen.getByText("shown:one")).toBeInTheDocument();
    act(() => {
      go("/x#token=abc&q=two");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(screen.getByText("shown:two")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "" } });
    act(() => {
      vi.advanceTimersByTime(SEARCH_WRITE_DELAY_MS);
    });
    expect(window.location.hash).toBe("#token=abc");
  });

  it("renders the empty box on the server, whatever the hash says", () => {
    go("/x#q=Orion");
    const html = renderToString(<Search />);
    expect(html).toContain("shown:</p>");
  });
});

describe("old ? links carried into the hash", () => {
  it("copies a legacy query value into the hash and takes it off the query", () => {
    go("/admin/animals?where=zone1&sex=female&next=%2Fx");
    adoptLegacyQuery([
      ["where", "where"],
      ["sex", "sex"],
      ["class", "class"],
    ]);
    expect(window.location.pathname).toBe("/admin/animals");
    expect(window.location.search).toBe("?next=%2Fx");
    expect(window.location.hash).toBe("#where=zone1&sex=female");
  });

  it("lets the hash win when it already holds the strip", () => {
    go("/admin/animals?sex=female#sex=male");
    adoptLegacyQuery([["sex", "sex"]]);
    expect(window.location.search).toBe("");
    expect(window.location.hash).toBe("#sex=male");
  });

  it("maps a legacy tab onto the bare strip, and keeps a foreign token", () => {
    go("/admin/chickens/eggs?tab=trends#token=abc");
    adoptLegacyQuery([["tab", undefined]]);
    expect(window.location.search).toBe("");
    expect(readHashValue(window.location.hash, undefined)).toBe("trends");
    expect(readHashValue(window.location.hash, "token")).toBe("abc");
  });

  it("leaves the address alone when there is no legacy name in it", () => {
    go("/admin/feed?other=1#view=plan");
    adoptLegacyQuery([["view", "view"]]);
    expect(window.location.search).toBe("?other=1");
    expect(window.location.hash).toBe("#view=plan");
  });
});
