import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Animal, Ulid } from "@galaxy-farm/core";

/**
 * One pet's page (spec §7 `/admin/pets/[id]`, §5.8).
 *
 * The cow's page with the household's priorities. Pinned here: what a sitter
 * needs — handling, food, medicine — is on the page, unfolded, before the
 * buttons; the buttons open the pets screen's own forms already on this pet
 * (and write through them), Note goes to the ＋ Log and closes back here; and
 * History merges the vet, the rations and the Log's notes newest first.
 */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const ACTOR = "01ARZ3NDEKTSV4RRFFQ69G5FU1" as Ulid;

const stored = vi.hoisted(() => ({
  current: {} as Record<string, readonly unknown[]>,
  writes: [] as Record<string, unknown>[],
  replaced: [] as string[],
}));

vi.mock("@/lib/local/use-records", () => ({
  useRecords: (store: string) => ({ records: stored.current[store] ?? [], loading: false }),
  useStoresReady: () => true,
  useRecord: () => ({ record: undefined, loading: false }),
}));

vi.mock("@/lib/local/mutations", () => ({
  useMutations: () => ({
    create: async (input: Record<string, unknown>) => {
      stored.writes.push(input);
      return { ok: true, value: input };
    },
    update: async (_id: string, patch: Record<string, unknown>) => {
      stored.writes.push(patch);
      return { ok: true, value: patch };
    },
    remove: async () => ({ ok: true, value: {} }),
    restoreRecord: async () => ({ ok: true, value: {} }),
  }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/pets/biscuit",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({
    replace: (to: string) => stored.replaced.push(to),
    push: () => {},
  }),
}));

vi.mock("@/app/_components/photo-panel", () => ({
  PhotoQuickCapture: () => <button type="button">Photo</button>,
  PhotoPanel: () => <p>Photos</p>,
}));

vi.mock("@/lib/photos/use-photos", () => ({
  useAttachPhotos: () => ({
    busy: false,
    problem: undefined,
    attach: async () => {},
    clearProblem: () => {},
  }),
}));

const { ToastProvider, ConfirmProvider } = await import("@galaxy-farm/ui");
const { PetScreen } = await import("../app/(admin)/admin/pets/[id]/_components/pet-screen.js");

const DOG: Animal = {
  id: "01ARZ3NDEKTSV4RRFFQ69G5D01" as Ulid,
  propertyId: PROPERTY,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
  species: "dog",
  name: "Biscuit",
  color: "black and tan",
  sex: "male",
  dob: new Date("2021-04-01"),
  dobIsEstimate: false,
  status: "active",
  ownership: "own",
  safetyLevel: 4,
  safetyNotes: "Bites if you reach for his bowl.",
  photoKeys: [],
  notes: "2026-10-01: Limping on the left fore\nRescued from the county shelter.",
} as Animal;

const FEED = "01ARZ3NDEKTSV4RRFFQ69G5F01" as Ulid;
const PLAN = "01ARZ3NDEKTSV4RRFFQ69G5P01" as Ulid;

function view(slug = "biscuit") {
  return render(
    <ToastProvider>
      <ConfirmProvider>
        <PetScreen slug={slug} propertyId={PROPERTY} actorId={ACTOR} />
      </ConfirmProvider>
    </ToastProvider>,
  );
}

const soon = new Date(Date.now() + 20 * 86_400_000);

beforeEach(() => {
  stored.current = {
    animals: [DOG],
    feedTypes: [{ id: FEED, name: "Kibble", category: "dry_food", active: true }],
    feedingPlans: [
      {
        id: PLAN,
        name: "Biscuit's ration",
        species: "dog",
        animalIds: [DOG.id],
        flockIds: [],
        portion: "each",
        active: true,
        createdAt: new Date("2026-06-01"),
        lines: [
          {
            feedTypeId: FEED,
            amount: { amount: 1, unit: "scoop" },
            frequency: "twice_daily",
            timeOfDay: "morning",
          },
        ],
      },
    ],
    healthRecords: [
      {
        id: "01ARZ3NDEKTSV4RRFFQ69G5H01",
        animalId: DOG.id,
        type: "treatment",
        product: "Apoquel",
        date: new Date("2026-09-20"),
        boosterDueOn: soon,
      },
    ],
  };
  stored.writes = [];
  stored.replaced = [];
});

