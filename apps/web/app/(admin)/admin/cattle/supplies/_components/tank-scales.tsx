"use client";

import { Copy, Scales } from "@phosphor-icons/react/dist/ssr";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Button, Modal, StatusChip, TextInput, useToast } from "@galaxy-farm/ui";

import type { ScaleView } from "@/lib/tank-scale-store";

/**
 * The scales under the semen tanks (`lib/tank-scale-store.ts`).
 *
 * One card per tank on a scale: the nitrogen left, the days until it reaches
 * the minimum, and one button for "I just filled it". A scale that has not
 * been calibrated shows its three setup steps instead. Alerts also go to the
 * owner's phone, so this screen is for looking, not for watching.
 *
 * The weights come from the server, not from the local store: a scale is not
 * a record anyone edits offline.
 */

type Json = { ok: boolean; key?: string; scale?: ScaleView; error?: string };

async function post(body: Record<string, unknown>): Promise<Json> {
  try {
    const response = await fetch("/api/tank-scales", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await response.json()) as Json;
  } catch {
    return { ok: false, error: "No connection. Try again when you have signal." };
  }
}

function useScales() {
  const [scales, setScales] = useState<ScaleView[] | undefined>();
  const [offline, setOffline] = useState(false);
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/tank-scales", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      setScales(((await response.json()) as { scales: ScaleView[] }).scales);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [load]);
  return { scales, offline, reload: load };
}

function ago(iso: string | null): string {
  if (iso === null) return "never";
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 2) return "just now";
  if (minutes < 120) return `${minutes} min ago`;
  return minutes < 2880
    ? `${Math.round(minutes / 60)} hours ago`
    : `${Math.round(minutes / 1440)} days ago`;
}

