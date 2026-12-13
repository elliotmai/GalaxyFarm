import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Taps made on a barn screen with no signal (decision 100).
 *
 * What is pinned here is the promise the screen makes when it says "kept
 * here, and sent when it is back": the tap is on the device until the server
 * has answered it, it goes out in the order it was made with the time it was
 * made, and nothing is sent that the person took back first.
 */

const actions = vi.hoisted(() => ({
  setKioskChoreDone: vi.fn(),
  setKioskBarnStep: vi.fn(),
  logKioskEggs: vi.fn(),
  removeKioskEggs: vi.fn(),
  moveKioskAnimal: vi.fn(),
}));
const server = vi.hoisted(() => ({ answers: false }));
const sync = vi.hoisted(() => ({ syncNow: vi.fn(async () => {}), offline: false }));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/(kiosk)/kiosk/_actions", () => actions);
vi.mock("@/app/_components/refresh-on-open", () => ({
  serverAnswers: async () => server.answers,
}));
vi.mock("@/app/_components/sync-provider", () => ({
  useSyncEngine: () => ({ syncNow: sync.syncNow }),
  useSyncStatus: () => ({ offline: sync.offline }),
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { KeptTapsProvider, KioskSignal, keptShows, readKept, useKeptTaps, writeKept } =
  await import("../app/(kiosk)/kiosk/_components/kept-taps.js");

const TICK = { templateId: "01ARZ3NDEKTSV4RRFFQ69G5KT1", day: "2026-12-12T18:00:00.000Z" };
const NO_ANSWER = () => Promise.reject(new TypeError("Failed to fetch"));

let taps: ReturnType<typeof useKeptTaps>;
function Probe() {
  taps = useKeptTaps();
  return <KioskSignal />;
}

const view = (who = "screen-1") =>
  render(
    <ToastProvider>
      <KeptTapsProvider who={who}>
        <Probe />
      </KeptTapsProvider>
    </ToastProvider>,
  );

/** A tick sent from the board, as the board sends it. */
async function tick(done = true) {
  let result: Awaited<ReturnType<typeof taps.send>> | undefined;
  await act(async () => {
    result = await taps.send("chore", { ...TICK, done }, { row: done });
  });
  return result as Awaited<ReturnType<typeof taps.send>>;
}

const signalBack = () => act(async () => void window.dispatchEvent(new Event("online")));

beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  for (const action of Object.values(actions)) action.mockReset();
  sync.syncNow.mockClear();
  router.refresh.mockClear();
  server.answers = false;
  sync.offline = false;
});

describe("a tap on a barn screen", () => {
  it("goes straight through when the farm answers, on the server's clock", async () => {
    actions.setKioskChoreDone.mockResolvedValue({ ok: true, id: "row-1" });
    view();

    expect(await tick()).toEqual({ ok: true, id: "row-1" });
    // No time of its own: a live tap is stamped by the server.
    expect(actions.setKioskChoreDone).toHaveBeenCalledWith({ ...TICK, done: true });
    expect(readKept(window.localStorage, "screen-1")).toEqual([]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("is kept when the call gets no answer, and the top bar says one is waiting", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();

    const result = await tick();

    expect(result).toEqual({ ok: true, kept: expect.any(String) });
    expect(screen.getByRole("status")).toHaveTextContent("1 to send");
    // On the device, not only in this page: a restart does not lose it.
    expect(readKept(window.localStorage, "screen-1")).toHaveLength(1);
  });

  it("is sent when the signal is back, with the time it was tapped, then pulled", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();
    await tick();

    actions.setKioskChoreDone.mockResolvedValue({ ok: true, id: "row-1" });
    await signalBack();

    await waitFor(() => expect(taps.kept).toEqual([]));
    expect(actions.setKioskChoreDone).toHaveBeenLastCalledWith({
      ...TICK,
      done: true,
      at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });
    expect(sync.syncNow).toHaveBeenCalled();
    expect(readKept(window.localStorage, "screen-1")).toEqual([]);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("is kept when there is signal but the farm's records do not answer", async () => {
    actions.setKioskChoreDone.mockResolvedValue({ ok: false, error: "Try again.", again: true });
    view();

    expect(await tick()).toEqual({ ok: true, kept: expect.any(String) });
    expect(taps.kept).toHaveLength(1);
  });

  it("goes behind one that is already waiting, so the order holds", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();
    await tick(true);

    // The signal is back, but nothing has said so yet: the un-tick must not
    // overtake the tick it undoes.
    const sent: boolean[] = [];
    actions.setKioskChoreDone.mockImplementation(async (input: { done: boolean }) => {
      sent.push(input.done);
      return { ok: true, id: "row-1" };
    });
    expect(await tick(false)).toEqual({ ok: true, kept: expect.any(String) });

    await waitFor(() => expect(taps.kept).toEqual([]));
    expect(sent).toEqual([true, false]);
  });

  it("is dropped, and said so, when the farm refuses it", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();
    await tick();

    actions.setKioskChoreDone.mockResolvedValue({
      ok: false,
      error: "That chore is not on the list any more.",
    });
    await signalBack();

    expect(
      await screen.findByText(/was not saved\. That chore is not on the list any more\./),
    ).toBeInTheDocument();
    expect(taps.kept).toEqual([]);
  });

  it("stays when the farm's records do not answer", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();
    await tick();

    actions.setKioskChoreDone.mockResolvedValue({ ok: false, error: "Try again.", again: true });
    await signalBack();

    await waitFor(() => expect(actions.setKioskChoreDone).toHaveBeenCalledTimes(3));
    expect(taps.kept).toHaveLength(1);
    expect(readKept(window.localStorage, "screen-1")).toHaveLength(1);
  });

  it("is not sent once it has been taken back", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();
    const result = await tick();
    const id = "kept" in result ? result.kept : "";

    let gone = false;
    act(() => {
      gone = taps.takeBack(id);
    });
    expect(gone).toBe(true);
    expect(taps.takeBack("never-made")).toBe(false);

    actions.setKioskChoreDone.mockClear();
    actions.setKioskChoreDone.mockResolvedValue({ ok: true });
    await signalBack();

    expect(actions.setKioskChoreDone).not.toHaveBeenCalled();
    expect(readKept(window.localStorage, "screen-1")).toEqual([]);
  });

  it("is still held after a restart with no signal, and sent when it returns", async () => {
    writeKept(window.localStorage, "screen-1", [
      {
        id: "tap-1",
        kind: "eggs",
        input: { count: 12, id: "01ARZ3NDEKTSV4RRFFQ69G5KE1" },
        at: "2026-12-12T12:40:00.000Z",
        shows: {},
      },
    ]);
    actions.logKioskEggs.mockImplementation(NO_ANSWER);
    view();

    await waitFor(() => expect(taps.kept).toHaveLength(1));
    expect(screen.getByRole("status")).toHaveTextContent("1 to send");

    actions.logKioskEggs.mockResolvedValue({ ok: true, id: "01ARZ3NDEKTSV4RRFFQ69G5KE1" });
    await signalBack();

    await waitFor(() => expect(taps.kept).toEqual([]));
    // The same id and the time it was counted, so a second send is the same collection.
    expect(actions.logKioskEggs).toHaveBeenLastCalledWith({
      count: 12,
      id: "01ARZ3NDEKTSV4RRFFQ69G5KE1",
      at: "2026-12-12T12:40:00.000Z",
    });
  });

  it("belongs to the screen that made it", async () => {
    writeKept(window.localStorage, "screen-1", [
      { id: "tap-1", kind: "barn", input: {}, at: "2026-12-12T12:40:00.000Z", shows: {} },
    ] as never);
    view("screen-2");

    await act(async () => {});
    expect(taps.kept).toEqual([]);
    expect(actions.setKioskBarnStep).not.toHaveBeenCalled();
  });

  it("asks for the new build, once, when the server answers but the call does not", async () => {
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    server.answers = true;
    view();

    await tick();
    await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    await signalBack();
    await waitFor(() => expect(actions.setKioskChoreDone).toHaveBeenCalledTimes(3));

    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(taps.kept).toHaveLength(1);
  });
});

