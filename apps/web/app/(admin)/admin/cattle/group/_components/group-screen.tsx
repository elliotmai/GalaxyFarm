"use client";

import { DotsThree } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Tabs,
  TextInput,
  useToast,
} from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import {
  catchList,
  phaseOf,
  type BreedingGroup,
  type GroupPhase,
} from "@galaxy-farm/module-cattle";

import { fromDateInput, toDateInput } from "@/lib/date-input";

import { formatDay } from "./format";
import { GroupPanel } from "./group-panel";
import { HeatsPanel } from "./heats-panel";
import { TodayPanel } from "./today-panel";
import { useGroup } from "./use-group";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * The breeding group: who is in it, what needs doing to them today, and who
 * is in heat. Client cows boarding for the round and our own, worked on one
 * protocol (CIDR in on day 0, out with Lutalyse on day 7, bred on heat over
 * days 9 to 11).
 */

const PHASE_WORDS: Readonly<Record<GroupPhase, string>> = {
  before: "Starts soon",
  cidr: "CIDRs in",
  heat_watch: "Watching for heat",
  breeding: "Breeding days",
  after: "Breeding done",
};

export function GroupScreen({ propertyId, actorId }: { propertyId: Ulid; actorId: Ulid }) {
  const [chosenId, setChosenId] = useState<Ulid | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(false);
  // The other groups and "New group", behind one button: they are needed a few
  // times a season, and as a row of their own they pushed the tags down a screen.
  const [menu, setMenu] = useState(false);
  const api = useGroup(propertyId, actorId, chosenId);
  const { group, facts } = api;

  // The clock is read after mount, so the server render and the first client
  // render agree (a `new Date()` in render made the subtitle hydrate differently).
  const [now, setNow] = useState<Date | undefined>(undefined);
  useEffect(() => setNow(new Date()), []);
  const phase = group === undefined || now === undefined ? undefined : phaseOf(group, now);
  const subtitle =
    group === undefined || phase === undefined
      ? undefined
      : phase.phase === "before"
        ? `Starts ${formatDay(group.startsOn)}`
        : `Day ${phase.day} · ${PHASE_WORDS[phase.phase]}`;

  const others = api.liveGroups;
  const past = api.pastGroups;

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title={group?.name ?? "Breeding group"}
          subtitle={subtitle}
          actions={
            <span className="flex items-center gap-1">
              {/* The log was a tab row of its own above this page (audit B2). On a
                  phone it is in the menu, so the one button fits beside the title
                  and the tags start a row higher. It is our herd's, and lives
                  under Animals › Cattle › Breeding, so it says whose it is. */}
              <Link
                href="/admin/cattle/breeding"
                className="hidden min-h-target items-center px-2 text-sm font-semibold text-action underline-offset-4 hover:underline sm:inline-flex"
              >
                Our herd's breeding log
              </Link>
              {group === undefined ? null : (
                <Button variant="ghost" aria-haspopup="dialog" onClick={() => setEditing(true)}>
                  Edit group
                </Button>
              )}
              <Button
                variant="ghost"
                aria-haspopup="dialog"
                aria-label="Other groups, a new group, and our herd's breeding log"
                onClick={() => setMenu(true)}
              >
                <DotsThree aria-hidden size={24} weight="bold" />
              </Button>
            </span>
          }
        />

        {api.loading ? (
          <RecordsWait />
        ) : group === undefined || facts === undefined ? (
          <EmptyState
            title="No breeding group yet"
            detail={
              past.length > 0
                ? "The last group is finished and every cow is home. Start the next one with the day the CIDRs go in, or open a past group from the menu."
                : "Start one with the day the CIDRs go in. The catch list, heat checks and pick-ups follow from that day."
            }
            action={
              <Button variant="primary" onClick={() => setCreating(true)}>
                Start a group
              </Button>
            }
          />
        ) : (
          <Tabs
            label="Breeding group views"
            // The default depends on the day's data, so every choice is written.
            writeDefault
            defaultTab={
              // Heats on the days the job is "tap a tag, say what you saw": heat
              // watch and breeding days, and any time a cow needs breeding now.
              // The run sheet on protocol days.
              ["heat_watch", "breeding"].includes(phaseOf(group, new Date()).phase) ||
              catchList(facts, new Date()).some((job) => job.kind === "breed")
                ? "heats"
                : "today"
            }
            tabs={[
              { id: "today", label: "Run sheet" },
              { id: "heats", label: "Heats" },
              { id: "group", label: "Owners and cattle" },
            ]}
          >
            {(active) =>
              active === "heats" ? (
                <HeatsPanel api={api} facts={facts} />
              ) : active === "group" ? (
                <GroupPanel api={api} group={group} />
              ) : (
                <TodayPanel api={api} facts={facts} />
              )
            }
          </Tabs>
        )}
      </div>

      {menu ? (
        <Modal title="Breeding groups" onClose={() => setMenu(false)}>
          {others.length < 2 ? null : (
            <ul className="flex flex-col gap-2">
              {others.map((candidate) => (
                <li key={candidate.id}>
                  <Button
                    block
                    variant={candidate.id === group?.id ? "primary" : "secondary"}
                    aria-pressed={candidate.id === group?.id}
                    onClick={() => {
                      setChosenId(candidate.id);
                      setMenu(false);
                    }}
                  >
                    {candidate.name}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {past.length === 0 ? null : (
            <section aria-label="Past groups" className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold text-muted">Past groups</h3>
              <ul className="flex flex-col gap-2">
                {past.map((candidate) => (
                  <li key={candidate.id}>
                    <Button
                      block
                      variant={candidate.id === group?.id ? "primary" : "secondary"}
                      aria-pressed={candidate.id === group?.id}
                      onClick={() => {
                        setChosenId(candidate.id);
                        setMenu(false);
                      }}
                    >
                      {candidate.name} · {formatDay(candidate.startsOn)}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <Button
            block
            onClick={() => {
              setMenu(false);
              setCreating(true);
            }}
          >
            New group
          </Button>
          <Link
            href="/admin/cattle/breeding"
            className="inline-flex min-h-target items-center justify-center font-semibold text-action underline-offset-4 hover:underline sm:hidden"
          >
            Our herd's breeding log
          </Link>
        </Modal>
      ) : null}

      {editing && group !== undefined ? (
        <EditGroup group={group} update={api.updateGroup} onDone={() => setEditing(false)} />
      ) : null}

      {creating ? (
        <NewGroup
          onDone={(id) => {
            setCreating(false);
            if (id !== undefined) setChosenId(id);
          }}
          create={api.createGroup}
        />
      ) : null}
    </PageBody>
  );
}

/** The next Wednesday, the day the CIDRs usually go in. */
function nextWednesday(from = new Date()): Date {
  const day = new Date(from);
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() + ((3 - day.getDay() + 7) % 7));
  return day;
}

/** Rename a group or move the day the CIDRs go in. Steps, heats and breedings already logged keep their own dates. */
function EditGroup({
  group,
  update,
  onDone,
}: {
  group: BreedingGroup;
  update: ReturnType<typeof useGroup>["updateGroup"];
  onDone: () => void;
}) {
  const formId = useId();
  const { show } = useToast();
  const [name, setName] = useState(group.name);
  const [startsOn, setStartsOn] = useState(toDateInput(group.startsOn));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const day = fromDateInput(startsOn);
    if (day === undefined || name.trim() === "") return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await update(group.id, { name: name.trim(), startsOn: day });
      if (!result.ok) {
        show({ message: "Could not save the group", tone: "danger" });
        return;
      }
      show({ message: "Group saved", tone: "success" });
      onDone();
    } catch {
      show({
        message: "Could not save the group. Check the signal and try again.",
        tone: "danger",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Edit breeding group"
      onClose={onDone}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Save
          </Button>
          <Button onClick={onDone}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
        <TextInput
          label="CIDRs go in on"
          hint="Day 0. The run sheet, heat days and calendar move with it. Anything already logged keeps its own date."
          type="date"
          value={startsOn}
          onChange={(e) => setStartsOn(e.target.value)}
          required
        />
      </form>
    </Modal>
  );
}

function NewGroup({
  onDone,
  create,
}: {
  onDone: (id?: Ulid) => void;
  create: ReturnType<typeof useGroup>["createGroup"];
}) {
  const formId = useId();
  const { show } = useToast();
  const start = nextWednesday();
  const [name, setName] = useState(`${start.toLocaleDateString("en-US", { month: "long" })} group`);
  const [startsOn, setStartsOn] = useState(toDateInput(start));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const day = fromDateInput(startsOn);
    if (day === undefined || name.trim() === "") return;
    saving.current = true;
    setBusy(true);
    try {
      const result = await create({ name: name.trim(), startsOn: day });
      if (!result.ok) {
        show({ message: "Could not start the group", tone: "danger" });
        return;
      }
      show({ message: `${result.value.name} started`, tone: "success" });
      onDone(result.value.id);
    } catch {
      show({
        message: "Could not start the group. Check the signal and try again.",
        tone: "danger",
      });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Start a breeding group"
      onClose={() => onDone()}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Start group
          </Button>
          <Button onClick={() => onDone()}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="Name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
        />
        <TextInput
          label="CIDRs go in on"
          hint="Day 0. CIDR out and Lutalyse a week later, breeding on days 9 to 11."
          type="date"
          value={startsOn}
          onChange={(event) => setStartsOn(event.target.value)}
          required
        />
      </form>
    </Modal>
  );
}
