"use client";

import { useMemo } from "react";

import type { Contact, Ulid } from "@galaxy-farm/core";

import { labelerFor, type AnimalLabel } from "@/lib/cattle-names";
import { useRecords } from "@/lib/local/use-records";

/** The cattle labeller for a client screen, from the contacts on the device. */
export function useAnimalLabel(propertyId: Ulid): AnimalLabel {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: contacts } = useRecords<Contact>("contacts", query);
  return useMemo(() => labelerFor(contacts), [contacts]);
}
