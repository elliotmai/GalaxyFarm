"use client";

import { PencilSimple } from "@phosphor-icons/react/dist/ssr";

import Link from "next/link";
import type { ReactNode } from "react";

import { AnimalFace, Pill, SafetyBadge, faceOf, type Tone } from "@galaxy-farm/ui";
import { ageInDays, safetyLabel, type Animal, type SafetyLevel } from "@galaxy-farm/core";
import type { CarrierCondition, GeneticDefect } from "@galaxy-farm/module-cattle";

import type { TagStrip } from "@/app/_components/tag-tile";

/**
 * One animal in the herd list (spec §7, §8).
 *
 * The anatomy is fixed, and it is fixed small on purpose: the tag, the name,
 * one muted line, and at most one chip. A row is for finding the animal, not
 * for reading her — the old table carried breed, status, pen, handling level
 * and withdrawal side by side, and on a phone that became a card per cow with
 * seven labeled pairs in it, which is a list nobody scans. Everything that
 * was dropped is one tap away on her own page.
 *
 * The one chip is the most important thing that is true of her today, chosen
 * by `flagFor` below rather than by whichever column happened to come first.
 */

/** The single state a row is allowed to shout about. */
export type HerdFlag =
  | { readonly kind: "pill"; readonly tone: Tone; readonly label: string }
  | { readonly kind: "safety"; readonly level: SafetyLevel };

/** A house-rule condition that is a carrier, to show as a chip on the row. */
export interface HerdCarrier {
  readonly defect: GeneticDefect;
  readonly condition: CarrierCondition;
}

/**
 * The carrier chip's words and tone. Ours is flagged (it blocks breeding);
 * a customer's is information only, because their herd is theirs to breed.
 * Undefined when nothing is carried, so an unknown or free animal has no chip.
 */
export function carrierChip(
  carriers: readonly HerdCarrier[],
  customer: boolean,
): { readonly tone: Tone; readonly label: string } | undefined {
  const carried = carriers.filter((row) => row.condition === "carrier");
  if (carried.length === 0) return undefined;
  const names = carried.map((row) => row.defect).join(", ");
  return customer
    ? { tone: "neutral", label: `${names} carrier (owner)` }
    : { tone: "danger", label: `${names} carrier` };
}

export interface HerdRowProps {
  readonly animal: Animal;
  /** TH, PHA and DS from the animal's profile; the chip is chosen from them. */
  readonly carriers?: readonly HerdCarrier[] | undefined;
  readonly href: string;
  readonly title: string;
  /** "Cow · 7 yr · Pasture 3" — already joined, so the row stays dumb. */
  readonly line: string;
  readonly flag?: HerdFlag | undefined;
  /**
   * Opens the editor. A customer's cow passes `editHref` instead: her herd is
   * edited on her owner's page, not from this list (Eli, 2026-12-02).
   */
  readonly onEdit?: (() => void) | undefined;
  readonly editHref?: string | undefined;
  readonly editLabel?: string | undefined;
}

export function HerdRow({
  animal,
  carriers,
  href,
  title,
  line,
  flag,
  onEdit,
  editHref,
  editLabel,
}: HerdRowProps) {
  const editClass =
    "mr-1 inline-flex min-h-target min-w-target shrink-0 items-center justify-center rounded-full text-muted hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-action";
  return (
    <li className="flex items-center bg-panel">
      {/*
        The whole row is the link. A row whose only target is the name puts
        the smallest thing on the screen in front of the most common action,
        and on a phone that is a thumb landing on the muted line and nothing
        happening.
      */}
      <Link
        href={href}
        className="flex min-h-[66px] min-w-0 flex-1 items-center gap-3 py-2 pl-4 pr-2 text-ink hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
      >
        {/* Her coat tile, with her ear tag in its color, or her letter when she goes by a name. */}
        <AnimalFace {...faceOf(animal, title)} size="sm" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate font-semibold">{title}</span>
          {line === "" ? null : <span className="truncate text-sm text-muted">{line}</span>}
        </span>
        {flag === undefined ? null : <span className="shrink-0">{renderFlag(flag)}</span>}
        {(() => {
          const chip = carrierChip(carriers ?? [], animal.ownership === "client");
          return chip === undefined ? null : (
            <span className="shrink-0">
              <Pill tone={chip.tone}>{chip.label}</Pill>
            </span>
          );
        })()}
      </Link>

      {/*
        Beside the link rather than inside it — a button nested in an anchor is
        two targets the browser has to guess between. The editor is where pen,
        barn and delete now live, so this is the one way to all three.
      */}
      {editHref !== undefined ? (
        <Link href={editHref} aria-label={editLabel ?? `Edit ${title}`} className={editClass}>
          <PencilSimple aria-hidden size={18} weight="regular" />
        </Link>
      ) : onEdit !== undefined ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={editLabel ?? `Edit ${title}`}
          className={editClass}
        >
          <PencilSimple aria-hidden size={18} weight="regular" />
        </button>
      ) : null}
    </li>
  );
}

