"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import type { Ulid, Zone } from "@galaxy-farm/core";
import { Modal } from "@galaxy-farm/ui";
import type { PetSpecies } from "@galaxy-farm/module-pets";
import type { EggLog, FlockAdjustment } from "@galaxy-farm/module-poultry";

import type { AnimalGroup } from "@/app/(admin)/admin/animals/_components/animal-entries";
import { AnimalsScreen } from "@/app/(admin)/admin/animals/_components/animals-screen";
import {
  CHICKEN_ACTIONS,
  ChickensGlance,
  HORSE_ACTIONS,
  HorsesGlance,
  petActions,
  PetsGlance,
} from "@/app/(admin)/admin/animals/_components/species-glance";
import { FlockEditor } from "@/app/(admin)/admin/chickens/flock/_components/flock-editor";
import { HorseEditor } from "@/app/(admin)/admin/horses/_components/horse-editor";
import { PetEditor } from "@/app/(admin)/admin/pets/_components/pet-panel";
import { useRecords } from "@/lib/local/use-records";

/**
 * Each species' own page — Horses, Chickens, Dogs, Cats — on the herd page's
 * shape (V2 Animals, decision 44 in the spec).
 *
 * All four are the Animals screen with one species in it: the count, search,
 * Filter & group, that species' classes as chips, the list opening each
 * animal's own page, and Add. What differs is only how an animal is added,
 * which is each species' existing form, so there is still one way to write a
 * horse, a pet or a flock. The species' own tools (pens, feeding, breeding,
 * eggs, vet and medicine) sit in the strip above, where cattle's do.
 */

interface PageProps {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}

/** What "Add animal" can add from the every-animal list, in the order the farm keeps them. */
const ADD_KINDS = [
  { kind: "cattle", label: "Cow, bull or calf" },
  { kind: "horse", label: "Horse" },
  { kind: "flock", label: "Flock of chickens" },
  { kind: "dog", label: "Dog" },
  { kind: "cat", label: "Cat" },
  { kind: "reptile", label: "Reptile" },
] as const;
type AddKind = (typeof ADD_KINDS)[number]["kind"];

/** `/admin/animals`: every animal on the place. Its Add asks which kind first (audit B17). */
export function AllAnimalsPage({ propertyId, actorId }: PageProps) {
  return (
    <AnimalsScreen
      propertyId={propertyId}
      add={{
        label: "Add animal",
        render: (close) => <AddAnyAnimal propertyId={propertyId} actorId={actorId} close={close} />,
      }}
    />
  );
}

/**
 * One question, then that kind's own form. "Add animal" used to open the
 * cattle form without saying so, and a cat took a trip to Cats first.
 */
function AddAnyAnimal({ propertyId, actorId, close }: PageProps & { readonly close: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState<Exclude<AddKind, "cattle"> | undefined>();

  if (kind === "horse") {
    return (
      <HorseEditor horse={undefined} propertyId={propertyId} actorId={actorId} onClose={close} />
    );
  }
  if (kind === "flock") return <NewFlock propertyId={propertyId} actorId={actorId} close={close} />;
  if (kind !== undefined) {
    return (
      <PetEditor
        pet={undefined}
        species={kind}
        health={[]}
        plans={[]}
        propertyId={propertyId}
        actorId={actorId}
        onClose={close}
      />
    );
  }

  return (
    <Modal title="Add an animal" description="What kind?" onClose={close}>
      <ul className="grid grid-cols-2 gap-2">
        {ADD_KINDS.map((choice) => (
          <li key={choice.kind}>
            <button
              type="button"
              // Cattle keep their one add form, on the herd page.
              onClick={() =>
                choice.kind === "cattle" ? router.push("/admin/cattle?add=1") : setKind(choice.kind)
              }
              className="flex min-h-14 w-full items-center rounded-density border border-edge bg-panel px-3 text-left font-semibold text-ink hover:border-action focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-action"
            >
              {choice.label}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** The flock form needs the place's zones and counts, read only once somebody picks chickens. */
function NewFlock({ propertyId, actorId, close }: PageProps & { readonly close: () => void }) {
  const query = { propertyId };
  const { records: adjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: eggLogs } = useRecords<EggLog>("eggLogs", query);
  return (
    <FlockEditor
      adjustments={adjustments}
      zones={zones}
      eggLogs={eggLogs}
      propertyId={propertyId}
      actorId={actorId}
      onClose={close}
    />
  );
}

export function HorsesPage({ propertyId, actorId }: PageProps) {
  return (
    <AnimalsScreen
      propertyId={propertyId}
      species="horses"
      basePath="/admin/horses"
      glance={<HorsesGlance propertyId={propertyId} />}
      actions={HORSE_ACTIONS}
      add={{
        label: "Add horse",
        render: (close) => (
          <HorseEditor
            horse={undefined}
            propertyId={propertyId}
            actorId={actorId}
            onClose={close}
          />
        ),
      }}
    />
  );
}

export function DogsPage({ propertyId, actorId }: PageProps) {
  return <PetsPage propertyId={propertyId} actorId={actorId} species="dog" />;
}

export function CatsPage({ propertyId, actorId }: PageProps) {
  return <PetsPage propertyId={propertyId} actorId={actorId} species="cat" />;
}

export function ReptilesPage({ propertyId, actorId }: PageProps) {
  return <PetsPage propertyId={propertyId} actorId={actorId} species="reptile" />;
}

/** Each pet species' group, page and add label, in one place. */
const PET_PAGES: Readonly<
  Record<PetSpecies, { readonly group: AnimalGroup; readonly path: string; readonly add: string }>
> = {
  dog: { group: "dogs", path: "/admin/pets/dogs", add: "Add dog" },
  cat: { group: "cats", path: "/admin/pets/cats", add: "Add cat" },
  reptile: { group: "reptiles", path: "/admin/pets/reptiles", add: "Add reptile" },
};

function PetsPage({ propertyId, actorId, species }: PageProps & { readonly species: PetSpecies }) {
  const page = PET_PAGES[species];
  return (
    <AnimalsScreen
      propertyId={propertyId}
      species={page.group}
      basePath={page.path}
      glance={<PetsGlance propertyId={propertyId} species={species} />}
      actions={petActions(species)}
      add={{
        label: page.add,
        render: (close) => (
          <PetEditor
            pet={undefined}
            species={species}
            // A new pet has no records yet, so its delete has nothing to name.
            health={[]}
            plans={[]}
            propertyId={propertyId}
            actorId={actorId}
            onClose={close}
          />
        ),
      }}
    />
  );
}

export function ChickensPage({ propertyId, actorId }: PageProps) {
  const query = { propertyId };
  const { records: adjustments } = useRecords<FlockAdjustment>("flockAdjustments", query);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: eggLogs } = useRecords<EggLog>("eggLogs", query);

  return (
    <AnimalsScreen
      propertyId={propertyId}
      species="chickens"
      basePath="/admin/chickens/flock"
      glance={<ChickensGlance propertyId={propertyId} />}
      actions={CHICKEN_ACTIONS}
      add={{
        label: "Add flock",
        render: (close) => (
          <FlockEditor
            adjustments={adjustments}
            zones={zones}
            eggLogs={eggLogs}
            propertyId={propertyId}
            actorId={actorId}
            onClose={close}
          />
        ),
      }}
    />
  );
}
