import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { choreDaySheet, type Animal, type Contact, type Task, type Ulid } from "@galaxy-farm/core";
import type { HealthRecord } from "@galaxy-farm/module-cattle";
import type { CareGuide, GuideSection } from "@galaxy-farm/module-housesitting";

import { EMPTY_SITTER_VIEW, type SitterView } from "@/lib/sitter-store";

/**
 * The housesitter's guide on a phone (spec §5.10).
 *
 * What these hold down is the order a sitter needs things in: today's jobs
 * before the reference, help one tap away from anywhere on the page, and the
 * reference folded so the jobs and the numbers are what a phone screen shows
 * first. The guide's content is the same composition the PDF prints; the
 * shape is what this surface owns.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/(sitter)/sitter/_components/chore-actions", () => ({
  setChoreDone: async () => ({ ok: true }),
}));

const { SitterScreen } = await import("../app/(sitter)/sitter/_components/sitter-screen.js");

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;
const SITTER = "01ARZ3NDEKTSV4RRFFQ69G5U03" as Ulid;
const OWNER = "01ARZ3NDEKTSV4RRFFQ69G5U01" as Ulid;
const NOW = new Date(2026, 8, 17, 9, 0);
/** The runner's own zone, which is the one `NOW` was built in. */
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const id = (n: number) => `01ARZ3NDEKTSV4RRFFQ69G5F${String(n).padStart(2, "0")}` as Ulid;
const base = { propertyId: PROPERTY, createdAt: NOW, updatedAt: NOW };

const guide: CareGuide = {
  ...base,
  id: id(1),
  title: "While we are away",
  intro: "Gate code is 4417.",
  includes: ["emergency_contacts", "custom"],
  active: true,
};

const generator: GuideSection = {
  ...base,
  id: id(2),
  careGuideId: guide.id,
  title: "The generator",
  bodyMarkdown: "Pull the choke out fully before starting it.",
  order: 0,
};

const vet = {
  ...base,
  id: id(3),
  name: "Dr Alvarez",
  tags: ["emergency"],
  phones: [{ label: "mobile", number: "555-0142" }],
  emails: [],
} as unknown as Contact;

const hay = {
  ...base,
  id: id(4),
  title: "Hay to the cows",
  dueAt: new Date(2026, 8, 17, 7, 0),
} as Task;

const hens = {
  ...base,
  id: id(5),
  title: "Let the hens out",
  dueAt: new Date(2026, 8, 17, 7, 30),
  completedAt: new Date(2026, 8, 17, 7, 35),
  completedBy: SITTER,
} as Task;

const water = {
  ...base,
  id: id(6),
  title: "Check the bull's water",
  dueAt: new Date(2026, 8, 17, 8, 0),
  completedAt: new Date(2026, 8, 17, 8, 10),
  completedBy: OWNER,
} as Task;

function renderGuide(
  tasks: readonly Task[] = [hay, hens, water],
  view: Partial<SitterView> = {},
  names?: Promise<Readonly<Record<string, string>>>,
) {
  const full: SitterView = {
    ...EMPTY_SITTER_VIEW,
    guide,
    sections: [generator],
    contacts: [vet],
    tasks,
    ...view,
  };
  const chores = choreDaySheet({ tasks: full.tasks, templates: [] }, NOW, NOW);

  return render(
    <SitterScreen
      view={full}
      chores={chores}
      day={NOW}
      timeZone={TZ}
      mayTick
      actorId={SITTER}
      names={names}
    />,
  );
}

