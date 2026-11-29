import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The Coop screen (spec §5.4 "Coop readers"): the coop drawn with who is on
 * each nest, every hen with where she probably is, and the tag list — read
 * from `/api/coop`, never the local store.
 */

const { ToastProvider } = await import("@galaxy-farm/ui");
const { CoopScreen } = await import("@/app/(admin)/admin/chickens/coop/_components/coop-screen");

const NOW = Date.now();
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

const SNAPSHOT = {
  connected: true,
  readAt: new Date(NOW).toISOString(),
  readers: [
    { name: "door", role: "door", lastSeenAt: at(-1), lastRssi: -46 },
    { name: "nest-1", role: "nest", lastSeenAt: at(-1), lastRssi: -35 },
    { name: "nest-2", role: "nest", lastSeenAt: at(-2), lastRssi: -80 },
  ],
  tags: [
    { tag: "11", label: "Disk 1", hen: "Henrietta", kind: "disk", active: true },
    { tag: "22", label: "Disk 2", hen: "Pepper", kind: "disk", active: true },
    { tag: "33", label: "Disk 3", hen: null, kind: "band", active: false },
  ],
  events: [
    {
      id: 4,
      reader: "door",
      role: "door",
      kind: "boot",
      tag: null,
      doorOpen: null,
      reads: 1,
      firstAt: at(-5),
      lastAt: at(-5),
    },
    {
      id: 3,
      reader: "door",
      role: "door",
      kind: "tag",
      tag: "22",
      doorOpen: null,
      reads: 2,
      firstAt: at(-10),
      lastAt: at(-10),
    },
    {
      id: 2,
      reader: "nest-1",
      role: "nest",
      kind: "tag",
      tag: "11",
      doorOpen: null,
      reads: 9,
      firstAt: at(-25),
      lastAt: at(-1),
    },
    {
      id: 1,
      reader: "nest-2",
      role: "nest",
      kind: "tag",
      tag: "22",
      doorOpen: null,
      reads: 9,
      firstAt: at(-90),
      lastAt: at(-60),
    },
  ],
};

function serve(body: unknown, status = 200) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderScreen(canEdit = true) {
  return render(
    <ToastProvider>
      <CoopScreen canEdit={canEdit} />
    </ToastProvider>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("CoopScreen", () => {
  it("says the readers are not connected when Hive's login is not set", async () => {
    serve({ connected: false });
    renderScreen();
    expect(await screen.findByText("The coop readers aren't connected")).toBeInTheDocument();
  });

  it("draws who is on each nest and where every hen probably is", async () => {
    serve(SNAPSHOT);
    renderScreen();
    const coop = await screen.findByRole("figure", { name: "The coop now" });
    expect(within(coop).getByText("Henrietta")).toBeInTheDocument();
    expect(within(coop).getByText("1 probably out")).toBeInTheDocument();
    expect(screen.getByText("On Nest 1")).toBeInTheDocument();
    expect(screen.getByText("Probably out")).toBeInTheDocument();
    // The retired tag is not a hen.
    expect(screen.queryByText("Disk 3")).not.toBeInTheDocument();
  });

  it("opens a hen's week from her row", async () => {
    serve(SNAPSHOT);
    renderScreen();
    await userEvent.click(await screen.findByRole("button", { name: /Pepper/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Nest 2, 30 min")).toBeInTheDocument();
    expect(within(sheet).getByText("Through the door")).toBeInTheDocument();
  });

  it("lists activity in words, with restarts tucked away", async () => {
    serve(SNAPSHOT);
    renderScreen();
    await userEvent.click(await screen.findByRole("tab", { name: "Activity" }));
    expect(screen.getByText("Pepper went through the door")).toBeInTheDocument();
    expect(screen.getByText("Henrietta sat 24 min on Nest 1")).toBeInTheDocument();
    expect(screen.queryByText("The door reader restarted")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show reader restarts (1)" }));
    expect(screen.getByText("The door reader restarted")).toBeInTheDocument();
  });

  it("shows reader health and the tag list, with editing only for writers", async () => {
    serve(SNAPSHOT);
    renderScreen(false);
    await userEvent.click(await screen.findByRole("tab", { name: "Readers" }));
    expect(screen.getByText(/weak signal/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Tags" }));
    expect(screen.getByText("Retired")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("saves a new tag through the API", async () => {
    const fetchMock = serve(SNAPSHOT);
    renderScreen();
    await userEvent.click(await screen.findByRole("tab", { name: "Tags" }));
    await userEvent.click(screen.getByRole("button", { name: "Add a tag" }));
    const sheet = await screen.findByRole("dialog");
    await userEvent.type(within(sheet).getByLabelText(/Tag number/), "4177952");
    await userEvent.type(within(sheet).getByLabelText(/^Hen/), "Marigold");
    await userEvent.click(within(sheet).getByRole("button", { name: "Add tag" }));
    const post = (fetchMock.mock.calls as unknown as [string, RequestInit | undefined][]).find(
      ([, init]) => init?.method === "POST",
    );
    expect(post?.[0]).toBe("/api/coop");
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      tag: "4177952",
      hen: "Marigold",
      label: null,
      kind: "band",
      active: true,
    });
  });

  it("refuses a tag number that is already on the list", async () => {
    serve(SNAPSHOT);
    renderScreen();
    await userEvent.click(await screen.findByRole("tab", { name: "Tags" }));
    await userEvent.click(screen.getByRole("button", { name: "Add a tag" }));
    const sheet = await screen.findByRole("dialog");
    await userEvent.type(within(sheet).getByLabelText(/Tag number/), "22");
    await userEvent.click(within(sheet).getByRole("button", { name: "Add tag" }));
    expect(within(sheet).getByText(/already on the list/)).toBeInTheDocument();
  });

  it("says when Hive is not answering", async () => {
    serve({ connected: true, error: "unreachable" }, 503);
    renderScreen();
    expect(await screen.findByText("Hive isn't answering")).toBeInTheDocument();
  });
});
