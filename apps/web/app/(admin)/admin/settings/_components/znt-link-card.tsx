"use client";

import { useEffect, useMemo, useState } from "react";

import {
  TIME_OF_DAY_LABELS,
  TIMES_OF_DAY,
  type TimeOfDay,
  type Ulid,
  type Zone,
} from "@galaxy-farm/core";
import type { FeedType } from "@galaxy-farm/module-feed";
import { Button, Callout, Card, Section, Select, useToast } from "@galaxy-farm/ui";

import { useRecords } from "@/lib/local/use-records";
import { LBS_PER_HEAD, rememberZntHerd, type ZntHerd } from "@/lib/znt-herd";

/**
 * ZNT, the breeding app (Connected apps).
 *
 * The client cows that come for a breeding group are kept in ZNT. Linked
 * here, they join the day sheet as one more feeding in the pasture at five
 * pounds a head, merged with the farm's own cattle fed there at the same time,
 * and ticking that chore records the feeding in ZNT, where the cubes are
 * counted.
 */
type State =
  | { readonly kind: "loading" }
  | { readonly kind: "off" }
  | { readonly kind: "denied" }
  | { readonly kind: "unreachable" }
  | { readonly kind: "on"; readonly herd: ZntHerd };

export function ZntLinkCard({ propertyId }: { readonly propertyId: Ulid }) {
  const query = useMemo(() => ({ propertyId }), [propertyId]);
  const { records: zones } = useRecords<Zone>("zones", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [zoneId, setZone] = useState("");
  const [feedTypeId, setFeed] = useState("");
  const [timeOfDay, setTime] = useState<TimeOfDay>("evening");
  const [saving, setSaving] = useState(false);
  const { show } = useToast();

  useEffect(() => {
    let live = true;
    void fetch("/api/znt", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401 || response.status === 403) {
          if (live) setState({ kind: "denied" });
          return;
        }
        const body = (await response.json()) as { connected: boolean; herd?: ZntHerd };
        if (!live) return;
        if (!body.connected) setState({ kind: "off" });
        else if (body.herd === undefined) setState({ kind: "unreachable" });
        else {
          setState({ kind: "on", herd: body.herd });
          if (body.herd.link !== undefined) {
            setZone(body.herd.link.zoneId);
            setFeed(body.herd.link.feedTypeId);
            setTime(body.herd.link.timeOfDay);
          }
        }
      })
      .catch(() => live && setState({ kind: "unreachable" }));
    return () => {
      live = false;
    };
  }, []);

  async function save() {
    setSaving(true);
    try {
      const response = await fetch("/api/znt", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ zoneId, feedTypeId, timeOfDay }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        propertyId?: string;
        herd?: ZntHerd;
        error?: string;
      };
      if (!response.ok || body.ok !== true) {
        show({ message: body.error ?? "Could not save the link", tone: "danger" });
        return;
      }
      if (body.herd !== undefined) {
        rememberZntHerd(body.propertyId ?? propertyId, body.herd);
        setState({ kind: "on", herd: body.herd });
      }
      show({ message: "Linked. The cattle feed chore is on today's sheet." });
    } catch {
      show({ message: "Could not save the link", tone: "danger" });
    } finally {
      setSaving(false);
    }
  }

  const pastures = zones.filter((zone) => zone.deletedAt === undefined);
  const cubes = feeds.filter((feed) => feed.active);

  return (
    <Section
      title="ZNT breeding cattle"
      description={`Client cows in ZNT are fed in the pasture at ${LBS_PER_HEAD} lb a head. Ticking their feed chore here records the feeding in ZNT, where the cubes are counted.`}
    >
      <Card>
        {state.kind === "loading" ? (
          <p>Asking ZNT…</p>
        ) : state.kind === "off" ? (
          <Callout tone="neutral" title="ZNT is not connected to this farm">
            <p>
              Set HIVE_ZNT_DATABASE_URL on the farm's Netlify site to Hive's znt_farm login, then
              come back here.
            </p>
          </Callout>
        ) : state.kind === "denied" ? (
          <Callout tone="neutral" title="You cannot see ZNT's herd">
            <p>Linking ZNT needs a farm manager's account.</p>
          </Callout>
        ) : state.kind === "unreachable" ? (
          <Callout tone="danger" title="ZNT did not answer">
            <p>Try again in a minute.</p>
          </Callout>
        ) : (
          <div className="flex flex-col gap-density">
            <p>
              {state.herd.breedingHead} breeding head on the place,{" "}
              {state.herd.breedingHead * LBS_PER_HEAD} lb a day. {state.herd.onHandBags} bags of
              cubes on hand by ZNT's count.
            </p>
            <Select
              label="Fed in"
              placeholder="Choose the pasture"
              value={zoneId}
              onChange={(event) => setZone(event.target.value)}
              options={pastures.map((zone) => ({ value: zone.id, label: zone.name }))}
            />
            <Select
              label="Feed"
              hint="The cubes they get. It should be the same feed the farm's own cattle get in the pasture, so one trip carries both."
              placeholder="Choose the feed"
              value={feedTypeId}
              onChange={(event) => setFeed(event.target.value)}
              options={cubes.map((feed) => ({ value: feed.id, label: feed.name }))}
            />
            <Select
              label="When"
              hint="Same time as the farm's own cattle there, and it is one chore. A different time, and it is its own."
              value={timeOfDay}
              onChange={(event) => setTime(event.target.value as TimeOfDay)}
              options={TIMES_OF_DAY.map((time) => ({
                value: time,
                label: TIME_OF_DAY_LABELS[time],
              }))}
            />
            <div>
              <Button
                variant="primary"
                busy={saving}
                disabled={zoneId === "" || feedTypeId === ""}
                onClick={() => void save()}
              >
                {state.herd.link === undefined ? "Link the feed chore" : "Save"}
              </Button>
            </div>
          </div>
        )}
      </Card>
    </Section>
  );
}
