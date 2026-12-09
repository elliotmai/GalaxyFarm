import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import {
  adoptLegacyBare,
  parseHashList,
  Tabs,
  useHashList,
  useHashTab,
} from "@galaxy-farm/ui";

import {
  classChoices,
  classKeyOf,
  resolveClass,
} from "../app/(admin)/admin/animals/_components/animal-entries.js";

function go(path: string) {
  window.history.replaceState(null, "", path);
}

afterEach(() => go("/"));

describe("adoptLegacyBare: earlier bare parts become the keyed part, once", () => {
  it("moves a bare choice (#plan) into its keyed part (view=plan)", () => {
    go("/admin/feed#plan");
    expect(adoptLegacyBare("view", ["today", "plan", "shed"], "today")).toBe(
      "/admin/feed#view=plan",
    );
    expect(window.location.hash).toBe("#view=plan");
  });

  it("drops the bare part when the keyed one already exists, and the keyed one wins", () => {
    go("/admin/feed#view=shed&plan");
    adoptLegacyBare("view", ["today", "plan", "shed"], "today");
    expect(window.location.hash).toBe("#view=shed");
  });

  it("keeps a foreign token, and writes nothing for the default", () => {
    go("/admin/settings/trash#token=abc&animals");
    adoptLegacyBare("scope", ["everything", "animals", "birds"], "animals");
    expect(window.location.hash).toBe("#token=abc");
  });

  it("leaves a bare token that is not one of its own ids alone", () => {
    go("/admin/feed#breeding");
    expect(adoptLegacyBare("view", ["today", "plan", "shed"], "today")).toBeUndefined();
    expect(window.location.hash).toBe("#breeding");
  });

  it("does nothing when the address has no bare part", () => {
    go("/admin/feed#view=plan");
    expect(adoptLegacyBare("view", ["today", "plan"], "today")).toBeUndefined();
  });
});

describe("parseHashList: a multi-select is one part in a fixed order", () => {
  const ids = ["cattle", "feed", "chores"] as const;

  it("reads known names in the order of the list, dropping unknown and repeated ones", () => {
    expect(parseHashList("chores,cattle,nope,cattle", ids)).toEqual(["cattle", "chores"]);
  });

  it("reads nothing when the part is absent", () => {
    expect(parseHashList(undefined, ids)).toEqual([]);
  });
});

describe("the calendar: a view part and a module part share one address", () => {
  function Probe() {
    const [view, setView] = useHashTab<"week" | "month">(undefined, ["week", "month"], "week");
    const [modules, setModules] = useHashList<"cattle" | "feed">("module", ["cattle", "feed"]);
    return (
      <div>
        <button type="button" onClick={() => setView("month")}>
          Month
        </button>
        <button type="button" onClick={() => setModules([...modules, "cattle"])}>
          Cattle
        </button>
        <button type="button" onClick={() => setModules([])}>
          Everything
        </button>
        <p>
          view {view} modules {modules.join(",") || "none"}
        </p>
      </div>
    );
  }

  it("keeps the module when the view is chosen after it, and reads both back", async () => {
    const first = render(<Probe />);
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    await userEvent.click(screen.getByRole("button", { name: "Cattle" }));
    expect(window.location.hash).toBe("#month&module=cattle");
    first.unmount();

    render(<Probe />);
    expect(screen.getByText("view month modules cattle")).toBeTruthy();
  });

  it("clears only its own part when Everything is chosen", async () => {
    render(<Probe />);
    await userEvent.click(screen.getByRole("button", { name: "Month" }));
    await userEvent.click(screen.getByRole("button", { name: "Cattle" }));
    await userEvent.click(screen.getByRole("button", { name: "Everything" }));
    expect(window.location.hash).toBe("#month");
  });
});

describe("a controlled Tabs strip whose owner writes the address", () => {
  it("does not add a second part for the same choice", async () => {
    go("/admin/feed");
    function Screen() {
      const [view, setView] = useHashTab<string>("view", ["today", "plan"], "today");
      return (
        <Tabs
          label="Feed"
          tabs={[
            { id: "today", label: "Today" },
            { id: "plan", label: "Plan" },
          ]}
          activeTab={view}
          onTabChange={setView}
          hashKey="view"
          syncHash={false}
        >
          {() => <p>body</p>}
        </Tabs>
      );
    }
    render(<Screen />);
    await userEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect(window.location.hash).toBe("#view=plan");
  });
});

describe("animal classes: the address holds a key, and reads labels too", () => {
  const entries = [
    { kind: "Cow", classKey: "cow" },
    { kind: "Cow", classKey: "cow" },
    { kind: "Quail flock", classKey: "quail-flock" },
  ] as const;

  it("derives a stable hyphenated key from a label", () => {
    expect(classKeyOf("Cow")).toBe("cow");
    expect(classKeyOf("Quail flock")).toBe("quail-flock");
    expect(classKeyOf("  Bearded  dragon! ")).toBe("bearded-dragon");
  });

  it("lists each class once, by its label", () => {
    expect(classChoices(entries)).toEqual([
      { key: "cow", label: "Cow" },
      { key: "quail-flock", label: "Quail flock" },
    ]);
  });

  it("resolves the key, a legacy label in any case, and an unknown value to all", () => {
    const choices = classChoices(entries);
    expect(resolveClass("cow", choices)).toBe("cow");
    expect(resolveClass("Cow", choices)).toBe("cow");
    expect(resolveClass("COW", choices)).toBe("cow");
    expect(resolveClass("Quail flock", choices)).toBe("quail-flock");
    expect(resolveClass("Heifer", choices)).toBe("");
    expect(resolveClass(undefined, choices)).toBe("");
  });
});
