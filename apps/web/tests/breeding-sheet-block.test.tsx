import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Attachment, Contact, Ulid } from "@galaxy-farm/core";
import type { BreedingGroup, BreedingRecord, GroupDropOff } from "@galaxy-farm/module-cattle";

import type { GroupApi } from "../app/(admin)/admin/cattle/group/_components/use-group";

/**
 * His breeding sheet on an owner's card (AI-R17, AI-R3; spec decision 96):
 * the photo of the filled sheet is added there and read there, and each cow
 * bred this round takes her bull from it. Every name here is made up.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FC1" as Ulid;
const OTHER_OWNER = "01ARZ3NDEKTSV4RRFFQ69G5FC2" as Ulid;
const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1" as Ulid;
const DROP = "01ARZ3NDEKTSV4RRFFQ69G5FD1" as Ulid;
const COW_7 = "01ARZ3NDEKTSV4RRFFQ69G5FA7" as Ulid;
const COW_52 = "01ARZ3NDEKTSV4RRFFQ69G5FA2" as Ulid;
const BRED_7 = "01ARZ3NDEKTSV4RRFFQ69G5FB7" as Ulid;
const BRED_52 = "01ARZ3NDEKTSV4RRFFQ69G5FB2" as Ulid;
const OURS = "01ARZ3NDEKTSV4RRFFQ69G5FS1" as Ulid;
const THEIRS = "01ARZ3NDEKTSV4RRFFQ69G5FS2" as Ulid;
const SOMEONE_ELSES = "01ARZ3NDEKTSV4RRFFQ69G5FS3" as Ulid;
const PHOTO = "01ARZ3NDEKTSV4RRFFQ69G5FH1" as Ulid;

const base = {
  propertyId: PROPERTY,
  createdAt: new Date(2027, 2, 12, 9),
  updatedAt: new Date(2027, 2, 12, 9),
};

const seen = vi.hoisted(() => ({
  options: [] as { ownerEntity: string; ownerId: string }[],
  attached: [] as File[][],
  removed: [] as string[],
  photos: { current: [] as unknown[] },
}));

vi.mock("@/lib/photos/use-photos", () => ({
  usePhotos: (options: { ownerEntity: string; ownerId: string }) => {
    seen.options.push(options);
    return {
      photos: seen.photos.current,
      loading: false,
      busy: false,
      problem: undefined,
      attach: async (files: readonly File[]) => {
        seen.attached.push([...files]);
      },
      clearProblem: () => {},
      mutations: {
        remove: async (id: string) => {
          seen.removed.push(id);
          return { ok: true, value: {} };
        },
        restoreRecord: async () => ({ ok: true, value: {} }),
      },
    };
  },
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { SheetBlock } =
  await import("../app/(admin)/admin/cattle/group/_components/breeding-sheet.js");

const photo = {
  attachment: {
    ...base,
    id: PHOTO,
    ownerEntity: "GroupDropOff",
    ownerId: DROP,
    key: `${PROPERTY}/GroupDropOff/${DROP}/${PHOTO}.jpg`,
    filename: "IMG_2001.jpg",
    contentType: "image/jpeg",
    bytes: 300_000,
    uploaded: true,
  } as Attachment,
  src: "https://photos.example/sheet.jpg",
  pending: false,
  stuck: false,
};

const group = {
  ...base,
  id: GROUP,
  name: "Spring round",
  startsOn: new Date(2027, 2, 1, 12),
  animalIds: [],
} as BreedingGroup;

const drop = {
  ...base,
  id: DROP,
  groupId: GROUP,
  ownerId: OWNER,
  droppedOffOn: new Date(2027, 1, 27, 12),
  animalIds: [COW_52, COW_7],
} as GroupDropOff;

function cow(id: Ulid, tagNumber: string): Animal {
  return {
    ...base,
    id,
    species: "cattle",
    sex: "female",
    status: "boarding",
    ownership: "client",
    ownerId: OWNER,
    tagNumber,
    tagColor: "yellow",
  } as Animal;
}

function bred(id: Ulid, damId: Ulid, more: Partial<BreedingRecord> = {}): BreedingRecord {
  return {
    ...base,
    id,
    damId,
    method: "AI",
    date: new Date(2027, 2, 10, 7),
    groupId: GROUP,
    ...more,
  } as BreedingRecord;
}

const nameBull = vi.fn(async () => ({
  ok: true as const,
  bull: "Night Train" as string | undefined,
  tank: "2 straws of Night Train left",
}));

function api(breedings: BreedingRecord[]): GroupApi {
  return {
    propertyId: PROPERTY,
    actorId: ACTOR,
    animals: [cow(COW_52, "52"), cow(COW_7, "7")],
    contacts: [
      { ...base, id: OWNER, name: "Tess Marlow", lastName: "Marlow" } as unknown as Contact,
    ],
    breedings,
    straws: [
      { ...base, id: OURS, sireName: "Night Train", strawsOnHand: 3, tank: "1" },
      { ...base, id: THEIRS, sireName: "Marlow Pick", strawsOnHand: 1, ownerContactId: OWNER },
      {
        ...base,
        id: SOMEONE_ELSES,
        sireName: "Not Hers",
        strawsOnHand: 4,
        ownerContactId: OTHER_OWNER,
      },
    ],
    plannedFor: () => undefined,
    nameBull,
  } as unknown as GroupApi;
}

function block(breedings: BreedingRecord[] = []) {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <SheetBlock api={api(breedings)} group={group} drop={drop} ownerName="Tess Marlow" />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  seen.options.length = 0;
  seen.attached.length = 0;
  seen.removed.length = 0;
  seen.photos.current = [];
  nameBull.mockClear();
});

describe("loading his sheet", () => {
  it("adds the photo to this owner's drop-off, from the owner's own card", async () => {
    block();

    const input = screen.getByLabelText("Add sheet photo");
    expect(input).toHaveAttribute("type", "file");
    const file = new File(["sheet"], "sheet.jpg", { type: "image/jpeg" });
    await userEvent.upload(input, file);

    expect(seen.attached).toEqual([[file]]);
    expect(seen.options[0]).toMatchObject({ ownerEntity: "GroupDropOff", ownerId: DROP });
  });

  it("says there is none yet, and links to the blank one by ids alone", () => {
    block();

    expect(screen.getByText("No photo of the filled sheet yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Print a blank sheet" })).toHaveAttribute(
      "href",
      `/admin/cattle/group/sheet?group=${GROUP}&owner=${DROP}`,
    );
  });

  it("opens a photo at full width to be read, and closes it again", async () => {
    seen.photos.current = [photo];
    block();

    expect(screen.queryByRole("img", { name: /filled breeding sheet/ })).toBeNull();
    const thumb = screen.getByRole("button", { name: "Read sheet photo 1 of 1" });
    expect(thumb).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(thumb);

    const opened = screen.getByRole("img", {
      name: "Filled breeding sheet, Tess Marlow, photo 1 of 1",
    });
    expect(opened).toHaveAttribute("src", photo.src);
    expect(opened).toHaveClass("w-full");
    const full = screen.getByRole("link", { name: "Open full size" });
    expect(full).toHaveAttribute("href", photo.src);
    expect(full).toHaveAttribute("target", "_blank");
    // The same name open or shut: only the state changes.
    expect(thumb).toHaveAccessibleName("Read sheet photo 1 of 1");
    expect(thumb).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("img", { name: /filled breeding sheet/ })).toBeNull();
    // The Close button is gone: focus goes back to the photo it was opened from.
    expect(screen.getByRole("button", { name: "Read sheet photo 1 of 1" })).toHaveFocus();
  });

  it("says a photo still on the device it was taken with has not been sent", async () => {
    seen.photos.current = [{ ...photo, src: undefined, pending: true }];
    block();

    expect(screen.getByText("On this device")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Read sheet photo 1 of 1" }));
    expect(screen.getByText(/has not been sent yet/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open full size" })).toBeNull();
  });

  it("deletes a photo only after the dialog that names it", async () => {
    seen.photos.current = [photo];
    block();

    await userEvent.click(screen.getByRole("button", { name: "Read sheet photo 1 of 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete photo" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("IMG_2001.jpg");
    expect(seen.removed).toEqual([]);

    await userEvent.click(within(dialog).getByRole("button", { name: /^Delete/ }));
    await waitFor(() => expect(seen.removed).toEqual([PHOTO]));
    // Her photo and its buttons are gone: focus stays in this owner's sheet.
    await waitFor(() =>
      expect(screen.getByRole("region", { name: "Tess Marlow: breeding sheet" })).toHaveFocus(),
    );
    expect(await screen.findByRole("button", { name: "Undo" })).toBeInTheDocument();
  });
});

describe("the sheet for our own cows", () => {
  it("hangs its photo off the group, and prints by the word ours, not an id", async () => {
    render(
      <ToastProvider>
        <ConfirmProvider>
          <SheetBlock api={api([])} group={group} ownerName="Our cows" />
        </ConfirmProvider>
      </ToastProvider>,
    );

    expect(seen.options[0]).toMatchObject({ ownerEntity: "BreedingGroup", ownerId: GROUP });
    expect(screen.getByRole("link", { name: "Print a blank sheet" })).toHaveAttribute(
      "href",
      `/admin/cattle/group/sheet?group=${GROUP}&owner=ours`,
    );
    expect(screen.getByRole("region", { name: "Our cows: breeding sheet" })).toBeInTheDocument();
  });

  it("is headed at the level its place on the page asks for", () => {
    const { unmount } = block();
    expect(screen.getByRole("heading", { name: "Breeding sheet" }).tagName).toBe("H4");
    unmount();

    render(
      <ToastProvider>
        <ConfirmProvider>
          <SheetBlock api={api([])} group={group} ownerName="Our cows" heading="h3" />
        </ConfirmProvider>
      </ToastProvider>,
    );
    expect(screen.getByRole("heading", { name: "Breeding sheet" }).tagName).toBe("H3");
  });
});

describe("entering the bulls from it", () => {
  const breedings = [bred(BRED_52, COW_52), bred(BRED_7, COW_7, { sireName: "Dusty Road" })];

  it("shows nothing about bulls until a cow of theirs is bred", () => {
    block();

    expect(screen.queryByText(/bred/)).toBeNull();
    expect(screen.queryByRole("button", { name: /the bull for/ })).toBeNull();
    expect(screen.queryByText(/no bull/i)).toBeNull();
  });

  it("lists each cow bred this round, and says who has no bull yet", () => {
    block(breedings);

    expect(screen.getByText("2 bred")).toBeInTheDocument();
    expect(screen.getByText(/1 with no bull yet/)).toBeInTheDocument();
    expect(screen.getByText("Bred Wed, Mar 10, no bull written down")).toBeInTheDocument();
    expect(screen.getByText("Bred Wed, Mar 10 to Dusty Road")).toBeInTheDocument();
  });

  it("offers her owner's straws and ours, never another owner's, and saves the one picked", async () => {
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    expect(within(dialog).getByRole("button", { name: /Marlow Pick/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Not Hers/ })).toBeNull();

    await userEvent.click(within(dialog).getByRole("button", { name: /Night Train/ }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save Night Train" }));

    await waitFor(() =>
      expect(nameBull).toHaveBeenCalledWith(BRED_52, { strawId: OURS, sireName: undefined }),
    );
    expect(
      await screen.findByText("Yellow 52: bred to Night Train, 2 straws of Night Train left"),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("brings the sheet's photo into the bull panel, to zoom and to step through", async () => {
    seen.photos.current = [
      photo,
      { ...photo, attachment: { ...photo.attachment, id: "second" }, src: "blob:second" },
    ];
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    const first = within(dialog).getByRole("img", {
      name: "Filled breeding sheet, Tess Marlow, photo 1 of 2",
    });
    expect(first).toHaveAttribute("src", photo.src);
    expect(first.className).toContain("w-full");

    await userEvent.click(within(dialog).getByRole("button", { name: "Zoom in" }));
    expect(first.className).toContain("w-[250%]");
    await userEvent.click(within(dialog).getByRole("button", { name: "Fit to width" }));
    expect(first.className).toContain("w-full");

    await userEvent.click(within(dialog).getByRole("button", { name: "Next photo" }));
    expect(
      within(dialog).getByRole("img", { name: "Filled breeding sheet, Tess Marlow, photo 2 of 2" }),
    ).toHaveAttribute("src", "blob:second");
    await userEvent.click(within(dialog).getByRole("button", { name: "Next photo" }));
    expect(
      within(dialog).getByRole("img", { name: "Filled breeding sheet, Tess Marlow, photo 1 of 2" }),
    ).toBeInTheDocument();
  });

  it("keeps the photo being read when an older one loads after the panel opened", async () => {
    const older = { ...photo, attachment: { ...photo.attachment, id: "older" } };
    const tree = () => (
      <ToastProvider>
        <ConfirmProvider>
          <SheetBlock api={api(breedings)} group={group} drop={drop} ownerName="Tess Marlow" />
        </ConfirmProvider>
      </ToastProvider>
    );
    // The older photo has no address yet, so only the newer one can be shown.
    seen.photos.current = [{ ...older, src: undefined, pending: true }, photo];
    const view = render(tree());
    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    // Numbered as the card numbers it, the one still loading counted.
    expect(
      within(dialog).getByRole("img", { name: "Filled breeding sheet, Tess Marlow, photo 2 of 2" }),
    ).toHaveAttribute("src", photo.src);
    expect(within(dialog).getByText("Photo 2 of 2")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Next photo" })).toBeNull();

    seen.photos.current = [{ ...older, src: "blob:older" }, photo];
    view.rerender(tree());

    // It moved to second place; it is still the one on show.
    expect(
      within(dialog).getByRole("img", { name: "Filled breeding sheet, Tess Marlow, photo 2 of 2" }),
    ).toHaveAttribute("src", photo.src);
  });

  it("opens the bull panel with no photo box when no photo can be shown yet", async () => {
    seen.photos.current = [{ ...photo, src: undefined, pending: true }];
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    expect(within(dialog).queryByRole("img")).toBeNull();
    expect(within(dialog).queryByRole("button", { name: "Zoom in" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Save with no bull" })).toBeInTheDocument();
  });

  it("opens a cow who has a bull on the bull she has, to be changed", async () => {
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Change the bull for Yellow 7" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 7" });

    expect(within(dialog).getByRole("status")).toHaveTextContent("Using Dusty Road, not on file.");
    expect(within(dialog).getByRole("button", { name: "Save Dusty Road" })).toBeInTheDocument();
  });

  it("takes a bull typed as the sheet has him", async () => {
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Type a bull" }), "Old Red");
    await userEvent.click(within(dialog).getByRole("button", { name: "Use this bull" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save Old Red" }));

    await waitFor(() =>
      expect(nameBull).toHaveBeenCalledWith(BRED_52, { strawId: undefined, sireName: "Old Red" }),
    );
  });

  it("warns, not cheers, when the bull is saved and the tank count is not", async () => {
    nameBull.mockResolvedValueOnce({
      ok: true,
      bull: "Night Train",
      tank: "the tank count could not be updated",
      tankFailed: true,
    } as never);
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save with no bull" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Yellow 52: bred to Night Train, the tank count could not be updated",
    );
  });

  it("says so, and keeps the picker open, when the bull could not be saved", async () => {
    nameBull.mockResolvedValueOnce({ ok: false } as never);
    block(breedings);

    await userEvent.click(screen.getByRole("button", { name: "Enter the bull for Yellow 52" }));
    const dialog = await screen.findByRole("dialog", { name: "Bull for Yellow 52" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Save with no bull" }));

    expect(await screen.findByText("Could not save the bull for Yellow 52")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Bull for Yellow 52" })).toBeInTheDocument();
  });
});
