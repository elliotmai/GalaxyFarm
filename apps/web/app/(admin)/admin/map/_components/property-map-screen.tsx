"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";

import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Section,
  SpatialEditor,
  propertyPalette,
  useConfirmDelete,
  useToast,
  type SpatialDraft,
  type SpatialReassignment,
  type SpatialView,
} from "@galaxy-farm/ui";
import {
  describeZoneExtent,
  encodeUlid,
  isOnProperty,
  livesInHouse,
  moveRefusal,
  moveToZone,
  labelerFor,
  standingDividers,
  type AnimalLabel,
  zoneAssignmentSchema,
  zoneSchema,
  type Contact,
  type Divider,
  type Property,
  type Ulid,
  type WaterSource,
  type Zone,
  type ZoneAssignment,
  type Animal,
} from "@galaxy-farm/core";
import {
  withCalvesAtFoot,
  type CalvingRecord,
  type CattleProfile,
} from "@galaxy-farm/module-cattle";

import {
  BLANK_FENCE,
  draftFromFence,
  fenceErrors,
  fenceFromDraft,
  withFence,
  withFenceToggled,
  withoutFence,
  type FenceDraft,
} from "@/app/(admin)/admin/map/_components/fences";
import { GoogleSatelliteLayer } from "@/app/(admin)/admin/map/_components/google-satellite-layer";
import { FenceEditor, ZoneMapPanel } from "@/app/(admin)/admin/map/_components/zone-map-panel";
import {
  ChipGroup,
  LandRow,
  RowAction,
  RowList,
  StatusLine,
} from "@/app/(admin)/admin/pastures/_components/land-kit";
import { mapsApiKey, mapsNotConfigured } from "@/lib/google-maps";
import { animalChips, zoneShapes } from "@/lib/map-shapes";
import { offlineImagery, offlineImageryGap } from "@/lib/offline-imagery";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";

/**
 * The property map (spec §7, §8) — the shared `SpatialEditor` in property mode.
 *
 * This screen used to be the map: it loaded the Maps API, built Google
 * polygons out of zone boundaries, and listened for clicks on Google's canvas.
 * Everything about a pen therefore needed Google to be reachable, and the
 * offline background §8 asks for could never have been the same code path — it
 * would have been a second implementation of the same drawing.
 *
 * So the editor draws the pens now, in SVG over lat/lng, and the background is
 * a slot: Google's tiles online, an owned NAIP snapshot when there is no
 * signal, neither knowing about the other. What is left here is composition —
 * flattening zones and animals into shapes and chips, and turning a dragged
 * chip into the two writes that move an animal.
 */

/** How she is named in a message: her label, or the word for a cow nobody has named. */
function namedOr(label: AnimalLabel, animal: Animal, fallback: string): string {
  return animal.ownership === "client" ||
    animal.name !== undefined ||
    animal.tagNumber !== undefined
    ? label(animal)
    : fallback;
}

