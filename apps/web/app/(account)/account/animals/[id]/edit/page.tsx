import Link from "next/link";
import { notFound } from "next/navigation";

import { Callout } from "@galaxy-farm/ui";

import { removeCow, saveCow } from "@/app/(account)/account/animals/_actions";
import { CowForm } from "@/app/_components/cow-form";
import { portalPage } from "@/app/(account)/account/_components/portal";

export const metadata = { title: "Change a cow" };
export const dynamic = "force-dynamic";

const LINK = "font-semibold text-action underline-offset-4 hover:underline";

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
  const cow = view.cows.find((candidate) => candidate.id === id);
  if (cow === undefined) notFound();
  return (
    <>
      <Link href="/account/animals" className={`${LINK} text-sm`}>
        Back to my cattle
      </Link>
      <h1 className="text-ink">
        {cow.tag === "No tag" ? `${cow.colour ?? "Cow"}, no tag` : cow.tag}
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
