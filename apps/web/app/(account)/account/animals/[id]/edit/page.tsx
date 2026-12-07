import { notFound } from "next/navigation";

import { Callout } from "@galaxy-farm/ui";

import { removeCow, saveCalf, saveCow } from "@/app/(account)/account/animals/_actions";
import { CalfForm } from "@/app/_components/calf-form";
import { CowForm } from "@/app/_components/cow-form";
import { portalPage } from "@/app/(account)/account/_components/portal";

export const metadata = { title: "Change a cow" };
export const dynamic = "force-dynamic";

/** One of their listed cows, while she is still theirs to change. */
export default async function EditCowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { view, unavailable } = await portalPage(`/account/animals/${id}/edit`);
  if (unavailable) {
    return (
      <Callout tone="danger" title="Could not reach the farm">
        Try again in a minute.
      </Callout>
    );
  }
  const calf = view.calves.find((candidate) => candidate.id === id);
  if (calf !== undefined) {
    return (
      <>
        <h1 className="text-ink">{calf.name}</h1>
        <CalfForm
          calf={{
            id: calf.id,
            name: calf.name === calf.tag || calf.name === calf.color ? undefined : calf.name,
            tag: calf.tag,
            color: calf.color,
            identification: calf.identification,
            breed: calf.breed,
            notes: calf.notes,
            sex: calf.sex,
            bornOn:
              calf.bornOn === undefined
                ? undefined
                : calf.bornOn.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    timeZone: view.timeZone,
                  }),
            dam: calf.dam,
          }}
          save={saveCalf}
          doneHref="/account/animals"
        />
      </>
    );
  }
  const cow = view.cows.find((candidate) => candidate.id === id);
  if (cow === undefined) notFound();
  return (
    <>
      <h1 className="text-ink">
        {cow.name ?? (cow.tag === "No tag" ? `${cow.color ?? "Cow"}, no tag` : cow.tag)}
      </h1>
      {cow.editable ? (
        <CowForm save={saveCow} remove={removeCow} doneHref="/account/animals" cow={cow} />
      ) : (
        <Callout tone="neutral" title="She is at the farm">
          The farm keeps her record now. Send them a note under Requests if something is wrong.
        </Callout>
      )}
    </>
  );
}