describe("the top bar's word on the signal", () => {
  it("says Offline, and how many taps are waiting", async () => {
    sync.offline = true;
    actions.setKioskChoreDone.mockImplementation(NO_ANSWER);
    view();

    expect(screen.getByRole("status")).toHaveTextContent(/^Offline$/);
    await tick();
    expect(screen.getByRole("status")).toHaveTextContent("Offline · 1 to send");
  });
});

describe("what is read back from the device", () => {
  it("is nothing when it cannot be read", () => {
    window.localStorage.setItem("gf:kiosk:kept-taps:screen-1", "{not json");
    expect(readKept(window.localStorage, "screen-1")).toEqual([]);

    window.localStorage.setItem(
      "gf:kiosk:kept-taps:screen-1",
      JSON.stringify([{ id: 1 }, { id: "a", kind: "wipe", input: {}, at: "", shows: {} }]),
    );
    expect(readKept(window.localStorage, "screen-1")).toEqual([]);
  });

  it("draws the latest tap on a row, by kind", () => {
    const tap = (kind: "chore" | "barn", shows: Record<string, boolean>, id: string) =>
      ({ id, kind, input: {}, at: "2026-12-12T12:40:00.000Z", shows }) as never;

    const shown = keptShows(
      [
        tap("chore", { a: true, b: true }, "1"),
        tap("barn", { a: false }, "2"),
        tap("chore", { a: false }, "3"),
      ],
      "chore",
    );

    expect([...shown]).toEqual([
      ["a", false],
      ["b", true],
    ]);
  });
});