describe("today's jobs come first", () => {
  it("puts the checklist above the numbers and the reference", () => {
    renderGuide();

    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings[0]).toMatch(/^Today/);
    expect(headings.indexOf("Who to ring")).toBeGreaterThan(0);
  });

  it("lists what is left, and folds what was already done into one line", () => {
    renderGuide();

    const left = screen.getAllByRole("checkbox");
    expect(left).toHaveLength(1);
    expect(left[0]).not.toBeChecked();
    expect(left[0]?.closest("label")).toHaveTextContent("Hay to the cows");

    const fold = screen.getByRole("button", { name: /2 done/ });
    expect(fold).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(fold);

    const all = screen.getAllByRole("checkbox");
    expect(all).toHaveLength(3);
    expect(all[1]).toBeChecked();
    expect(all[2]).toBeChecked();
  });

  it("keeps a row it just ticked where it was, so a slip is undone in the same spot", () => {
    const more = { ...hay, id: id(7), title: "Fill the trough" } as Task;
    renderGuide([hay, more]);

    const titles = () =>
      screen.getAllByRole("checkbox").map((box) => box.closest("label")?.textContent?.slice(0, 8));
    const before = titles();
    fireEvent.click(screen.getByRole("checkbox", { name: /Hay to the cows/ }));

    expect(screen.getByRole("checkbox", { name: /Hay to the cows/ })).toBeChecked();
    expect(titles()).toEqual(before);
    expect(screen.queryByRole("button", { name: /done/ })).not.toBeInTheDocument();
  });

  it("puts a job unticked inside the fold back on the list, and keeps the keyboard on it", () => {
    renderGuide();
    fireEvent.click(screen.getByRole("button", { name: /2 done/ }));

    const hensBox = screen.getByRole("checkbox", { name: /Let the hens out/ });
    hensBox.focus();
    fireEvent.click(hensBox);

    const moved = screen.getByRole("checkbox", { name: /Let the hens out/ });
    expect(moved).not.toBeChecked();
    expect(moved.closest("ul")).not.toHaveAttribute("id", "sitter-done");
    expect(moved).toHaveFocus();
    expect(screen.getByRole("button", { name: /1 done/ })).toBeInTheDocument();
  });

  it("says a job left from an earlier day is late, in the row and in the count", () => {
    const owed = {
      ...hay,
      id: id(8),
      title: "Fix the gate",
      dueAt: new Date(2026, 8, 16, 7, 0),
    } as Task;
    renderGuide([owed]);

    const row = screen.getByRole("checkbox", { name: /Fix the gate/ }).closest("label");
    expect(row).toHaveTextContent("From an earlier day");
    expect(row).toHaveTextContent("Late");
    expect(screen.getByText("1 late")).toBeInTheDocument();
  });

  it("says left and done in one line, with no clock time on a job", () => {
    const { container } = renderGuide();

    expect(screen.getByText("left").closest("p")).toHaveTextContent("1 left");
    expect(container.querySelector("[data-done-count]")).toHaveTextContent("2 of 3 done");
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByRole("checkbox").closest("label")).not.toHaveTextContent(/\d:\d\d/);
  });

  it("marks a late job with the word, and counts it", () => {
    const evening = {
      ...hay,
      id: id(7),
      title: "Shut the hens in",
      dueAt: new Date(2026, 8, 17, 19, 0),
    } as Task;
    renderGuide([hay, evening]);

    expect(screen.getByText("1 late")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: /Hay to the cows/ }).closest("label"),
    ).toHaveTextContent("Late");
    expect(
      screen.getByRole("checkbox", { name: /Shut the hens in/ }).closest("label"),
    ).not.toHaveTextContent("Late");
  });

  it("says who ticked each one", async () => {
    const names = Promise.resolve({ [OWNER]: "Mai" });
    await act(async () => {
      renderGuide(undefined, undefined, names);
      await names;
    });

    expect(screen.getByText(/Done by you · 7:35/)).toBeInTheDocument();
    expect(screen.getByText(/Done by Mai · 8:10/)).toBeInTheDocument();
  });

  it("says a finished day in one green line rather than a meter", () => {
    renderGuide([{ ...hay, completedAt: NOW, completedBy: SITTER }, hens, water]);

    expect(screen.getByText(/All done for today/)).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("shows the list read-only once the window to change it has closed", () => {
    const chores = choreDaySheet({ tasks: [hay], templates: [] }, NOW, NOW);
    render(
      <SitterScreen
        view={{ ...EMPTY_SITTER_VIEW, guide, tasks: [hay] }}
        chores={chores}
        day={NOW}
        timeZone={TZ}
        mayTick={false}
      />,
    );

    expect(screen.getByText("Hay to the cows")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /read-only/ })).toBeInTheDocument();
  });
});