describe("the pet page", () => {
  it("says who he is, and puts what a sitter needs before anything else", () => {
    view();

    expect(screen.getByRole("heading", { level: 1, name: "Biscuit" })).toBeTruthy();
    expect(document.querySelector("[data-animal-story]")?.textContent).toMatch(
      /^\w+-year-old male dog\.$/,
    );
    // He eats and nothing is late, so the news is what he is on.
    expect(document.querySelector("[data-animal-news]")?.textContent).toBe("On medication");

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(within(sitter).getByText("Bites if you reach for his bowl.")).toBeTruthy();
    expect(within(sitter).getByText(/Kibble/)).toBeTruthy();
    expect(within(sitter).getByText(/Apoquel/)).toBeTruthy();

    // Unfolded: it is read standing at the back door, not looked for.
    expect(sitter.closest("[hidden]")).toBeNull();
  });

  it("opens the Log for a note and closes back to this page", () => {
    view();

    const actions = screen.getByRole("navigation", { name: "Log for this pet" });
    expect(within(actions).getByRole("link", { name: /Note/ }).getAttribute("href")).toBe(
      `/admin/log?kind=note&animals=${DOG.id}&from=%2Fadmin%2Fpets%2Fbiscuit`,
    );
  });

  it("shows six buttons, the care that is due next first, and the rest under More", async () => {
    const user = userEvent.setup();
    view();

    expect(screen.getByRole("heading", { level: 2, name: "What happened?" })).toBeTruthy();
    const actions = screen.getByRole("navigation", { name: "Log for this pet" });
    // His next dose of medicine is what is coming up, so Medicine leads.
    const tiles = [...actions.querySelectorAll("a, button")];
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "Medicine",
      "Shot",
      "Wormed",
      "Vet visit",
      "Note",
      "More",
    ]);
    expect(tiles.filter((tile) => tile.hasAttribute("data-lead"))).toEqual([tiles[0]]);

    await user.click(within(actions).getByRole("button", { name: "More" }));
    const more = screen.getByRole("navigation", { name: "More things to log for this pet" });
    expect(within(more).getByRole("button", { name: /Feeding plan/ })).toBeTruthy();
    expect(within(more).getByRole("link", { name: /Moved/ }).getAttribute("href")).toBe(
      `/admin/log?kind=move&animals=${DOG.id}&from=%2Fadmin%2Fpets%2Fbiscuit`,
    );
    expect(within(more).getByLabelText("Photo")).toBeTruthy();
  });

  it("makes overdue care the news, ahead of the ration", () => {
    stored.current = {
      ...stored.current,
      feedingPlans: [],
      healthRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5H02",
          animalId: DOG.id,
          type: "vaccination",
          product: "Rabies",
          date: new Date("2025-09-20"),
          boosterDueOn: new Date(Date.now() - 30 * 86_400_000),
        },
      ],
    };
    view();

    const news = document.querySelector("[data-animal-news]")?.textContent ?? "";
    expect(news).toMatch(/^Rabies overdue/);
    expect(news).toContain("was due");
    // Nothing is written for him to eat, and the card is the way to write it.
    expect(screen.getByRole("button", { name: "Write a feeding plan" })).toBeTruthy();
    // The shot that is late leads the buttons.
    const actions = screen.getByRole("navigation", { name: "Log for this pet" });
    expect(actions.querySelector("[data-lead]")?.textContent).toBe("Shot");
  });

  it("records a worming through the pets screen's own form, already on him", async () => {
    const user = userEvent.setup();
    view();

    const actions = screen.getByRole("navigation", { name: "Log for this pet" });
    await user.click(within(actions).getByRole("button", { name: /Wormed/ }));

    const panel = screen.getByRole("dialog");
    // One pet, so it is not asked which.
    expect(within(panel).queryByLabelText("Pet")).toBeNull();
    expect((within(panel).getByLabelText("What") as HTMLSelectElement).value).toBe("deworming");
    await user.type(within(panel).getByLabelText(/Product/), "Drontal");
    await user.type(within(panel).getByLabelText(/^Lot/), "DR-118");
    await user.click(within(panel).getByRole("button", { name: "Record it" }));

    expect(stored.writes[0]).toMatchObject({
      animalId: DOG.id,
      type: "deworming",
      product: "Drontal",
      lotNumber: "DR-118",
    });
  });

  it("asks a lot only of an entry that gives something, and must name the product", async () => {
    const user = userEvent.setup();
    view();

    const actions = screen.getByRole("navigation", { name: "Log for this pet" });
    await user.click(within(actions).getByRole("button", { name: /Wormed/ }));
    const panel = screen.getByRole("dialog");
    expect((within(panel).getByLabelText(/Product/) as HTMLInputElement).required).toBe(true);

    // A check-up gives nothing: no lot to read, and no product to name.
    await user.selectOptions(within(panel).getByLabelText("What"), "exam");
    expect(within(panel).queryByLabelText(/^Lot/)).toBeNull();
    expect((within(panel).getByLabelText(/Product/) as HTMLInputElement).required).toBe(false);
  });

  it("merges the vet, the feeding plan and the Log's notes into one History, newest first", () => {
    view();

    const list = screen.getByRole("list", { name: "History for Biscuit" });
    const titles = within(list)
      .getAllByRole("listitem")
      .map((item) => item.querySelector(".font-semibold")?.textContent);
    expect(titles).toEqual([
      "Limping on the left fore",
      "Apoquel",
      "Feeding plan written: Biscuit's ration",
    ]);

    // The next dose the vet gave is what is coming up.
    const coming = screen.getByRole("list", { name: "Coming up" });
    expect(within(coming).getByText("Apoquel")).toBeTruthy();
  });

  it("keeps the details behind one disclosure", async () => {
    const user = userEvent.setup();
    view();

    const more = screen.getByRole("button", { name: "Feeding, microchip and details" });
    expect(more.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("Rescued from the county shelter.")).toBeNull();

    await user.click(more);
    expect(screen.getByText("Rescued from the county shelter.")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Biscuit's feeding plans" })).toBeTruthy();
  });

  it("turns into a record once he has died, with the death in History", () => {
    stored.current = {
      ...stored.current,
      animals: [
        { ...DOG, status: "deceased", diedOn: new Date(2026, 11, 10, 12), causeOfDeath: "Old age" },
      ],
    };
    view();

    expect(document.querySelector("[data-animal-news]")?.textContent).toMatch(/^Died December 10/);
    // Nothing to feed, nothing for a sitter to do, nothing to record.
    expect(screen.queryByText("Today's meal")).toBeNull();
    expect(screen.queryByText("What a sitter needs")).toBeNull();
    expect(screen.queryByRole("button", { name: "Shot" })).toBeNull();
    expect(screen.queryByRole("list", { name: "Coming up" })).toBeNull();

    const list = screen.getByRole("list", { name: "History for Biscuit" });
    expect(within(list).getByText("Died")).toBeTruthy();
    expect(within(list).getByText("Dec 10, 2026 · Old age")).toBeTruthy();
  });

  it("puts back a pet marked dead by mistake, from Edit", async () => {
    const user = userEvent.setup();
    stored.current = {
      ...stored.current,
      animals: [{ ...DOG, status: "deceased", diedOn: new Date(2026, 11, 10, 12) }],
    };
    view();

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByLabelText(/Died on/)).toHaveValue("2026-12-10");

    await user.selectOptions(within(dialog).getByLabelText("Status"), "Here");
    expect(within(dialog).queryByLabelText(/Died on/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    const patch = stored.writes.at(-1);
    expect(patch).toMatchObject({ status: "active" });
    // Present and cleared: a date of death left on a living animal does not save.
    expect(patch).toHaveProperty("diedOn", undefined);
    expect(patch).toHaveProperty("causeOfDeath", undefined);
  });

  it("moves an old address to the current one, and refuses a cow", () => {
    // An old name address moves to the id address (the record's URL rule).
    view("biscuit");
    expect(stored.replaced).toEqual([`/admin/pets/${DOG.id}`]);

    stored.current = {
      animals: [{ ...DOG, species: "cattle", id: "01ARZ3NDEKTSV4RRFFQ69G5C01" as Ulid }],
    };
    view("biscuit");
    expect(screen.getByText("No pet by that name")).toBeTruthy();
  });
});

