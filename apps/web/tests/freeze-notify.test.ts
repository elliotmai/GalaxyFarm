import { describe, expect, it, vi } from "vitest";

import { sendFreezeAlert } from "../lib/freeze-notify.js";

const ALERT = { title: "Freeze tonight", detail: "Drip the faucets" };
const HIVE = { key: "k".repeat(24), origin: "https://hive.test", click: "https://x/admin" };

function fetcher(hive: number) {
  return vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u.startsWith("https://hive.test")) {
      return new Response(JSON.stringify({ sent: 1 }), { status: hive });
    }
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
}

describe("sendFreezeAlert", () => {
  it("goes through Hive and not to the owner topic when Hive reaches the person", async () => {
    const f = fetcher(200);
    const n = await sendFreezeAlert(["a@x.com"], ALERT, {
      hive: HIVE,
      ownerTopic: "owner-topic",
      allowed: async () => true,
      fetcher: f,
    });
    expect(n).toBe(1);
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it("falls back to the owner ntfy topic when Hive fails, never email", async () => {
    const f = fetcher(500);
    const n = await sendFreezeAlert(["a@x.com"], ALERT, {
      hive: HIVE,
      ownerTopic: "owner-topic",
      allowed: async () => true,
      fetcher: f,
    });
    expect(n).toBe(1);
    const urls = (f as unknown as ReturnType<typeof vi.fn>).mock.calls.map((c) => String(c[0]));
    expect(urls).toEqual(["https://hive.test/api/notify", "https://ntfy.sh"]);
  });

  it("sends nothing to someone who turned push off", async () => {
    const f = fetcher(200);
    const n = await sendFreezeAlert(["a@x.com"], ALERT, {
      hive: HIVE,
      ownerTopic: "owner-topic",
      allowed: async () => false,
      fetcher: f,
    });
    expect(n).toBe(0);
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });
});
