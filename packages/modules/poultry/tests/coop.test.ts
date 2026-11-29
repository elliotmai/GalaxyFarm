import { describe, expect, it } from "vitest";

import {
  coopTagSchema,
  henHistory,
  henName,
  hensNow,
  isLongSit,
  longSitsOn,
  readerStatus,
  signalWord,
  whereabouts,
  type CoopEvent,
  type CoopReader,
  type CoopSnapshot,
  type CoopTag,
} from "../src/domain/coop.js";

/** Coop readers (spec §5.4). */

const NOW = new Date(2026, 10, 29, 15, 0, 0);
const min = (n: number) => new Date(NOW.getTime() + n * 60_000);

let next = 1;
function visit(
  reader: string,
  tag: string | null,
  from: number,
  to: number = from,
  kind: CoopEvent["kind"] = "tag",
): CoopEvent {
  return {
    id: next++,
    reader,
    role: reader === "door" ? "door" : "nest",
    kind,
    tag,
    doorOpen: null,
    reads: 1,
    firstAt: min(from),
    lastAt: min(to),
  };
}

const tag = (n: string, hen: string | null = null, active = true): CoopTag => ({
  tag: n,
  label: `Disk ${n}`,
  hen,
  kind: "disk",
  active,
});

const reader = (name: string, lastSeen: Date | null = min(-5)): CoopReader => ({
  name,
  role: name === "door" ? "door" : "nest",
  lastSeenAt: lastSeen,
  lastRssi: -45,
});

describe("henName", () => {
  it("prefers the hen, then the label, then the number", () => {
    expect(henName(tag("1", "Henrietta"))).toBe("Henrietta");
    expect(henName(tag("1"))).toBe("Disk 1");
    expect(henName({ tag: "7", label: null, hen: "  " })).toBe("Tag 7");
  });
});

describe("whereabouts", () => {
  it("is on a nest while the nest is still reading her", () => {
    const where = whereabouts("1", [visit("nest-2", "1", -20, -1)], NOW);
    expect(where).toEqual({ state: "nest", reader: "nest-2", since: min(-20) });
  });

  it("is probably in after leaving a nest without a door pass", () => {
    expect(whereabouts("1", [visit("nest-2", "1", -40, -20)], NOW)).toMatchObject({
      state: "in",
      sure: false,
    });
  });

  it("flips at each door pass once a nest read anchors her", () => {
    const events = [visit("nest-1", "1", -90, -60), visit("door", "1", -50)];
    expect(whereabouts("1", events, NOW)).toMatchObject({ state: "out", since: min(-50) });
    const back = [...events, visit("door", "1", -10)];
    expect(whereabouts("1", back, NOW)).toMatchObject({ state: "in", since: min(-10) });
  });

  it("says nothing from door passes alone", () => {
    expect(whereabouts("1", [visit("door", "1", -30)], NOW)).toEqual({ state: "unknown" });
    expect(whereabouts("1", [], NOW)).toEqual({ state: "unknown" });
  });

  it("ignores other hens and restarts", () => {
    const events = [visit("nest-1", "2", -5, -1), visit("door", null, -2, -2, "boot")];
    expect(whereabouts("1", events, NOW)).toEqual({ state: "unknown" });
  });
});

describe("hensNow", () => {
  const snapshot: CoopSnapshot = {
    readers: [],
    tags: [tag("1", "Zelda"), tag("2", "Amy"), tag("3", "Old", false)],
    events: [visit("nest-1", "1", -30, -1), visit("nest-2", "2", -300, -280)],
    readAt: NOW,
  };

  it("lists active tags, hens on a nest first", () => {
    const hens = hensNow(snapshot, NOW);
    expect(hens.map((hen) => hen.name)).toEqual(["Zelda", "Amy"]);
    expect(hens[0]?.sitsToday).toBe(1);
    expect(hens[1]?.lastSeenAt).toEqual(min(-280));
  });
});

describe("long sits", () => {
  it("counts nest visits of fifteen minutes or more", () => {
    expect(isLongSit(visit("nest-1", "1", -20, -5))).toBe(true);
    expect(isLongSit(visit("nest-1", "1", -20, -6))).toBe(false);
    expect(isLongSit(visit("door", "1", -60, 0))).toBe(false);
  });

  it("totals today's sits across the flock", () => {
    const yesterday = visit("nest-1", "1", -24 * 60 - 60, -24 * 60 - 30);
    const events = [visit("nest-1", "1", -60, -30), visit("nest-3", "2", -50, -20), yesterday];
    expect(longSitsOn(events, NOW)).toBe(2);
  });
});

describe("henHistory", () => {
  it("groups her visits by day, newest first", () => {
    const events = [
      visit("nest-1", "1", -60, -30),
      visit("door", "1", -20),
      visit("nest-2", "1", -24 * 60, -24 * 60 + 5),
      visit("door", "2", -10),
    ];
    const days = henHistory("1", events);
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ doorPasses: 1, nestMinutes: 30, longSits: 1 });
    expect(days[0]?.visits[0]?.reader).toBe("door");
    expect(days[1]).toMatchObject({ doorPasses: 0, nestMinutes: 5, longSits: 0 });
  });
});

describe("readerStatus", () => {
  it("flags a reader restarting over and over, or silent for a day", () => {
    const snapshot: CoopSnapshot = {
      readers: [
        reader("nest-1"),
        reader("door"),
        reader("nest-2", min(-25 * 60)),
        reader("nest-3", null),
      ],
      tags: [],
      events: [-50, -30, -10, -90].map((at) => visit("door", null, at, at, "boot")),
      readAt: NOW,
    };
    const status = readerStatus(snapshot, NOW);
    expect(status.map((s) => [s.reader.name, s.health])).toEqual([
      ["door", "restarting"],
      ["nest-1", "ok"],
      ["nest-2", "quiet"],
      ["nest-3", "never"],
    ]);
    expect(status[0]?.restartsLastHour).toBe(3);
  });

  it("describes signal in words", () => {
    expect(signalWord(-40)).toBe("strong signal");
    expect(signalWord(-65)).toBe("fair signal");
    expect(signalWord(-80)).toBe("weak signal");
    expect(signalWord(null)).toBe("no signal reading");
  });
});

describe("coopTagSchema", () => {
  it("takes a tag the way Hive's table does", () => {
    expect(
      coopTagSchema.safeParse({
        tag: " 4177952 ",
        label: "Disk 1",
        hen: "Amy",
        kind: "disk",
        active: true,
      }).success,
    ).toBe(true);
    expect(
      coopTagSchema.safeParse({ tag: "12ab", label: null, hen: null, kind: "band", active: true })
        .success,
    ).toBe(false);
  });
});