describe("help is one tap away", () => {
  it("pins a call to the first emergency number to the foot of the page", () => {
    renderGuide();

    const bar = screen.getByRole("navigation", { name: "Get help" });
    expect(within(bar).getByRole("link", { name: /Call Dr Alvarez/ })).toHaveAttribute(
      "href",
      "tel:5550142",
    );
    expect(within(bar).getByRole("link", { name: "All numbers" })).toHaveAttribute(
      "href",
      "#who-to-ring",
    );
  });

  it("lists every number as a link that dials it", () => {
    renderGuide();

    const list = screen.getByRole("heading", { name: "Who to ring" }).closest("section");
    expect(within(list as HTMLElement).getByRole("link", { name: /555-0142/ })).toHaveAttribute(
      "href",
      "tel:5550142",
    );
  });

  it("offers no call when there is nobody to call, and says so", () => {
    const { container } = renderGuide(undefined, { contacts: [] });

    // No dead tel: link anywhere on the page, and no control that pretends to dial.
    expect(container.querySelector('a[href^="tel:"]')).toBeNull();
    expect(screen.queryByRole("link", { name: /^Call / })).toBeNull();
    expect(screen.queryByRole("button", { name: /call/i })).toBeNull();

    // The help bar stays, so the place a call would be is still where it is,
    // and it states the gap honestly rather than going blank.
    const help = screen.getByRole("navigation", { name: "Get help" });
    expect(within(help).queryByRole("link")).toBeNull();
    expect(
      within(help).getByText(/No vet or emergency number is written down yet/),
    ).toBeInTheDocument();
  });
});

describe("the reference waits to be opened", () => {
  it("folds the owners' own sections to one line each", () => {
    const { container } = renderGuide();

    const fold = screen.getByText("The generator").closest("details");
    expect(fold).not.toBeNull();
    expect(fold).not.toHaveAttribute("open");
    // The intro is a few lines the owners wrote to be read, so it stays open.
    expect(container).toHaveTextContent("Gate code is 4417.");
  });
});

describe("pets on the guide (PETS-R12, R25, R26)", () => {
  const withPets: CareGuide = { ...guide, includes: ["emergency_contacts", "pets"] };
  const dog = {
    ...base,
    id: id(20),
    species: "dog",
    name: "Biscuit",
    sex: "male",
    dob: new Date(2021, 3, 1),
    status: "active",
    ownership: "own",
    safetyLevel: 1,
    photoKeys: [],
    identifiers: [{ kind: "rabies_tag", value: "48213" }],
  } as unknown as Animal;
  const shot = {
    ...base,
    id: id(21),
    animalId: dog.id,
    type: "vaccination",
    product: "Rabies",
    date: new Date(2026, 2, 3),
  } as unknown as HealthRecord;

  it("closes the numbers with the animal poison line, which never takes the pinned call", () => {
    renderGuide(undefined, { guide: withPets, animals: [dog], petHealth: [shot] });

    const list = screen.getByRole("heading", { name: "Who to ring" }).closest("section");
    const rows = within(list as HTMLElement).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Dr Alvarez"),
      expect.stringContaining("Animal poison control"),
    ]);
    expect(
      within(list as HTMLElement).getByRole("link", { name: /\(888\) 426-4435/ }),
    ).toHaveAttribute("href", "tel:8884264435");

    const bar = screen.getByRole("navigation", { name: "Get help" });
    expect(within(bar).getByRole("link", { name: /Call Dr Alvarez/ })).toBeInTheDocument();
  });

  it("does not put the poison line under the thumb when it is the only number", () => {
    renderGuide(undefined, { guide: withPets, animals: [dog], contacts: [] });

    expect(screen.getByRole("link", { name: /\(888\) 426-4435/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Call / })).toBeNull();
  });

  it("leaves the poison line off a guide with no pet on it", () => {
    renderGuide(undefined, { guide: withPets, animals: [] });

    expect(screen.queryByText("Animal poison control")).toBeNull();
  });

  it("says the last rabies shot and the tag number under the pet", () => {
    renderGuide(undefined, { guide: withPets, animals: [dog], petHealth: [shot] });

    expect(screen.getByText(/Last shot Mar 3, 2026\. Tag 48213\./)).toBeInTheDocument();
  });

  it("says what a sitter may spend only when the owner set a limit", () => {
    const { unmount } = renderGuide(undefined, {
      guide: { ...withPets, emergencyLimit: { cents: 50000 } },
      animals: [dog],
    });
    expect(
      screen.getByText("In an emergency, go ahead with vet care up to $500 without ringing first."),
    ).toBeInTheDocument();
    unmount();

    renderGuide(undefined, { guide: withPets, animals: [dog] });
    expect(screen.queryByText(/without ringing first/)).toBeNull();
  });
});

describe("one person, one row", () => {
  it("lists a vet who is also the emergency contact once", () => {
    const both = { ...vet, tags: ["emergency", "vet"] } as unknown as Contact;
    renderGuide(undefined, {
      guide: { ...guide, includes: ["emergency_contacts", "vet"] },
      contacts: [both],
    });

    const list = screen.getByRole("heading", { name: "Who to ring" }).closest("section");
    expect(within(list as HTMLElement).getAllByRole("listitem")).toHaveLength(1);
  });
});
