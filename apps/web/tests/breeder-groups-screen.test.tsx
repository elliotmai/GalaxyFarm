import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Groups on the breeder's link (Eli, 2026-12-10): he starts a group and says
 * who is coming with how many head, what the farm does for them, and a note.
 * What is asserted is what he can do and what the form sends: a new owner by
 * name, a customer from the list, somebody already in the group changed and
 * never added twice, and a refusal shown where he is looking.
 */

const calls = vi.hoisted(() => ({
  groups: [] as Record<string, unknown>[],
  owners: [] as Record<string, unknown>[],
  refuse: undefined as string | undefined,
  /** While set, a write waits on it: the first tap is still on its way. */
  hold: undefined as Promise<void> | undefined,
  refreshed: 0,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    refresh: () => {
      calls.refreshed += 1;
    },
  }),
}));
vi.mock("@/app/(breeder)/breeder/_actions", () => ({
  startGroup: async (input: Record<string, unknown>) => {
    calls.groups.push(input);
    await calls.hold;
    return calls.refuse === undefined ? { ok: true, id: "g" } : { ok: false, error: calls.refuse };
  },
  addGroupOwner: async (input: Record<string, unknown>) => {
    calls.owners.push(input);
    await calls.hold;
    return calls.refuse === undefined
      ? { ok: true, id: "d", head: input["head"], changed: input["changing"] === true }
      : { ok: false, error: calls.refuse };
  },
  logHeat: async () => ({ ok: true }),
  undoHeat: async () => ({ ok: true }),
  markBred: async () => ({ ok: true }),
  planBull: async () => ({ ok: true }),
  tickFeeding: async () => ({ ok: true }),
}));

const { ToastProvider } = await import("@galaxy-farm/ui");
const { GroupsScreen } = await import("../app/(breeder)/breeder/groups/groups-screen.js");

type View = Parameters<typeof GroupsScreen>[0]["view"];

const GROUP = "01ARZ3NDEKTSV4RRFFQ69G5FG1";
const NELL = "01ARZ3NDEKTSV4RRFFQ69G5FC1";
const AMOS = "01ARZ3NDEKTSV4RRFFQ69G5FC2";
const GONE = "01ARZ3NDEKTSV4RRFFQ69G5FC3";
const CORA = "01ARZ3NDEKTSV4RRFFQ69G5FC4";

const view: View = {
  today: "2026-12-11",
  groups: [
    {
      id: GROUP,
      name: "December group",
      startsOn: "2026-12-16",
      ownerDropDay: "2026-12-25",
      phase: "before",
      day: -5,
      current: true,
      headCount: 9,
      notes: "Fall calvers",
      owners: [
        {
          dropOffId: "d1",
          ownerId: NELL,
          owner: "Nell Ortega",
          service: "They do CIDRs",
          serviceKey: "own_cidr",
          ownerPullsCidrs: true,
          droppedOffOn: "2026-12-23",
          head: 6,
          pickedUp: false,
          notes: "Two are heifers",
        },
        {
          dropOffId: "d2",
          ownerId: GONE,
          owner: "Ike Brandt",
          service: "Everything here",
          serviceKey: "full",
          ownerPullsCidrs: false,
          droppedOffOn: "2026-12-16",
          head: 3,
          pickedUp: true,
        },
        {
          dropOffId: "d3",
          ownerId: CORA,
          owner: "Cora Vance",
          service: "Breeding at their farm",
          serviceKey: "on_site",
          ownerPullsCidrs: false,
          droppedOffOn: "2026-12-27",
          breedingOn: "2026-12-27",
          site: "North lot",
          head: 8,
          pickedUp: false,
        },
      ],
    },
  ],
  customers: [
    { id: AMOS, label: "Amos Pruitt" },
    { id: NELL, label: "Nell Ortega" },
  ],
};