function Sparkline({ series }: { readonly series: ScaleView["series"] }) {
  if (series.length < 3) return null;
  const xs = series.map((point) => point.at);
  const ys = series.map((point) => point.ln2Kg);
  const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
  const points = series
    .map(
      (point) =>
        `${(((point.at - x0) / (x1 - x0 || 1)) * 100).toFixed(1)},${(26 - ((point.ln2Kg - y0) / (y1 - y0 || 1)) * 24).toFixed(1)}`,
    )
    .join(" ");
  return (
    <svg
      role="img"
      aria-label={`Nitrogen over the last week, from ${y0.toFixed(1)} to ${y1.toFixed(1)} kilograms`}
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      className="h-10 w-full max-w-xs text-action"
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function SetupSteps({
  scale,
  onChange,
}: {
  readonly scale: ScaleView;
  readonly onChange: () => void;
}) {
  const { show } = useToast();
  const [known, setKnown] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      const result = await post({ id: scale.id, ...body });
      show(
        result.ok
          ? { message: done }
          : { message: result.error ?? "That did not work", tone: "danger" },
      );
      if (result.ok) onChange();
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  const copy: Record<string, { title: string; text: string }> = {
    zero: {
      title: "1. Set zero",
      text: "Take everything off the platform, wait for the next report, then press the button.",
    },
    weight: {
      title: "2. Teach it a weight",
      text: "Put something of known weight on the platform (two 5-gallon water jugs are about 38 kg) and type what it weighs.",
    },
    full: {
      title: "3. Mark the tank full",
      text: "Take the weight off. Set the tank on the platform right after filling it to its usual level, then press the button. The empty weight of the tank comes from this.",
    },
  };
  const step = copy[scale.nextStep];
  if (step === undefined) return null;

  return (
    <div className="flex flex-col gap-2 rounded-density border border-rule bg-raised px-density py-3">
      <p className="font-semibold text-ink">{step.title}</p>
      <p className="text-sm text-muted">{step.text}</p>
      <p className="text-sm text-muted">
        Last raw reading:{" "}
        <span className="gf-numeric">
          {scale.lastRaw === null ? "none yet" : Math.round(scale.lastRaw)}
        </span>
        , {ago(scale.lastSeenAt)}. While you set up, the scale reports every 30 seconds.
      </p>
      {scale.nextStep === "weight" ? (
        <TextInput
          label="Weight on the platform (kg)"
          type="number"
          inputMode="decimal"
          numeric
          value={known}
          onChange={(event) => setKnown(event.target.value)}
        />
      ) : null}
      <div>
        <Button
          variant="primary"
          busy={busy}
          onClick={() =>
            void run(
              scale.nextStep === "weight"
                ? { action: "weight", knownKg: Number(known) }
                : { action: scale.nextStep },
              "Saved",
            )
          }
        >
          {scale.nextStep === "zero"
            ? "Set zero"
            : scale.nextStep === "weight"
              ? "Save weight"
              : "Tank is full"}
        </Button>
      </div>
    </div>
  );
}

function ScaleCard({
  scale,
  onChange,
}: {
  readonly scale: ScaleView;
  readonly onChange: () => void;
}) {
  const { show } = useToast();
  const [busy, setBusy] = useState(false);
  const urgent = scale.alerts.some((alert) => alert.urgent);

  async function filled() {
    setBusy(true);
    try {
      const result = await post({ action: "filled", id: scale.id });
      show(
        result.ok
          ? { message: "Noted. The count of days starts again from now." }
          : { message: result.error ?? "That did not work", tone: "danger" },
      );
      if (result.ok) onChange();
    } catch {
      show({ message: "That did not save. Check the signal and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-2 px-density py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 basis-48 flex-col gap-0.5">
          <span className="font-semibold text-ink">{scale.name}</span>
          <span className="text-sm text-muted">
            {scale.online ? "Reporting" : "Not reporting"}, last heard {ago(scale.lastSeenAt)}
          </span>
        </div>
        {scale.alerts.length > 0 ? (
          <StatusChip
            kind={urgent ? "overdue" : "due"}
            label={urgent ? "Needs nitrogen" : "Watch"}
          />
        ) : null}
      </div>

      {!scale.calibrated || scale.nextStep !== "done" ? (
        <SetupSteps scale={scale} onChange={onChange} />
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <p className="text-ink">
              <span className="gf-numeric text-2xl font-semibold">
                {scale.ln2Kg?.toFixed(1) ?? "?"}
              </span>{" "}
              <span className="text-sm text-muted">kg of nitrogen</span>
              {scale.percentFull === null ? null : (
                <span className="gf-numeric text-sm text-muted">
                  {" "}
                  · {Math.round(scale.percentFull)}% of {scale.capacityLiters} L
                </span>
              )}
            </p>
            <p className="text-ink">
              <span className="gf-numeric text-2xl font-semibold">{scale.daysLeft ?? "?"}</span>{" "}
              <span className="text-sm text-muted">days until the minimum</span>
            </p>
          </div>
          <p className="text-sm text-muted">
            Losing <span className="gf-numeric">{scale.rateKgPerDay.toFixed(2)}</span> kg a day
            {scale.rateMeasured ? "" : " (an estimate until it has watched a day or two)"}
            {scale.lastRefillAt === null ? "" : `. Last filled ${ago(scale.lastRefillAt)}`}.
          </p>
          <Sparkline series={scale.series} />
        </>
      )}

      {scale.alerts.map((alert) => (
        <p key={alert.kind} role="alert" className="text-sm text-danger">
          <span className="font-semibold">{alert.title}.</span> {alert.body}
        </p>
      ))}

      {scale.nextStep === "done" ? (
        <div>
          <Button busy={busy} onClick={() => void filled()}>
            I just filled it
          </Button>
        </div>
      ) : null}
    </li>
  );
}

function AddScale({
  onClose,
  onCreated,
}: {
  readonly onClose: () => void;
  readonly onCreated: (key: string) => void;
}) {
  const saving = useRef(false);
  const formId = useId();
  const [tank, setTank] = useState("");
  const [liters, setLiters] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving.current) return;
    const capacity = Number(liters);
    if (liters.trim() === "" || Number.isNaN(capacity) || capacity < 5 || capacity > 120) {
      setError("Enter the tank's liquid nitrogen capacity in liters, like 25");
      return;
    }
    saving.current = true;
    setBusy(true);
    try {
      const result = await post({
        action: "create",
        capacityLiters: capacity,
        ...(tank.trim() === "" ? {} : { tank: tank.trim() }),
      });
      if (!result.ok || result.key === undefined) {
        setError(result.error ?? "Could not add that");
        return;
      }
      onCreated(result.key);
    } catch {
      setError("That did not save. Check the signal and try again.");
    } finally {
      setBusy(false);
      saving.current = false;
    }
  }

  return (
    <Modal
      title="Add a scale"
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add scale
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-density"
      >
        <TextInput
          label="Tank name"
          hint="As written on its straws, like 1 or Gold. Leave blank for the one tank nobody named."
          value={tank}
          onChange={(event) => setTank(event.target.value)}
        />
        <TextInput
          label="Capacity (liters)"
          hint="On the tank's label or in its manual."
          type="number"
          inputMode="decimal"
          numeric
          value={liters}
          onChange={(event) => setLiters(event.target.value)}
          required
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

function KeyShown({
  keyText,
  onClose,
}: {
  readonly keyText: string;
  readonly onClose: () => void;
}) {
  const { show } = useToast();
  return (
    <Modal
      title="Key for this scale"
      placement="side"
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          I saved it
        </Button>
      }
    >
      <div className="flex flex-col gap-density">
        <p className="text-sm text-ink">
          Put this in the scale&rsquo;s <span className="font-mono">secrets.h</span> as the key for
          this tank. It is shown once and cannot be read back; if it is lost, remove the scale and
          add it again.
        </p>
        <code className="break-all rounded-density border border-rule bg-raised px-density py-2 font-mono text-sm text-ink">
          {keyText}
        </code>
        <div>
          <Button
            onClick={() => {
              void navigator.clipboard
                .writeText(keyText)
                .then(() => show({ message: "Key copied" }));
            }}
          >
            <Copy aria-hidden size={18} weight="regular" /> Copy key
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function TankScales() {
  const { scales, offline, reload } = useScales();
  const [adding, setAdding] = useState(false);
  const [key, setKey] = useState<string | undefined>();

  if (scales === undefined) return null;

  return (
    <section aria-labelledby="tank-scales" className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 id="tank-scales" className="gf-label flex-1">
          Tank scales
        </h2>
        <Button onClick={() => setAdding(true)}>Add a scale</Button>
      </div>

      {scales.length === 0 ? (
        <p className="flex items-start gap-2 text-sm text-muted">
          <Scales aria-hidden size={20} weight="regular" className="mt-0.5 shrink-0" />A scale under
          each tank weighs the nitrogen all day and tells your phone how many days are left. Add one
          when the hardware is built.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-rule rounded-density border border-rule bg-panel">
          {scales.map((scale) => (
            <ScaleCard key={scale.id} scale={scale} onChange={() => void reload()} />
          ))}
        </ul>
      )}
      {offline ? (
        <p className="text-sm text-muted">Showing the last numbers. No connection right now.</p>
      ) : null}

      {adding ? (
        <AddScale
          onClose={() => setAdding(false)}
          onCreated={(created) => {
            setAdding(false);
            setKey(created);
            void reload();
          }}
        />
      ) : null}
      {key === undefined ? null : <KeyShown keyText={key} onClose={() => setKey(undefined)} />}
    </section>
  );
}
