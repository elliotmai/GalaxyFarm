import Link from "next/link";

import { Callout } from "@galaxy-farm/ui";

import { removeCow, saveCow } from "@/app/(account)/account/animals/_actions";
import { CowForm } from "@/app/_components/cow-form";
import { portalPage } from "@/app/(account)/account/_components/portal";

export const metadata = { title: "Add a cow" };
export const dynamic = "force-dynamic";

const LINK = "font-semibold text-action underline-offset-4 hover:underline";

export default async function AddCowPage() {
  const { view, unavailable } = await portalPage("/account/animals/new");
  return (
    <>
      <Link href="/account/animals" className={`${LINK} text-sm`}>
        Back to my cattle
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-ink">Add a cow</h1>
        <p className="text-density text-muted">
          Colour is all you need to start. Add her tag, brand or markings if she has them, and the
          calf at her side.
        </p>
      </header>
      {unavailable ? (
        <Callout tone="danger" title="Could not reach the farm">
          Try again in a minute.
        </Callout>
      ) : view.state !== "linked" ? (
        <Callout tone="neutral" title="Customer accounts only">
          Sign in with a customer account to add cattle.
        </Callout>
      ) : (
        <CowForm save={saveCow} remove={removeCow} doneHref="/account/animals" />
      )}
    </>
  );
}
