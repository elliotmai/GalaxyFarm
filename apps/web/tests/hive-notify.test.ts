import { describe, expect, it, vi } from "vitest";

import type { Notifier } from "@galaxy-farm/core";

import { hiveConfig, phoneNotifier, sendToHive } from "@/lib/hive-notify";

const CONFIG = {
  key: "k".repeat(32),
  origin: "https://hive.example.invalid",
  click: "https://farm.example.invalid/admin",
};
const MESSAGE = {
  to: "eli@example.invalid",
  subject: "Freeze tonight",
  body: "Cover the tanks.",
  trigger: "tank_freeze_warning" as const,
};

const answer = (status: number, body: unknown = {}) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("hiveConfig", () => {
  it("is nothing without a key, and defaults Hive's address", () => {
    expect(hiveConfig({})).toBeUndefined();
    expect(hiveConfig({ HIVE_NOTIFY_KEY: "k".repeat(32) })?.origin).toBe(
      "https://hive.flyingdoublemranch.com",
    );
  });
});

describe("sendToHive", () => {
  it("names the person by email, as GalaxyFarm, with the key in its header", async () => {
    const fetcher = answer(200, { sent: 1, failed: 0, queued: 0, skipped: 0 });
    expect(await sendToHive(CONFIG, MESSAGE, fetcher as unknown as typeof fetch)).toEqual({
      reached: true,
    });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://hive.example.invalid/api/notify");
    expect((init.headers as Record<string, string>)["x-hive-notify-key"]).toBe(CONFIG.key);
    expect(JSON.parse(String(init.body))).toMatchObject({
      to: { email: MESSAGE.to },
      app: "galaxyfarm",
      title: "Freeze tonight",
      message: "Cover the tanks.",
    });
  });

  it("counts a held or muted notification as reached, and no Hive account as not", async () => {
    expect(
      await sendToHive(
        CONFIG,
        MESSAGE,
        answer(200, { sent: 0, queued: 1 }) as unknown as typeof fetch,
      ),
    ).toEqual({ reached: true });
    expect(
      await sendToHive(
        CONFIG,
        MESSAGE,
        answer(200, { sent: 0, skipped: 1 }) as unknown as typeof fetch,
      ),
    ).toEqual({ reached: true });
    expect(await sendToHive(CONFIG, MESSAGE, answer(404) as unknown as typeof fetch)).toEqual({
      reached: false,
    });
    await expect(
      sendToHive(CONFIG, MESSAGE, answer(502) as unknown as typeof fetch),
    ).rejects.toThrow(/502/);
  });
});

describe("phoneNotifier", () => {
  const webPush = (): Notifier & { send: ReturnType<typeof vi.fn> } => ({
    send: vi.fn(async () => ({ id: "wp" })),
  });

  it("is web push alone without Hive", () => {
    const wp = webPush();
    expect(phoneNotifier(undefined, wp)).toBe(wp);
  });

  it("does not also web-push someone Hive reached", async () => {
    const wp = webPush();
    await phoneNotifier(CONFIG, wp, answer(200, { sent: 1 }) as unknown as typeof fetch)?.send(
      MESSAGE,
    );
    expect(wp.send).not.toHaveBeenCalled();
  });

  it("falls back to web push for someone not in Hive, or when Hive is down", async () => {
    const wp = webPush();
    await phoneNotifier(CONFIG, wp, answer(404) as unknown as typeof fetch)?.send(MESSAGE);
    await phoneNotifier(CONFIG, wp, answer(503) as unknown as typeof fetch)?.send(MESSAGE);
    expect(wp.send).toHaveBeenCalledTimes(2);
  });

  it("reports Hive being down when there is nothing to fall back on", async () => {
    await expect(
      phoneNotifier(CONFIG, undefined, answer(503) as unknown as typeof fetch)?.send(MESSAGE),
    ).rejects.toThrow(/503/);
  });
});
