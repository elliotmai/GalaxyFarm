import { redirect } from "next/navigation";

import type { Ulid } from "@galaxy-farm/core";

import { ChoresScreen } from "@/app/(admin)/admin/chores/_components/chores-screen";
import type { ChorePerson } from "@/app/(admin)/admin/chores/_components/day-sheet";
import { currentActor } from "@/lib/auth";
import { withDeadline } from "@/lib/deadline";
import { listUsers } from "@/lib/user-store";

export const metadata = { title: "Chores" };

/**
 * Chores — templates and today (§7).
 *
 * The server component establishes who is asking and nothing else; the day
 * itself is derived on the device from the templates and tasks already there,
 * so the list is on screen before the barn has found a bar of signal (§4.2).
 *
 * The one exception is who a chore can be given to, which lives only on the
 * server. It is handed over as a promise, not awaited: the page draws without
 * it and the Add chore form gains its Who field when the names land.
 */

const CHORE_ROLES: readonly string[] = ["owner", "member", "housesitter"];

/**
 * The people of the farm, by first name, as Today names them. Names only:
 * nothing else about an account leaves the server (§4.3). Never rejects: a
 * database that cannot be reached costs the Who field and nothing else.
 */
async function chorePeople(propertyId: Ulid): Promise<readonly ChorePerson[]> {
  try {
    const people = await withDeadline(listUsers(propertyId, new Date()), "who a chore can be for");
    return people
      .filter(
        (person) =>
          CHORE_ROLES.includes(person.user.role) &&
          (person.state === "active" || person.state === "invited"),
      )
      .map((person) => ({
        id: person.user.id,
        name: person.user.name.split(" ")[0] ?? person.user.name,
      }));
  } catch (error) {
    console.error("[chores:people]", error);
    return [];
  }
}

export default async function AdminChoresPage() {
  const actor = await currentActor();
  if (actor === undefined) redirect("/login?next=/admin/chores");

  return (
    <ChoresScreen
      propertyId={actor.propertyId}
      actorId={actor.id}
      people={chorePeople(actor.propertyId)}
    />
  );
}