describe("the numbers on a pet's page (PETS-R2, R12, R13, R25)", () => {
  const VET = {
    id: "01ARZ3NDEKTSV4RRFFQ69G5C01",
    name: "Dr Okafor",
    tags: ["vet"],
    phones: [
      { label: "Office", number: "9405550142" },
      { label: "After hours", number: "940-555-0177" },
    ],
    emails: [],
  };

  it("dials each of the vet's numbers and the poison line when tapped", () => {
    stored.current = { ...stored.current, contacts: [VET] };
    view();

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(
      within(sitter)
        .getByRole("link", { name: /\(940\) 555-0142.*Office/ })
        .getAttribute("href"),
    ).toBe("tel:9405550142");
    expect(
      within(sitter)
        .getByRole("link", { name: /\(940\) 555-0177.*After hours/ })
        .getAttribute("href"),
    ).toBe("tel:9405550177");
    expect(
      within(sitter)
        .getByRole("link", { name: /\(888\) 426-4435/ })
        .getAttribute("href"),
    ).toBe("tel:8884264435");
  });

  it("shows a phone box with no number in it as written, and makes no link of it", () => {
    stored.current = {
      ...stored.current,
      contacts: [
        {
          ...VET,
          phones: [
            { label: "Office", number: "ask at the desk" },
            { label: "Front desk", number: "ext. 204" },
            { label: "After hours", number: "940-555-0177 ext. 4" },
          ],
        },
      ],
    };
    view();

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(within(sitter).getByText("ask at the desk").closest("a")).toBeNull();
    expect(within(sitter).getByText("ext. 204").closest("a")).toBeNull();
    // The one that can be rung rings the number, with the extension to read.
    expect(
      within(sitter)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href")),
    ).toEqual(["tel:9405550177", "tel:8884264435"]);
    expect(within(sitter).getByRole("link", { name: /ext\. 4.*After hours/ })).toBeTruthy();
  });

  it("drops the sitter's block for a pet that has left the place", () => {
    stored.current = { ...stored.current, animals: [{ ...DOG, status: "sold" }] };
    view();

    expect(screen.queryByText("What a sitter needs")).toBeNull();
    expect(screen.queryByText("Poison control")).toBeNull();
  });

  it("shows both lines when two of the vet's numbers are the same", () => {
    stored.current = {
      ...stored.current,
      contacts: [
        {
          ...VET,
          phones: [
            { label: "Office", number: "9405550142" },
            { label: "After hours", number: "9405550142" },
          ],
        },
      ],
    };
    view();

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(within(sitter).getAllByRole("link", { name: /\(940\) 555-0142/ })).toHaveLength(2);
  });

  it("says where he stands on rabies, with the tag number when it is on file", () => {
    stored.current = {
      ...stored.current,
      animals: [{ ...DOG, identifiers: [{ kind: "rabies_tag", value: "48213" }] }],
      healthRecords: [
        {
          id: "01ARZ3NDEKTSV4RRFFQ69G5H02",
          animalId: DOG.id,
          type: "vaccination",
          product: "Rabies",
          date: new Date(2026, 2, 3, 12),
        },
      ],
    };
    view();

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(within(sitter).getByText("Last shot Mar 3, 2026. Tag 48213.")).toBeTruthy();
  });

  it("says no rabies shot is on file when there is none", () => {
    view();

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(within(sitter).getByText("No rabies shot on file.")).toBeTruthy();
  });

  it("takes a microchip number behind the disclosure and writes it to his record", async () => {
    const user = userEvent.setup();
    view();

    await user.click(screen.getByRole("button", { name: "Feeding, microchip and details" }));
    expect(screen.getByRole("heading", { name: "Microchip and tags" })).toBeTruthy();
    expect(screen.getByText("No microchip or tag numbers recorded.")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Add microchip or tag" }));
    const dialog = screen.getByRole("dialog");
    // A dog is offered his own three, and never a cow's.
    expect([...dialog.querySelectorAll("option")].map((option) => option.textContent)).toEqual([
      "Microchip",
      "Rabies tag",
      "License",
    ]);

    await user.type(within(dialog).getByLabelText(/^Number/), "985112003456789");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));

    expect(stored.writes).toContainEqual({
      identifiers: [{ kind: "microchip", value: "985112003456789" }],
    });
  });

  it("asks a reptile for a microchip and nothing about rabies", async () => {
    const user = userEvent.setup();
    stored.current = {
      ...stored.current,
      animals: [{ ...DOG, species: "reptile", name: "Biscuit", sex: "unknown" }],
      healthRecords: [],
    };
    view();

    const sitter = screen.getByRole("region", { name: "What a sitter needs" });
    expect(within(sitter).queryByText("Rabies")).toBeNull();
    // The poison line is for anything that eats what it should not.
    expect(within(sitter).getByRole("link", { name: /\(888\) 426-4435/ })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Feeding, microchip and details" }));
    expect(screen.getByRole("heading", { name: "Microchip" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add microchip" })).toBeTruthy();
  });
});

describe("recording a pet's death (decision 99)", () => {
  async function markDied(user: ReturnType<typeof userEvent.setup>) {
    view();
    await user.click(screen.getByRole("button", { name: "Edit" }));
    const dialog = screen.getByRole("dialog");
    await user.selectOptions(within(dialog).getByLabelText("Status"), "Died");
    fireEvent.change(within(dialog).getByLabelText(/Died on/), { target: { value: "2026-12-10" } });
    return dialog;
  }

  it("asks once, with his name and the day, before it saves", async () => {
    const user = userEvent.setup();
    const dialog = await markDied(user);
    const before = stored.writes.length;

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    expect(within(dialog).getByText(/^Record that Biscuit died on December 10\?/)).toBeTruthy();
    expect(stored.writes).toHaveLength(before);
    // Q15: his feeding ends with him, offered on the same sheet and on by default.
    const ending = within(dialog).getByRole("checkbox", { name: /^End Biscuit's 1 feeding/ });
    expect((ending as HTMLInputElement).checked).toBe(true);

    await user.click(within(dialog).getByRole("button", { name: "Record death" }));
    const after = stored.writes.slice(before);
    expect(after[0]).toMatchObject({ status: "deceased" });
    // The plan he was alone on switches off (a plan must feed someone).
    expect(after[1]).toEqual({ active: false });
  });

  it("goes back without saving, and asks again when the day is changed", async () => {
    const user = userEvent.setup();
    const dialog = await markDied(user);
    const before = stored.writes.length;

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    await user.click(within(dialog).getByRole("button", { name: "Go back" }));
    expect(within(dialog).queryByText(/^Record that/)).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    fireEvent.change(within(dialog).getByLabelText(/Died on/), { target: { value: "2026-12-09" } });
    // A different day is a different thing to be sure of.
    expect(within(dialog).queryByText(/^Record that/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(within(dialog).getByText(/^Record that Biscuit died on December 9\?/)).toBeTruthy();
    expect(stored.writes).toHaveLength(before);
  });
});

describe("his face at the top of his page (Eli, 2026-12-16)", () => {
  it("draws his coat and his collar in place of the badge", () => {
    stored.current = { ...stored.current, animals: [{ ...DOG, collarColor: "red" }] };
    const { container } = view();
    const hero = container.querySelector("[data-animal-hero]") as HTMLElement;
    expect(hero.querySelector("[data-face] [data-collar='red']")).not.toBeNull();
  });

  it("keeps the badge for a pet with no color on file", () => {
    const { color: _none, ...plain } = DOG;
    stored.current = { ...stored.current, animals: [plain] };
    const { container } = view();
    const hero = container.querySelector("[data-animal-hero]") as HTMLElement;
    expect(hero.querySelector("[data-face]")).toBeNull();
    expect(hero.textContent).toContain("Dog");
  });
});