const page = (shown: View = view, unavailable = false) =>
  render(
    <ToastProvider>
      <GroupsScreen view={shown} unavailable={unavailable} />
    </ToastProvider>,
  );

beforeEach(() => {
  calls.groups.length = 0;
  calls.owners.length = 0;
  calls.refuse = undefined;
  calls.hold = undefined;
  calls.refreshed = 0;
  // jsdom has no dialog methods; the sheet only needs them to exist.
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

describe("the groups he sees", () => {
  it("shows each group with who is coming, how many, what the farm does and the notes", () => {
    page();
    const group = screen.getByRole("region", { name: "December group" });
    expect(within(group).getByText(/Starts Wednesday, Dec 16/)).toBeTruthy();
    expect(within(group).getByText("Fall calvers")).toBeTruthy();

    const nell = within(group).getByRole("button", { name: "Change Nell Ortega, 6 head" });
    expect(within(nell).getByText("They do CIDRs, they pull them too")).toBeTruthy();
    expect(within(nell).getByText("Two are heifers")).toBeTruthy();

    // Picked up and gone home: shown, and nothing to change.
    expect(within(group).getByText("Ike Brandt")).toBeTruthy();
    expect(within(group).queryByRole("button", { name: /Change Ike Brandt/ })).toBeNull();

    // A visit to their farm says the day.
    const cora = within(group).getByRole("button", { name: "Change Cora Vance, 8 head" });
    expect(within(cora).getByText("Breeding at their farm on Sunday, Dec 27")).toBeTruthy();
    expect(within(cora).getByText("North lot")).toBeTruthy();
  });

  it("says so when there are none, with the way to start one", async () => {
    page({ today: "2026-12-11", groups: [], customers: [] });
    expect(screen.getByText("No open groups")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Start a group" }));
    expect(screen.getByRole("dialog", { name: "Start a group" })).toBeTruthy();
  });

  it("says so when the groups could not be read, and offers no form", () => {
    page({ today: "", groups: [], customers: [] }, true);
    expect(screen.getByText("Could not load the groups")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Start/ })).toBeNull();
  });
});

describe("starting a group", () => {
  it("sends the name, the day the CIDRs go in and the note", async () => {
    page();
    await userEvent.click(screen.getByRole("button", { name: "Start another group" }));
    const form = screen.getByRole("dialog", { name: "Start a group" });

    const name = within(form).getByLabelText(/^Name/);
    await userEvent.clear(name);
    await userEvent.type(name, "January group");
    // The day is offered already: a Wednesday.
    const startsOn = (within(form).getByLabelText(/CIDRs go in on/) as HTMLInputElement).value;
    expect(new Date(`${startsOn}T12:00:00`).getDay()).toBe(3);
    await userEvent.type(within(form).getByLabelText(/^Notes/), "Spring calvers");
    await userEvent.click(within(form).getByRole("button", { name: "Start the group" }));

    expect(calls.groups).toEqual([
      {
        name: "January group",
        startsOn,
        notes: "Spring calvers",
        key: expect.stringMatching(/^[A-Za-z0-9_-]{8,80}$/),
        at: expect.any(Number),
      },
    ]);
    expect(await screen.findByText("January group started")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.refreshed).toBe(1);
  });

  it("shows a refusal in the form and keeps what he typed", async () => {
    calls.refuse = "There is already an open group called December group.";
    page();
    await userEvent.click(screen.getByRole("button", { name: "Start another group" }));
    const form = screen.getByRole("dialog", { name: "Start a group" });
    const name = within(form).getByLabelText(/^Name/) as HTMLInputElement;
    await userEvent.clear(name);
    await userEvent.type(name, "December group");
    await userEvent.type(within(form).getByLabelText(/^Notes/), "Fall calvers");
    await userEvent.click(within(form).getByRole("button", { name: "Start the group" }));

    expect(await within(form).findByRole("alert")).toHaveProperty(
      "textContent",
      "There is already an open group called December group.",
    );
    expect(screen.getByRole("dialog", { name: "Start a group" })).toBeTruthy();
    expect(name.value).toBe("December group");
    expect((within(form).getByLabelText(/^Notes/) as HTMLTextAreaElement).value).toBe(
      "Fall calvers",
    );
    expect(calls.refreshed).toBe(0);
  });

  it("asks again as the same ask, so a try after no signal finds the group it started", async () => {
    calls.refuse = "No signal. Try again in a moment.";
    page();
    await userEvent.click(screen.getByRole("button", { name: "Start another group" }));
    const form = screen.getByRole("dialog", { name: "Start a group" });
    await userEvent.click(within(form).getByRole("button", { name: "Start the group" }));
    expect(await within(form).findByText("No signal. Try again in a moment.")).toBeTruthy();

    // The second try is on its way: the old refusal is not left on the form.
    calls.refuse = undefined;
    let release = () => {};
    calls.hold = new Promise<void>((done) => {
      release = done;
    });
    await userEvent.click(within(form).getByRole("button", { name: "Start the group" }));
    expect(within(form).queryByText("No signal. Try again in a moment.")).toBeNull();
    release();
    expect(await screen.findByText(/group started$/)).toBeTruthy();

    expect(calls.groups).toHaveLength(2);
    expect(calls.groups[1]?.["key"]).toBe(calls.groups[0]?.["key"]);
    expect(calls.groups[1]?.["at"]).toBe(calls.groups[0]?.["at"]);
  });

  it("starts one group when the button is tapped twice or Enter follows the tap", async () => {
    let release = () => {};
    calls.hold = new Promise<void>((done) => {
      release = done;
    });
    page();
    await userEvent.click(screen.getByRole("button", { name: "Start another group" }));
    const form = screen.getByRole("dialog", { name: "Start a group" });
    await userEvent.click(within(form).getByRole("button", { name: "Start the group" }));
    await userEvent.click(within(form).getByRole("button", { name: "Start the group" }));
    await userEvent.type(within(form).getByLabelText(/^Name/), "{Enter}");
    expect(calls.groups).toHaveLength(1);

    release();
    expect(await screen.findByText(/group started$/)).toBeTruthy();
  });
});

describe("adding an owner", () => {
  const open = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Add an owner to December group" }));
    return screen.getByRole("dialog", { name: "Add an owner" });
  };

  it("takes a new owner by name with a phone, head, what the farm does and a note", async () => {
    page();
    const form = await open();
    // Which group it is for is on the sheet.
    expect(within(form).getByText("December group")).toBeTruthy();
    await userEvent.type(within(form).getByRole("combobox", { name: /Owner/ }), "Wade Harlan");
    await userEvent.click(await screen.findByRole("option", { name: "New owner: Wade Harlan" }));
    await userEvent.type(within(form).getByLabelText(/^Phone/), "940 555 0142");
    // The count is typed on a number pad, not stepped up one head at a time.
    const head = within(form).getByLabelText(/Head count/) as HTMLInputElement;
    expect(head.inputMode).toBe("numeric");
    await userEvent.type(head, "42");
    await userEvent.selectOptions(
      within(form).getByLabelText(/What the farm does/),
      "They do CIDRs and Lutalyse",
    );
    // The day they bring them is named, not "the Friday": a group can start any day.
    expect(within(form).getByText(/bring the cows on Friday, Dec 25 to be bred/)).toBeTruthy();
    await userEvent.type(within(form).getByLabelText(/^Notes/), "Brings his own chute help");
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));

    expect(calls.owners).toEqual([
      {
        groupId: GROUP,
        ownerName: "Wade Harlan",
        phone: "940 555 0142",
        head: 42,
        service: "own_cidr_lutalyse",
        ownerPullsCidrs: false,
        // They do the shots at home, so the day offered is the Friday.
        droppedOffOn: "2026-12-25",
        notes: "Brings his own chute help",
        changing: false,
      },
    ]);
    expect(await screen.findByText("Wade Harlan bringing 42 head to December group")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sends a customer from the list by id, and asks the day and place for their farm", async () => {
    page();
    const form = await open();
    await userEvent.click(within(form).getByRole("combobox", { name: /Owner/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Amos Pruitt" }));
    // Somebody on file has a phone on file: he is not asked for it.
    expect(within(form).queryByLabelText(/^Phone/)).toBeNull();
    await userEvent.type(within(form).getByLabelText(/Head count/), "12");

    await userEvent.selectOptions(
      within(form).getByLabelText(/What the farm does/),
      "Breeding at their farm",
    );
    expect(within(form).queryByLabelText(/Dropping off/)).toBeNull();
    await userEvent.type(within(form).getByLabelText(/Breeding day/), "2026-12-27");
    await userEvent.type(within(form).getByLabelText(/^Where/), "North lot");
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));

    expect(calls.owners).toEqual([
      {
        groupId: GROUP,
        ownerId: AMOS,
        head: 12,
        service: "on_site",
        ownerPullsCidrs: false,
        breedingOn: "2026-12-27",
        site: "North lot",
        notes: "",
        changing: false,
      },
    ]);
  });

  it("shows what is down for somebody already in the group, and changes it", async () => {
    page();
    const form = await open();
    await userEvent.click(within(form).getByRole("combobox", { name: /Owner/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Nell Ortega" }));

    expect(within(form).getByText("Nell Ortega is already in this group")).toBeTruthy();
    expect((within(form).getByLabelText(/What the farm does/) as HTMLSelectElement).value).toBe(
      "own_cidr",
    );
    expect(
      (within(form).getByLabelText(/They pull the CIDRs too/) as HTMLInputElement).checked,
    ).toBe(true);
    expect((within(form).getByLabelText(/^Notes/) as HTMLTextAreaElement).value).toBe(
      "Two are heifers",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Save the change" }));

    expect(calls.owners[0]).toMatchObject({
      groupId: GROUP,
      ownerId: NELL,
      head: 6,
      service: "own_cidr",
      ownerPullsCidrs: true,
      droppedOffOn: "2026-12-23",
      notes: "Two are heifers",
      changing: true,
    });
    expect(await screen.findByText("Nell Ortega: 6 head in December group")).toBeTruthy();
  });

  it("opens her row on what is down for her, and an emptied note goes as a change", async () => {
    page();
    await userEvent.click(screen.getByRole("button", { name: "Change Nell Ortega, 6 head" }));
    const form = screen.getByRole("dialog", { name: "Change Nell Ortega" });
    // Whose it is was the tap: there is no owner to pick again.
    expect(within(form).queryByRole("combobox", { name: /Owner/ })).toBeNull();

    await userEvent.clear(within(form).getByLabelText(/^Notes/));
    await userEvent.click(within(form).getByRole("button", { name: "Save the change" }));
    expect(calls.owners[0]).toMatchObject({ ownerId: NELL, notes: "", changing: true });
  });

  it("offers day 0, not the visit day, when cows from a farm visit are coming here after all", async () => {
    page();
    await userEvent.click(screen.getByRole("button", { name: "Change Cora Vance, 8 head" }));
    const form = screen.getByRole("dialog", { name: "Change Cora Vance" });
    expect((within(form).getByLabelText(/^Where/) as HTMLInputElement).value).toBe("North lot");
    await userEvent.selectOptions(
      within(form).getByLabelText(/What the farm does/),
      "Everything here",
    );
    expect((within(form).getByLabelText(/Dropping off/) as HTMLInputElement).value).toBe(
      "2026-12-16",
    );
    await userEvent.click(within(form).getByRole("button", { name: "Save the change" }));
    expect(calls.owners[0]).toMatchObject({
      ownerId: CORA,
      head: 8,
      service: "full",
      droppedOffOn: "2026-12-16",
    });
    expect(calls.owners[0]).not.toHaveProperty("breedingOn");
    expect(calls.owners[0]).not.toHaveProperty("site");
  });

  it("names the day in the field when they do the shots at home, not always the Friday", async () => {
    page();
    await userEvent.click(screen.getByRole("button", { name: "Change Nell Ortega, 6 head" }));
    const form = screen.getByRole("dialog", { name: "Change Nell Ortega" });
    await userEvent.selectOptions(
      within(form).getByLabelText(/What the farm does/),
      "They do CIDRs and Lutalyse",
    );
    // She was down for the 23rd already, so that day stays and is the one named.
    expect((within(form).getByLabelText(/Dropping off/) as HTMLInputElement).value).toBe(
      "2026-12-23",
    );
    expect(within(form).getByText(/bring the cows on Wednesday, Dec 23 to be bred/)).toBeTruthy();
  });

  it("says in the form what a head count has to be", async () => {
    page();
    const form = await open();
    await userEvent.click(within(form).getByRole("combobox", { name: /Owner/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Amos Pruitt" }));
    const head = within(form).getByLabelText(/Head count/) as HTMLInputElement;

    for (const wrong of ["0", "1e2", "201", "4.5"]) {
      await userEvent.clear(head);
      await userEvent.type(head, wrong);
      await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));
      expect(head.getAttribute("aria-invalid")).toBe("true");
      expect(within(form).getByText("Type how many head, from 1 to 200.")).toBeTruthy();
      // He is put back in the field, which may be past the edge of the sheet.
      expect(document.activeElement).toBe(head);
    }
    expect(calls.owners).toHaveLength(0);

    // Typing again takes the message off.
    await userEvent.clear(head);
    await userEvent.type(head, "12");
    expect(head.getAttribute("aria-invalid")).toBe("false");
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));
    expect(calls.owners[0]).toMatchObject({ ownerId: AMOS, head: 12 });
  });

  it("adds an owner once when the button is tapped twice", async () => {
    let release = () => {};
    calls.hold = new Promise<void>((done) => {
      release = done;
    });
    page();
    const form = await open();
    await userEvent.click(within(form).getByRole("combobox", { name: /Owner/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Amos Pruitt" }));
    await userEvent.type(within(form).getByLabelText(/Head count/), "4");
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));
    await userEvent.type(within(form).getByLabelText(/Head count/), "{Enter}");
    expect(calls.owners).toHaveLength(1);

    release();
    expect(await screen.findByText("Amos Pruitt bringing 4 head to December group")).toBeTruthy();
  });

  it("says how to pick an owner when a name was typed and never tapped", async () => {
    page();
    const form = await open();
    await userEvent.type(within(form).getByLabelText(/Head count/), "4");
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));

    const owner = within(form).getByRole("combobox", { name: /Owner/ });
    expect(owner.getAttribute("aria-invalid")).toBe("true");
    expect(within(form).getByText(/type one and tap “New owner”/)).toBeTruthy();
    expect(calls.owners).toHaveLength(0);
  });

  it("shows a refusal in the form and leaves it open", async () => {
    calls.refuse = 'Amos Pruitt is marked "Don\'t take their cattle".';
    page();
    const form = await open();
    await userEvent.click(within(form).getByRole("combobox", { name: /Owner/ }));
    await userEvent.click(await screen.findByRole("option", { name: "Amos Pruitt" }));
    await userEvent.type(within(form).getByLabelText(/Head count/), "4");
    await userEvent.click(within(form).getByRole("button", { name: "Add to the group" }));

    expect(await within(form).findByRole("alert")).toHaveProperty(
      "textContent",
      'Amos Pruitt is marked "Don\'t take their cattle".',
    );
    expect(calls.refreshed).toBe(0);
  });
});