export function PropertyMapScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const { show } = useToast();
  const query = useMemo(() => ({ propertyId }), [propertyId]);

  const { records: allZones } = useRecords<Zone>("zones", query);
  const { records: animals } = useRecords<Animal>("animals", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: properties } = useRecords<Property>("properties", query);
  const { records: water } = useRecords<WaterSource>("waterSources", query);
  const { records: profiles } = useRecords<CattleProfile>("cattleProfiles", query);
  const { records: calvings } = useRecords<CalvingRecord>("calvingRecords", query);
  const { records: contacts } = useRecords<Contact>("contacts", query);

  // Off-site zones have no ground here to draw, and prompting somebody to
  // trace a boundary for a collection facility two counties away is noise.
  const zones = useMemo(() => allZones.filter(isOnProperty), [allZones]);
  const property = properties.find((entry) => entry.id === propertyId) ?? properties[0];

  const zoneApi = useMutations<Zone>("zones", "zones", zoneSchema, propertyId, actorId);
  const placements = useMutations<ZoneAssignment>(
    "zoneAssignments",
    "zoneAssignments",
    zoneAssignmentSchema,
    propertyId,
    actorId,
  );

  const confirmDelete = useConfirmDelete();

  const [draft, setDraft] = useState<SpatialDraft | undefined>();
  const [saving, setSaving] = useState(false);
  /** Why the aerial tiles failed — about the background only, never a save. */
  const [error, setError] = useState<string | undefined>();
  /** The zone whose map panel is open. */
  const [openZoneId, setOpenZoneId] = useState<Ulid | undefined>();
  /**
   * A fence being added or edited. It outlives the panel while its line is on
   * the map being drawn, and the form comes back with the line filled in.
   */
  const [fence, setFence] = useState<
    | {
        readonly zoneId: Ulid;
        readonly editing: Divider | undefined;
        readonly draft: FenceDraft;
        readonly errors: Readonly<Record<string, string>>;
      }
    | undefined
  >();
  /** A move into resting ground, waiting to be confirmed. */
  const [challenge, setChallenge] = useState<{ animal: Animal; zone: Zone } | undefined>();

  // Read once per mount. "Who is in this pen" is a question about now, and a
  // fresh Date on every render would rebuild every shape on every keystroke.
  const now = useMemo(() => new Date(), []);

  const label = useMemo(() => labelerFor(contacts), [contacts]);
  const shapes = useMemo(
    () => zoneShapes(zones, animals, assignments, now, label),
    [zones, animals, assignments, now, label],
  );
  const chips = useMemo(
    () => animalChips(zones, animals, assignments, now, [], label),
    [zones, animals, assignments, now, label],
  );

  const indoorZoneIds = useMemo(
    () => new Set(zones.filter((zone) => zone.indoor).map((zone) => zone.id)),
    [zones],
  );

  /**
   * Which background is behind the pens.
   *
   * Google when it is configured and loading; ours when it is not. Never both
   * — the owned image is drawn inside the editor's canvas and would cover the
   * tiles, and paying for a map load nobody can see is the worst of both.
   */
  const googleAvailable = mapsApiKey() !== undefined && error === undefined;
  const cached = useMemo(
    () => (property === undefined ? undefined : offlineImagery(property)),
    [property],
  );
  const imagery = googleAvailable ? undefined : cached;

  const onMapFailure = useCallback((reason: string) => setError(reason), []);
  const backdrop = useMemo(
    () =>
      googleAvailable
        ? (view: SpatialView) => <GoogleSatelliteLayer view={view} onFailure={onMapFailure} />
        : undefined,
    [googleAvailable, onMapFailure],
  );

  /**
   * Move an animal, as two writes rather than one edit.
   *
   * The open assignment closes and a new one opens, which is what makes "where
   * was she in March" answerable — and it is why they are separate patches: a
   * device that syncs the close but not the open must not end up with the
   * animal nowhere.
   *
   * Dragging a cow brings her unweaned calves (§6): they run with her until
   * weaning, so a chip dropped on a new pasture is the pair, not half of it.
   */
  const performMove = useCallback(
    async (animal: Animal, zone: Zone) => {
      const at = new Date();
      const party = withCalvesAtFoot([animal.id], {
        animals,
        profiles,
        calvings,
        assignments,
        indoorZoneIds,
        asOf: at,
      });

      let herMove: { opened: boolean; ok: boolean } = { opened: false, ok: true };
      let calvesMoved = 0;
      for (const member of party) {
        const { closed, opened } = moveToZone(
          assignments,
          {
            id: encodeUlid(at.getTime()) as Ulid,
            propertyId,
            createdAt: at,
            updatedAt: at,
            animalId: member.animalId,
            zoneId: zone.id,
            indoor: zone.indoor,
            at,
            // A pet is in one place at a time (calves at foot are never pets).
            onePlace: member.animalId === animal.id && livesInHouse(animal),
          },
          indoorZoneIds,
        );

        // Side by side: each close is its own record, and an animal holding a
        // stall and a pasture has two to close before the new one may open.
        await Promise.all(
          closed.map((entry) => placements.update(entry.id, { periodTo: entry.periodTo })),
        );

        const ok = opened === undefined ? true : (await placements.create(opened)).ok;
        if (member.withDamId === undefined) herMove = { opened: opened !== undefined, ok };
        else if (opened !== undefined && ok) calvesMoved += 1;
      }

      const withCalves =
        calvesMoved === 0
          ? ""
          : calvesMoved === 1
            ? ", with her calf"
            : `, with ${calvesMoved} calves`;

      if (!herMove.opened) {
        // Already there. Saying so is the honest answer to the gesture that
        // was made; writing a second identical assignment was the old one.
        show({
          message: `${namedOr(label, animal, "She")} is already in ${zone.name}${withCalves}`,
          tone: "info",
        });
        return;
      }

      show(
        herMove.ok
          ? { message: `Moved to ${zone.name}${withCalves}`, tone: "success" }
          : { message: "That move would not save.", tone: "danger" },
      );
    },
    [animals, assignments, calvings, indoorZoneIds, label, placements, profiles, propertyId, show],
  );

  const onReassign = useCallback(
    (move: SpatialReassignment) => {
      const animal = animals.find((candidate) => candidate.id === move.chipId);
      const zone = zones.find((candidate) => candidate.id === move.toShapeId);
      if (animal === undefined || zone === undefined) return;

      // An area, the garden, the chute, or a coop for anything but poultry (Eli, 2026-12-16).
      const refusal = moveRefusal(animal, zone);
      if (refusal !== undefined) {
        show({ message: refusal, tone: "danger" });
        return;
      }

      // Resting ground is being kept empty on purpose (§5.1), and the person
      // dragging is usually not the person who rested it. Challenged, not
      // refused — sometimes you do need to put a cow on it.
      if (zone.resting) {
        setChallenge({ animal, zone });
        return;
      }

      void performMove(animal, zone);
    },
    [animals, performMove, show, zones],
  );

  const saveBoundary = useCallback(async () => {
    if (draft === undefined || draft.boundary.length < 3 || draft.open === true) return;
    setSaving(true);

    try {
      // The editor deals in plain string ids — it has never heard of a ULID,
      // and that is the boundary (§4.1). This is the seam where they become
      // ours again; the id came out of a zone we handed it in the first place.
      const outcome = await zoneApi.update(draft.shapeId as Ulid, { boundary: draft.boundary });
      if (outcome.ok) {
        show({ tone: "success", message: `Boundary saved — ${draft.boundary.length} corners.` });
        setDraft(undefined);
      } else {
        // A toast, not `error`: that one is about the aerial tiles, and
        // setting it switched the background off over a failed save.
        show({ tone: "danger", message: "That boundary would not save." });
      }
    } finally {
      setSaving(false);
    }
  }, [draft, show, zoneApi]);

  /** Trace a zone's boundary — from its corners when it has some. */
  const startTrace = (zone: Zone) => {
    setOpenZoneId(undefined);
    setFence(undefined);
    setDraft({ shapeId: zone.id, boundary: zone.boundary ?? [] });
  };

  /**
   * Take a zone's boundary off the map.
   *
   * Confirmed, because the corners took a walk round the fence line to put
   * there, and offered with an undo for the same reason.
   */
  const removeBoundary = async (zone: Zone) => {
    const previous = zone.boundary;
    if (previous === undefined) return;
    setOpenZoneId(undefined);
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: `${zone.name} boundary`,
      entity: "boundary",
      dependents: [],
      consequence: "The zone stays; it is no longer drawn, and its animals list beside the map.",
      action: "Remove",
    });
    if (!confirmed) {
      setOpenZoneId(zone.id);
      return;
    }
    const outcome = await zoneApi.update(zone.id, { boundary: undefined });
    if (!outcome.ok) {
      show({ tone: "danger", message: "That boundary would not come off." });
      return;
    }
    show({
      message: `${zone.name} is no longer drawn`,
      action: {
        label: "Undo",
        onAct: () => void zoneApi.update(zone.id, { boundary: previous }),
      },
    });
  };

  /** Start a new fence: its line first, on the map, then the form. */
  const startFence = (zone: Zone) => {
    setOpenZoneId(undefined);
    setFence({ zoneId: zone.id, editing: undefined, draft: BLANK_FENCE, errors: {} });
    setDraft({ shapeId: zone.id, boundary: [], open: true, label: "the new fence" });
  };

  const openFence = (zone: Zone, divider: Divider) => {
    setOpenZoneId(undefined);
    setFence({ zoneId: zone.id, editing: divider, draft: draftFromFence(divider), errors: {} });
  };

  /** Back to the zone's panel — where a fence was opened from. */
  const closeFence = () => {
    const zoneId = fence?.zoneId;
    setFence(undefined);
    setDraft(undefined);
    setOpenZoneId(zoneId);
  };

  /** The line is drawn; back to the form with it. */
  const finishFenceLine = () => {
    if (fence === undefined || draft === undefined) return;
    setFence({
      ...fence,
      draft: { ...fence.draft, line: draft.boundary },
      errors: Object.fromEntries(
        Object.entries(fence.errors).filter(([field]) => field !== "line"),
      ),
    });
    setDraft(undefined);
  };

  /** Drawing cancelled: a redraw goes back to its form, a new fence is dropped. */
  const cancelDraft = () => {
    if (draft?.open === true && fence !== undefined) {
      if (fence.editing !== undefined || fence.draft.line.length >= 2) {
        setDraft(undefined);
        return;
      }
      closeFence();
      return;
    }
    setDraft(undefined);
  };

  const saveFence = async () => {
    if (fence === undefined || saving) return;
    const zone = zones.find((candidate) => candidate.id === fence.zoneId);
    if (zone === undefined) return;

    if (fence.draft.line.length < 2) {
      setFence({
        ...fence,
        errors: { line: "Draw the line on the map first — two points at least." },
      });
      return;
    }

    const divider = fenceFromDraft(fence.editing?.id ?? encodeUlid(Date.now()), fence.draft);
    const next = withFence(zone, divider);
    setSaving(true);
    const outcome = await zoneApi
      .update(zone.id, { dividers: next })
      .finally(() => setSaving(false));
    if (!outcome.ok) {
      setFence({
        ...fence,
        errors: fenceErrors(
          outcome.error,
          next.findIndex((candidate) => candidate.id === divider.id),
        ),
      });
      return;
    }
    show({
      tone: "success",
      message: fence.editing === undefined ? `${divider.name} added` : `${divider.name} saved`,
    });
    closeFence();
  };

  /** Up or down, in one tap — the thing that changes, more than the fence. */
  const toggleFence = async (zone: Zone, divider: Divider) => {
    const outcome = await zoneApi.update(zone.id, {
      dividers: withFenceToggled(zone, divider.id),
    });
    show(
      outcome.ok
        ? { message: divider.up ? `${divider.name} is down` : `${divider.name} is up` }
        : { tone: "danger", message: "Could not change that" },
    );
  };

  const removeFence = async (zone: Zone, divider: Divider) => {
    setFence(undefined);
    const confirmed = await confirmDelete({
      tier: "standard",
      recordName: divider.name,
      entity: "temporary fence",
      dependents: [],
      action: "Delete",
    });
    if (!confirmed) {
      setFence({ zoneId: zone.id, editing: divider, draft: draftFromFence(divider), errors: {} });
      return;
    }
    const previous = zone.dividers ?? [];
    const outcome = await zoneApi.update(zone.id, { dividers: withoutFence(zone, divider.id) });
    if (!outcome.ok) {
      show({ tone: "danger", message: "Could not delete that fence" });
      return;
    }
    setOpenZoneId(zone.id);
    show({
      message: `${divider.name} deleted`,
      action: { label: "Undo", onAct: () => void zoneApi.update(zone.id, { dividers: previous }) },
    });
  };

  /**
   * Start tracing a zone, or stop.
   *
   * Adjusting starts from the corners that are already there; drawing starts
   * empty. Redrawing a traced pen from scratch is "Start over" once the
   * corners are on screen, where somebody can see what they are about to
   * throw away.
   */
  const traceAction = (zone: Zone) =>
    draft?.shapeId === zone.id ? (
      <RowAction label={`Stop tracing ${zone.name}`} onClick={() => setDraft(undefined)}>
        Cancel
      </RowAction>
    ) : (
      <RowAction
        label={`${zone.boundary === undefined ? "Draw" : "Adjust"} ${zone.name}`}
        onClick={() => startTrace(zone)}
      >
        {zone.boundary === undefined ? "Draw" : "Adjust"}
      </RowAction>
    );

  const isDrawn = (zone: Zone) => (zone.boundary?.length ?? 0) >= 3;

  /** The one line under a zone: what it is, how it is drawn, its fencing. */
  function lineFor(zone: Zone): string {
    const standing = standingDividers(zone);
    return [
      capitalize(zone.type.replace(/_/g, " ")),
      isDrawn(zone) ? `${zone.boundary?.length ?? 0} corners` : undefined,
      (zone.dividers ?? []).length === 0
        ? undefined
        : standing.length === 0
          ? "temporary fencing down"
          : `${standing.length} temporary fence${standing.length === 1 ? "" : "s"} up`,
    ]
      .filter((part) => part !== undefined)
      .join(" · ");
  }

  const [onlyUndrawn, setOnlyUndrawn] = useState(false);

  const noKey = mapsApiKey() === undefined;
  const gap = property === undefined ? undefined : offlineImageryGap(property);
  const drawnCount = zones.filter(isDrawn).length;
  /** Nothing drawn and no farm location: the canvas has no ground to tap. */
  const unplaced =
    drawnCount === 0 && (property?.latitude === undefined || property.longitude === undefined);
  const openZone = zones.find((zone) => zone.id === openZoneId);
  const fenceZone =
    fence === undefined ? undefined : zones.find((zone) => zone.id === fence.zoneId);

  return (
    <PageBody>
      <PageHeader
        eyebrow="Places"
        title="Property map"
        subtitle={`${drawnCount} of ${zones.length} zones drawn`}
      />

      {/*
        What is wrong with the background, one line each rather than a stack
        of boxes above the map. The pens are drawn either way — they are
        stored as coordinates, not as a picture — so none of this stops work,
        and the long setup text waits behind its own toggle.
      */}
      {noKey || unplaced || error !== undefined || (imagery === undefined && gap !== undefined) ? (
        <div className="flex flex-col gap-1">
          {/*
            Nothing drawn and nowhere to center on is a map with no ground to
            tap — Draw would open an empty gray box and every tap in it would
            be ignored. Said first, with the way out, because nothing else on
            this screen works until it is done.
          */}
          {!unplaced ? null : (
            <StatusLine tone="action">
              The map needs to know where the farm is before the first boundary can be drawn.{" "}
              <Link
                href="/admin/settings"
                className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
              >
                Set the location in Settings
              </Link>
            </StatusLine>
          )}
          {error === undefined ? null : (
            <StatusLine tone="danger">
              The aerial view could not be shown: {error} The pens are still drawn and editable.
            </StatusLine>
          )}
          {noKey ? (
            <details className="text-sm text-muted">
              <summary className="inline-flex min-h-target cursor-pointer flex-wrap items-center gap-x-1">
                The aerial view is not connected.{" "}
                <span className="font-semibold text-action">How to connect it</span>
              </summary>
              <p className="max-w-prose pb-2">{mapsNotConfigured()}</p>
            </details>
          ) : null}
          {imagery === undefined && gap !== undefined ? (
            <details className="text-sm text-muted">
              <summary className="inline-flex min-h-target cursor-pointer flex-wrap items-center gap-x-1">
                No offline background yet. <span className="font-semibold text-action">Why</span>
              </summary>
              <p className="max-w-prose pb-2">
                {gap} Google&rsquo;s tiles cannot stand in for it: their terms do not permit storing
                them, which is the whole reason for keeping our own.
              </p>
            </details>
          ) : null}
        </div>
      ) : null}

      <Section
        title="Aerial view"
        description={
          draft === undefined
            ? "Drag an animal to move it; tap one for its instructions"
            : draft.open === true
              ? "Tap each point along the fence; drag a point to move it"
              : "Tap each corner; drag a corner to move it"
        }
        actions={
          draft === undefined ? undefined : (
            <span className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                onClick={() => setDraft({ ...draft, boundary: draft.boundary.slice(0, -1) })}
                disabled={draft.boundary.length === 0 || saving}
                why={draft.boundary.length === 0 ? "No points yet" : undefined}
              >
                {draft.open === true ? "Undo point" : "Undo corner"}
              </Button>
              <Button
                variant="ghost"
                onClick={() => setDraft({ ...draft, boundary: [] })}
                disabled={draft.boundary.length === 0 || saving}
                why={draft.boundary.length === 0 ? "No points yet" : undefined}
              >
                Start over
              </Button>
              <Button variant="ghost" onClick={cancelDraft} disabled={saving}>
                Cancel
              </Button>
              {draft.open === true ? (
                <Button
                  variant="primary"
                  onClick={finishFenceLine}
                  disabled={draft.boundary.length < 2}
                  why={"A fence line needs two points"}
                >
                  Use this line
                </Button>
              ) : (
                <Button
                  variant="primary"
                  onClick={() => void saveBoundary()}
                  disabled={draft.boundary.length < 3 || saving}
                  why={
                    draft.boundary.length < 3
                      ? "A boundary needs at least three corners"
                      : undefined
                  }
                >
                  {saving ? "Saving…" : "Save boundary"}
                </Button>
              )}
            </span>
          )
        }
      >
        <Card>
          <SpatialEditor
            palette={propertyPalette}
            shapes={shapes}
            chips={chips}
            {...(backdrop === undefined ? {} : { backdrop })}
            {...(imagery === undefined ? {} : { imagery })}
            {...(property?.latitude === undefined || property.longitude === undefined
              ? {}
              : { fallbackCenter: { lat: property.latitude, lng: property.longitude } })}
            {...(draft === undefined ? {} : { draft })}
            onDraftChange={setDraft}
            onReassign={onReassign}
            label="Aerial view of the property"
          />
        </Card>
      </Section>

      <Section title="Zones">
        {zones.length === 0 ? (
          <EmptyState
            title="No zones yet"
            detail="Add the pens and pastures under Pastures and water, then come back and draw them."
            action={
              <Link
                href="/admin/pastures"
                className="inline-flex min-h-target items-center font-semibold text-action underline-offset-2 hover:underline"
              >
                Go to Pastures and water
              </Link>
            }
          />
        ) : (
          <>
            {drawnCount === zones.length ? null : (
              <ChipGroup
                label="Filter zones"
                chips={[
                  { key: "", label: "All", count: zones.length },
                  { key: "undrawn", label: "Not drawn", count: zones.length - drawnCount },
                ]}
                value={onlyUndrawn ? "undrawn" : ""}
                onChange={(key) => setOnlyUndrawn(key === "undrawn")}
              />
            )}
            <RowList label="Zones and their boundaries">
              {zones
                .filter((zone) => !onlyUndrawn || !isDrawn(zone))
                .map((zone) => {
                  const standing = standingDividers(zone);
                  return (
                    <LandRow
                      key={zone.id}
                      title={describeZoneExtent(zone)}
                      line={lineFor(zone)}
                      // Not drawn is the one thing to fix; fencing up is the
                      // one thing worth noticing on ground that is drawn.
                      chip={
                        !isDrawn(zone)
                          ? { tone: "neutral", label: "Not drawn" }
                          : standing.length > 0
                            ? { tone: "action", label: `${standing.length} up` }
                            : undefined
                      }
                      openLabel={`Open ${zone.name} on the map`}
                      onOpen={() => setOpenZoneId(zone.id)}
                      action={traceAction(zone)}
                    />
                  );
                })}
            </RowList>
          </>
        )}
      </Section>

      {openZone === undefined ? null : (
        <ZoneMapPanel
          key={openZone.id}
          zone={openZone}
          water={water}
          onClose={() => setOpenZoneId(undefined)}
          onTrace={() => startTrace(openZone)}
          onRemoveBoundary={() => void removeBoundary(openZone)}
          onAddFence={() => startFence(openZone)}
          onOpenFence={(divider) => openFence(openZone, divider)}
          onToggleFence={(divider) => void toggleFence(openZone, divider)}
        />
      )}

      {fence === undefined || fenceZone === undefined || draft !== undefined ? null : (
        <FenceEditor
          key={fence.editing?.id ?? "new"}
          zone={fenceZone}
          draft={fence.draft}
          editing={fence.editing}
          water={water}
          errors={fence.errors}
          busy={saving}
          onChange={(next) => setFence({ ...fence, draft: next })}
          onRedraw={() =>
            setDraft({
              shapeId: fenceZone.id,
              boundary: fence.draft.line,
              open: true,
              label: fence.draft.name.trim() === "" ? "the fence" : fence.draft.name.trim(),
            })
          }
          onSave={() => void saveFence()}
          onCancel={closeFence}
          onDelete={() => {
            if (fence.editing !== undefined) void removeFence(fenceZone, fence.editing);
          }}
        />
      )}

      {challenge === undefined ? null : (
        <Modal
          title={`Move ${namedOr(label, challenge.animal, "her")} onto ${challenge.zone.name}?`}
          onClose={() => setChallenge(undefined)}
        >
          <p className="text-density text-ink">
            {challenge.zone.name} is resting — it is being kept empty on purpose to let the grass
            come back. Moving stock onto it now undoes that.
          </p>
          <div className="mt-density flex gap-2">
            <Button variant="ghost" onClick={() => setChallenge(undefined)}>
              Leave her where she is
            </Button>
            <Button
              onClick={() => {
                const { animal, zone } = challenge;
                setChallenge(undefined);
                void performMove(animal, zone);
              }}
            >
              Move her anyway
            </Button>
          </div>
        </Modal>
      )}
    </PageBody>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