function renderFlag(flag: HerdFlag): ReactNode {
  return flag.kind === "safety" ? (
    <SafetyBadge level={flag.level} size="compact" />
  ) : (
    <Pill tone={flag.tone}>{flag.label}</Pill>
  );
}

/** What matters about an animal today, in the order it matters. */
export interface FlagInput {
  readonly animal: Animal;
  readonly withdrawn: boolean;
  readonly unplaced: boolean;
  /** A customer's calf at side: here with its dam, or at home. */
  readonly atSide?: "here" | "home" | undefined;
  readonly due: Date | undefined;
  readonly now: Date;
}

/**
 * The one chip, chosen.
 *
 * In order: an animal that is not working here any more — sold, dead, retired
 * — is that before it is anything else; then a withdrawal, because that one sends meat or milk somewhere it
 * must not go; then a handling level that hurts people; then a calving; and
 * then a record with no pen, which is real but is paperwork; and a boarded
 * calf last of all. Levels below 4
 * stay off the list — a row of green chips is a row nobody reads, and the
 * level is on her page and on the pen board.
 */
export function flagFor({
  animal,
  withdrawn,
  unplaced,
  atSide,
  due,
  now,
}: FlagInput): HerdFlag | undefined {
  if (animal.status !== "active" && animal.status !== "boarding") {
    return { kind: "pill", tone: "neutral", label: capitalize(animal.status) };
  }
  if (withdrawn) return { kind: "pill", tone: "danger", label: "Withdrawal" };
  if (animal.safetyLevel >= 4) return { kind: "safety", level: animal.safetyLevel };
  if (due !== undefined) return { kind: "pill", tone: "action", label: dueLabel(due, now) };
  // A calf at side has no pen of its own: it is here with its dam, or at home.
  if (atSide === "here") return { kind: "pill", tone: "identity", label: "Here now" };
  if (atSide === "home") return { kind: "pill", tone: "neutral", label: "At home" };
  if (unplaced) return { kind: "pill", tone: "neutral", label: "No pen" };
  // Somebody else's calf, here on purpose — worth knowing, never urgent.
  if (animal.status === "boarding") return { kind: "pill", tone: "identity", label: "Boarding" };
  return undefined;
}

/**
 * The strip on her tag in the herd grid (look K3): only what wants somebody
 * today, or that she has left. "No pen" and "Boarding" stay off it: the group
 * she is drawn under and the owner's band already say those.
 */
export function stripFor(flag: HerdFlag | undefined, onFarm: boolean): TagStrip | undefined {
  if (flag === undefined) return undefined;
  if (flag.kind === "safety") return { tone: "danger", label: safetyLabel(flag.level) };
  if (flag.tone === "danger" || flag.tone === "action") {
    return { tone: flag.tone, label: flag.label };
  }
  return onFarm ? undefined : { tone: "neutral", label: flag.label };
}

const DAY = 86_400_000;

/**
 * "Due Sun", the way it is said in the yard.
 *
 * A weekday inside the week, because that is how a calving is talked about
 * and a date has to be converted in somebody's head first; a date past that,
 * because "Due Tue" a fortnight out is ambiguous. Counted in calendar days,
 * not elapsed hours, so a cow due tomorrow morning is "tomorrow" at 9pm.
 */
export function dueLabel(due: Date, now: Date): string {
  const days = Math.round((startOfDay(due) - startOfDay(now)) / DAY);
  if (days < 0) return `Overdue ${-days}d`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  if (days < 7) return `Due ${due.toLocaleDateString("en-US", { weekday: "short" })}`;
  return `Due ${due.toLocaleDateString("en-US", { day: "numeric", month: "short" })}`;
}

/**
 * Age in the unit somebody would use: days for the first fortnight, weeks to
 * three months, months to two years, years after that. A tilde marks a birth
 * date that is a guess, because every age-based rule reads the estimate flag
 * and the row should not look surer than the record is.
 */
export function ageLabel(animal: Pick<Animal, "dob" | "dobIsEstimate">, now: Date): string {
  const days = ageInDays(animal, now);
  if (days === undefined || days < 0) return "";
  const prefix = animal.dobIsEstimate ? "~" : "";
  if (days < 14) return `${prefix}${days} d`;
  if (days < 91) return `${prefix}${Math.floor(days / 7)} wk`;
  if (days < 730) return `${prefix}${Math.floor(days / 30.437)} mo`;
  return `${prefix}${Math.floor(days / 365.25)} yr`;
}

function startOfDay(value: Date): number {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
