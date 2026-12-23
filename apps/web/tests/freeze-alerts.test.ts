import { describe, expect, it } from "vitest";

import {
  coverAlert,
  faucetAlert,
  type HourlyWeather,
  type Ulid,
  type WaterSource,
} from "@galaxy-farm/core";

const TZ = "America/Chicago";
const NOW = new Date("2026-12-24T00:20:00Z"); // 6:20 PM CST on Dec 23
const SETTINGS = { faucetDripF: 32, hardFreezeF: 28, prolongedFreezeHours: 12 };

function series(temps: number[], start = NOW): HourlyWeather[] {
  return temps.map((temperatureF, i) => ({
    at: new Date(start.getTime() + i * 3_600_000),
    temperatureF,
  }));
}
const flat = (n: number, t: number) => Array.from({ length: n }, () => t);

const TANK = "01ARZ3NDEKTSV4RRFFQ69G5W01" as Ulid;
const ZONE = "01ARZ3NDEKTSV4RRFFQ69G5Z01" as Ulid;
const zones = [{ id: ZONE, name: "Pen 1", waterSourceIds: [TANK], active: true }];
const tank = (cover: "none" | "off" | "on") =>
  ({
    id: TANK,
    name: "North Tank",
    type: "static_tank",
    hasHeater: false,
    cover,
    active: true,
  }) as unknown as WaterSource;

describe("faucetAlert", () => {
  it("fires when tonight reaches freezing", () => {
    const hourly = series([40, 36, 33, 31, 30, ...flat(20, 45)]);
    expect(faucetAlert(hourly, NOW, TZ, SETTINGS)?.lowF).toBe(30);
  });
  it("is quiet when tonight stays above freezing", () => {
    expect(faucetAlert(series(flat(24, 36)), NOW, TZ, SETTINGS)).toBeUndefined();
  });
  it("ignores a freeze after 8 AM tomorrow", () => {
    // 6:20 PM + 14h = 8:20 AM
    expect(
      faucetAlert(series([...flat(14, 40), ...flat(10, 25)]), NOW, TZ, SETTINGS),
    ).toBeUndefined();
  });
});

describe("coverAlert", () => {
  it("fires for a hard freeze", () => {
    const a = coverAlert(
      series([40, 30, 26, 30, ...flat(20, 45)]),
      [tank("off")],
      zones,
      NOW,
      SETTINGS,
    );
    expect(a?.kind).toBe("hard");
  });
  it("fires for a prolonged freeze that never gets hard", () => {
    const a = coverAlert(
      series([...flat(14, 30), ...flat(10, 45)]),
      [tank("off")],
      zones,
      NOW,
      SETTINGS,
    );
    expect(a?.kind).toBe("prolonged");
  });
  it("is quiet for an ordinary overnight freeze", () => {
    expect(
      coverAlert(series([...flat(8, 30), ...flat(16, 45)]), [tank("off")], zones, NOW, SETTINGS),
    ).toBeUndefined();
  });
  it("is quiet when the cover is already on or there is none", () => {
    const hard = series([26, ...flat(23, 26)]);
    expect(coverAlert(hard, [tank("on")], zones, NOW, SETTINGS)).toBeUndefined();
    expect(coverAlert(hard, [tank("none")], zones, NOW, SETTINGS)).toBeUndefined();
  });
});
