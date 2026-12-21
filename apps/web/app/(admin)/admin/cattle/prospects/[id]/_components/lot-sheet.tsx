"use client";

import { LotMedia } from "./lot-media";
import { useState } from "react";
import { Check, Heart, Question, Star, X } from "@phosphor-icons/react/dist/ssr";

import { Button, DetailList, Modal, Select, TextArea, TextInput } from "@galaxy-farm/ui";
import { fromDollars, toDollars, type Ulid } from "@galaxy-farm/core";
import { linksFromText, type LotVerdict, type SaleLot } from "@galaxy-farm/module-cattle";

import { PhotoPanel } from "@/app/_components/photo-panel";
import { mergeLinks } from "@/lib/sale-import";

/**
 * One lot, as a sheet that is easy to use with a thumb (Eli, 2026-12-20).
 *
 * The things done at the sale come first and are large: like, maybe, pass; the
 * stars; the price it made. The footer holds Previous and Next so a whole row
 * of pens is walked without going back to the list. Notes and the bid save
 * when the box is left, so nothing is lost by tapping Next.
 */

const VERDICTS: readonly {
  id: Exclude<LotVerdict, "unseen">;
  label: string;
  Icon: typeof Heart;
}[] = [
  { id: "like", label: "Like", Icon: Heart },
  { id: "maybe", label: "Maybe", Icon: Question },
  { id: "pass", label: "Pass", Icon: X },
];

const BIG =
  "inline-flex min-h-14 flex-1 items-center justify-center gap-2 border text-base font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action";

export interface LotSheetProps {
  readonly lot: SaleLot;
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onChange: (patch: Partial<SaleLot>) => Promise<string | undefined>;
  readonly onPrevious: (() => void) | undefined;
  readonly onNext: (() => void) | undefined;
  readonly onClose: () => void;
}

export function LotSheet({
  lot,
  propertyId,
  actorId,
  onChange,
  onPrevious,
  onNext,
  onClose,
}: LotSheetProps) {
  return (
    <Modal
      title={`Lot ${lot.lotNumber}`}
      description={lot.name}
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button
            onClick={onPrevious}
            disabled={onPrevious === undefined}
            why="This is the first lot"
          >
            Previous
          </Button>
          <Button
            variant="primary"
            onClick={onNext}
            disabled={onNext === undefined}
            why="This is the last lot"
          >
            Next lot
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Done
          </Button>
        </>
      }
    >
      {/* Keyed by lot so half-typed text never carries to the next one. */}
      <LotBody
        key={lot.id}
        lot={lot}
        propertyId={propertyId}
        actorId={actorId}
        onChange={onChange}
      />
    </Modal>
  );
}

