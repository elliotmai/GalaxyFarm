import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { can, type Ulid } from "@galaxy-farm/core";

import { Dashboard } from "@/app/(admin)/admin/_components/dashboard";
import type { PeopleNames } from "@/app/(admin)/admin/_components/chores-card";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { openAskSummary, type OpenAskSummary } from "@/lib/customer-flow-store";
import { listDevices } from "@/lib/device-store";
import { listUsers } from "@/lib/user-store";
import { listNotes } from "@/lib/office-store";
import { DEFAULT_TIMEZONE } from "@/lib/board-api";
import { database } from "@/lib/credential-store";
import { farmTimeZone } from "@/lib/sitter-store";
import { VIEW_COOKIE } from "@/lib/view-setting";
import { readSavedView } from "@/lib/view-store";
import type { OfficeNotes } from "@/app/(admin)/admin/_components/today-office";

export const metadata = { title: "Today" };

/**
 * Who a chore's `completedBy` names, by id.
 *
 * People by first name — the two who run the place, and a sitter — and barn
 * screens by their own name, because a kiosk tick is attributed to the
 * device rather than to whoever was standing at it. Names only: nothing else
 * about an account leaves the server, and the users table never reaches a
 * device (§4.3).
 *
 * Never rejects. A database that cannot be reached costs the names and
 * nothing else; every ticked row still says when.
 */
async function peopleNames(propertyId: Ulid): Promise<PeopleNames> {
  try {
    const [people, screens] = await withDeadline(
      Promise.all([listUsers(propertyId, new Date()), listDevices(propertyId)]),
      "the names behind the ticks",
    );
    return Object.fromEntries([
      ...screens.map((screen) => [screen.id, screen.name] as const),
      ...people.map(
        (person) => [person.user.id, person.user.name.split(" ")[0] ?? person.user.name] as const,
      ),
    ]);
  } catch (error) {
    console.error("[today:names]", error);
    return {};
  }
}

/**
 * The admin home.
 *
 * The server component's job is to establish who is asking; everything shown
 * is read from the device's own store by the client component below. That is
 * what makes this page render at the same speed with no signal as with five
 * bars (§4.2).
 *
 * The one exception is the names behind the ticks, which live only on the
 * server. They are handed over as a promise, not awaited: the page streams
 * without them and each "Done by" fills in when they land.
 */
/** The office whiteboard, for Today. Never rejects: a failed read says so on the board. */
async function officeNotes(propertyId: Ulid): Promise<OfficeNotes> {
  // The farm's zone rides with the notes, so the server and the device write
  // the same times (audit A27). A zone that will not load is the default one.
  const zone = withDeadline(farmTimeZone(database(), propertyId), "the farm's time zone").then(
    (found) => found ?? DEFAULT_TIMEZONE,
    () => DEFAULT_TIMEZONE,
  );
  try {
    const [notes, timeZone] = await Promise.all([
      withDeadline(listNotes(propertyId), "the office board"),
      zone,
    ]);
    return { notes, unavailable: false, timeZone };
  } catch (error) {
    console.error("[today:office]", error);
    return { notes: [], unavailable: true };
  }
}

/**
 * Customer requests waiting on the farm, for "Needs you". Only for people who
 * can answer them (the Requests screen's own rule). Never rejects.
 */
async function openAsks(propertyId: Ulid, mayAnswer: boolean): Promise<OpenAskSummary> {
  const none: OpenAskSummary = { count: 0, lines: [], unavailable: false };
  if (!mayAnswer) return none;
  try {
    return await withDeadline(openAskSummary(propertyId), "the customer requests");
  } catch (error) {
    console.error("[today:asks]", error);
    return { count: 0, lines: [], unavailable: true };
  }
}

export default async function AdminHomePage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin");

  // Somebody who saved Simple gets the Simple view where Today would be
  // (design requirements 2026-12-10, question 1), on every device they sign
  // in on. Only Today: every other address still opens, so the full app is
  // never locked away from them.
  if (
    actor.deviceId === undefined &&
    (actor.role === "owner" || actor.role === "member") &&
    (await readSavedView(actor.id, (await cookies()).get(VIEW_COOKIE)?.value)) === "simple"
  ) {
    redirect("/breeder");
  }

  return (
    <Dashboard
      propertyId={actor.propertyId}
      actorId={actor.id}
      names={peopleNames(actor.propertyId)}
      office={officeNotes(actor.propertyId)}
      asks={openAsks(actor.propertyId, can(actor, "records.write", new Date()))}
    />
  );
}