function LotBody({
  lot,
  propertyId,
  actorId,
  onChange,
}: Pick<LotSheetProps, "lot" | "propertyId" | "actorId" | "onChange">) {
  const [notes, setNotes] = useState(lot.notes ?? "");
  const [bid, setBid] = useState(lot.maxBid === undefined ? "" : String(toDollars(lot.maxBid)));
  const [price, setPrice] = useState(
    lot.soldPrice === undefined ? "" : String(toDollars(lot.soldPrice)),
  );
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | undefined>();

  async function save(patch: Partial<SaleLot>) {
    setError(await onChange(patch));
  }

  const setVerdict = (id: LotVerdict) => save({ verdict: lot.verdict === id ? "unseen" : id });
  const setRating = (value: number) => save({ rating: lot.rating === value ? undefined : value });
  const setPass = (key: "ratingCatalog" | "ratingPens" | "ratingRing", value: string) =>
    save({ [key]: value === "" ? undefined : Number(value) } as Partial<SaleLot>);

  const priceCents = price.trim() === "" ? undefined : fromDollars(price);

  return (
    <div className="flex flex-col gap-density">
      <div role="group" aria-label="How do you feel about her" className="flex gap-2">
        {VERDICTS.map(({ id, label, Icon }) => {
          const on = lot.verdict === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => void setVerdict(id)}
              className={`${BIG} ${on ? "border-action bg-action/15 text-ink" : "border-edge bg-panel text-ink hover:bg-raised"}`}
            >
              <Icon size={22} weight={on ? "fill" : "regular"} aria-hidden />
              {label}
              {on ? <Check size={18} aria-hidden /> : null}
            </button>
          );
        })}
      </div>

      <div role="group" aria-label="Overall rating, 1 to 5" className="flex gap-2">
        {[1, 2, 3, 4, 5].map((value) => {
          const on = lot.rating !== undefined && value <= lot.rating;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={lot.rating === value}
              aria-label={`${value} of 5`}
              onClick={() => void setRating(value)}
              className={`${BIG} ${on ? "border-action bg-action/15" : "border-edge bg-panel hover:bg-raised"}`}
            >
              <Star size={24} weight={on ? "fill" : "regular"} aria-hidden />
              <span className="gf-numeric">{value}</span>
            </button>
          );
        })}
      </div>

      <details className="border border-edge bg-panel px-density py-2">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-ink">
          Rating by pass
        </summary>
        <div className="grid grid-cols-3 gap-density pb-2">
          {(
            [
              ["ratingCatalog", "Catalog"],
              ["ratingPens", "Pens"],
              ["ratingRing", "Ring"],
            ] as const
          ).map(([key, label]) => (
            <Select
              key={key}
              label={label}
              value={lot[key] === undefined ? "" : String(lot[key])}
              onChange={(event) => void setPass(key, event.target.value)}
              options={[
                { value: "", label: "—" },
                ...[1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) })),
              ]}
            />
          ))}
        </div>
      </details>

      <TextArea
        label="Your notes"
        rows={4}
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
        onBlur={() =>
          notes !== (lot.notes ?? "") &&
          void save({ notes: notes.trim() === "" ? undefined : notes })
        }
      />

      <div className="grid grid-cols-2 gap-density">
        <TextInput
          label="Most you will pay ($)"
          type="number"
          inputMode="decimal"
          value={bid}
          onChange={(event) => setBid(event.target.value)}
          onBlur={() => void save({ maxBid: bid.trim() === "" ? undefined : fromDollars(bid) })}
        />
        <TextInput
          label="Sold for ($)"
          hint={
            lot.result === "no_sale"
              ? "No sale"
              : lot.result === "private"
                ? "Private sale"
                : undefined
          }
          type="number"
          inputMode="decimal"
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button
          variant="primary"
          className="flex-1"
          disabled={priceCents === undefined}
          why="Type the price first"
          onClick={() =>
            void save({
              result: lot.result === "private" ? "private" : "sold",
              soldPrice: priceCents,
            })
          }
        >
          Sold{" "}
          {priceCents === undefined
            ? ""
            : `$${Math.round(priceCents.cents / 100).toLocaleString("en-US")}`}
        </Button>
        <Button
          className="flex-1"
          onClick={() => {
            setPrice("");
            void save({ result: "no_sale", soldPrice: undefined, bought: false });
          }}
        >
          No sale
        </Button>
      </div>
      <label className="flex min-h-12 items-center gap-3 font-semibold text-ink">
        <input
          type="checkbox"
          className="size-6"
          checked={lot.bought}
          disabled={lot.result !== "sold" && lot.result !== "private"}
          onChange={(event) => void save({ bought: event.target.checked })}
        />
        I bought her
        {lot.result === "sold" || lot.result === "private" ? null : (
          <span className="text-sm font-normal text-muted">(enter the price first)</span>
        )}
      </label>
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <DetailList
        columns={2}
        items={[
          { label: "Breed", value: breedLine(lot) },
          { label: "Sex", value: lot.sex },
          { label: "Color", value: lot.color ?? "—" },
          {
            label: "Born",
            value:
              lot.birthDate?.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              }) ?? "—",
          },
          { label: "Registration", value: lot.registration ?? "—" },
          { label: "Tag", value: lot.tattoo ?? "—" },
          { label: "Sire", value: lot.sire ?? "—" },
          { label: "Dam", value: lot.dam ?? "—" },
          {
            label: "Bred",
            value:
              [
                lot.bredStatus,
                lot.bredTo,
                lot.monthsAlong === undefined ? undefined : `${lot.monthsAlong} mo`,
              ]
                .filter(Boolean)
                .join(" · ") || "—",
          },
          { label: "Section", value: lot.section ?? "—" },
        ]}
      />

      <LotMedia lot={lot} />

      {lot.description === undefined ? null : (
        <p className="max-w-[65ch] whitespace-pre-line text-sm text-ink">{lot.description}</p>
      )}
      {lot.catalogNotes === undefined ? null : (
        <p className="text-sm text-muted">{lot.catalogNotes}</p>
      )}

      <section aria-label="Videos and links" className="flex flex-col gap-2">
        <h3 className="font-semibold text-ink">Videos and links</h3>
        {lot.links.length === 0 ? <p className="text-sm text-muted">None yet.</p> : null}
        <ul className="flex flex-col divide-y divide-edge border border-edge bg-panel">
          {lot.links.map((entry) => (
            <li key={entry.url} className="flex min-h-12 items-center gap-2 px-density">
              <a
                href={entry.url}
                target="_blank"
                rel="noopener noreferrer"
                className="min-w-0 flex-1 truncate font-semibold text-action underline-offset-2 hover:underline"
              >
                {entry.label ??
                  `${entry.kind === "video" ? "Video" : entry.kind === "photo" ? "Picture" : "Page"}: ${hostOf(entry.url)}`}
              </a>
              <span className="text-xs text-muted">
                {entry.savedKey === undefined ? "link only" : "saved"}
              </span>
              <Button
                variant="ghost"
                aria-label={`Remove ${entry.url}`}
                onClick={() =>
                  void save({ links: lot.links.filter((other) => other.url !== entry.url) })
                }
              >
                <X size={18} aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex items-end gap-2">
          <TextInput
            className="flex-1"
            label="Add a link"
            type="url"
            inputMode="url"
            placeholder="https://"
            value={link}
            onChange={(event) => setLink(event.target.value)}
          />
          <Button
            disabled={linksFromText(link).length === 0}
            why="Paste a link first"
            onClick={() => {
              void save({ links: mergeLinks(lot.links, linksFromText(link)) });
              setLink("");
            }}
          >
            Add
          </Button>
        </div>
      </section>

      {lot.pedigree.length === 0 ? null : (
        <section aria-label="Pedigree" className="flex flex-col gap-1">
          <h3 className="font-semibold text-ink">Pedigree</h3>
          <ul className="grid grid-cols-1 gap-x-density gap-y-0.5 text-sm sm:grid-cols-2">
            {lot.pedigree.map((entry) => (
              <li key={`${entry.relation}-${entry.ancestor}`} className="flex gap-2">
                <span className="w-24 shrink-0 text-muted">
                  {entry.relation.replace(/_/g, " ")}
                </span>
                <span className="min-w-0 text-ink">{entry.ancestor}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <PhotoPanel
        propertyId={propertyId}
        actorId={actorId}
        ownerEntity="SaleLot"
        ownerId={lot.id}
        recordName={`Lot ${lot.lotNumber}`}
        title="Photos you took"
      />
    </div>
  );
}

function breedLine(lot: SaleLot): string {
  if (lot.breed === undefined) return "—";
  return lot.breedShare === undefined || lot.breedShare === 1
    ? lot.breed
    : `${Math.round(lot.breedShare * 100)}% ${lot.breed}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
