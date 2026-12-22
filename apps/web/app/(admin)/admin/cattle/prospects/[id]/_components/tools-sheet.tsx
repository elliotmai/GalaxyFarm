"use client";

import { useState } from "react";

import {
  Button,
  Modal,
  Select,
  TextArea,
  TextInput,
  useConfirmDelete,
  useToast,
} from "@galaxy-farm/ui";
import {
  SALE_STATUSES,
  type CattleSale,
  type SaleLot,
  type SaleStatus,
} from "@galaxy-farm/module-cattle";

import { fromDollars } from "@galaxy-farm/core";
import type { Mutations } from "@/lib/local/mutations";
import { csvFilename, downloadCsv } from "@/lib/csv";
import {
  assignLinks,
  lotsToCsv,
  mergeLinks,
  parseResultLines,
  parseSaleFiles,
  type LotInput,
} from "@/lib/sale-import";
import { planPageLots, readSalePage, type PagePlan } from "@/lib/sale-page-client";

const STATUS_LABEL: Readonly<Record<SaleStatus, string>> = {
  planning: "Planning",
  sale_day: "Sale day",
  done: "Done",
};

const readText = (file: File | undefined) =>
  file === undefined ? Promise.resolve(undefined) : file.text();

/**
 * Everything that is not rating a lot: load the catalog, paste video links,
 * add a lot by hand, download the sale as a spreadsheet, delete the sale.
 */
export function ToolsSheet({
  sale,
  lots,
  saleApi,
  lotApi,
  onClose,
  onDeleted,
  onRegistrations,
}: {
  readonly sale: CattleSale;
  readonly lots: readonly SaleLot[];
  readonly saleApi: Mutations<CattleSale>;
  readonly lotApi: Mutations<SaleLot>;
  readonly onClose: () => void;
  readonly onDeleted: () => void;
  readonly onRegistrations: () => void;
}) {
  const { show } = useToast();
  const confirmDelete = useConfirmDelete();
  const [files, setFiles] = useState<{ lots?: File; pedigree?: File; notes?: File }>({});
  const [parsed, setParsed] = useState<
    | {
        fresh: LotInput[];
        fill: { lot: SaleLot; patch: { -readonly [K in keyof LotInput]?: LotInput[K] } }[];
        existing: number;
        skipped: string[];
      }
    | undefined
  >();
  const [progress, setProgress] = useState<string | undefined>();
  const [pasted, setPasted] = useState("");
  const [resultsText, setResultsText] = useState("");
  const [link, setLink] = useState(sale.sourceUrl ?? "");
  const [reading, setReading] = useState(false);
  const [plan, setPlan] = useState<PagePlan | undefined>();
  const [linkError, setLinkError] = useState<string | undefined>();
  const [newNumber, setNewNumber] = useState("");
  const [newName, setNewName] = useState("");

  const have = new Map(lots.map((lot) => [lot.lotNumber.toLowerCase(), lot]));

  async function readCatalog(next: typeof files) {
    setFiles(next);
    setParsed(undefined);
    if (next.lots === undefined) return;
    const [lotsText, pedigree, notes] = await Promise.all([
      readText(next.lots),
      readText(next.pedigree),
      readText(next.notes),
    ]);
    const result = parseSaleFiles(sale.id, {
      lots: lotsText as string,
      ...(pedigree === undefined ? {} : { pedigree }),
      ...(notes === undefined ? {} : { notes }),
    });
    const fresh = result.lots.filter((lot) => !have.has(lot.lotNumber.toLowerCase()));
    // Lots already here keep what Eli typed; only their blanks are filled in
    // (prices, notes, ratings), so a catalog file can be loaded again later.
    const fill: { lot: SaleLot; patch: { -readonly [K in keyof LotInput]?: LotInput[K] } }[] = [];
    for (const incoming of result.lots) {
      const lot = have.get(incoming.lotNumber.toLowerCase());
      if (lot === undefined) continue;
      const patch: { -readonly [K in keyof LotInput]?: LotInput[K] } = {};
      if (lot.soldPrice === undefined && incoming.soldPrice !== undefined) {
        patch.soldPrice = incoming.soldPrice;
        if (incoming.result !== undefined) patch.result = incoming.result;
      }
      if ((lot.notes ?? "") === "" && incoming.notes !== undefined) patch.notes = incoming.notes;
      if (lot.rating === undefined && incoming.rating !== undefined) {
        patch.rating = incoming.rating;
        if (lot.verdict === "unseen") patch.verdict = incoming.verdict;
      }
      if (Object.keys(patch).length > 0) fill.push({ lot, patch });
    }
    setParsed({
      fresh,
      fill,
      existing: result.lots.length - fresh.length,
      skipped: result.skipped,
    });
  }

  async function load() {
    if (parsed === undefined) return;
    let done = 0;
    let failed = 0;
    for (const lot of parsed.fresh) {
      setProgress(`Loading ${done + failed + 1} of ${parsed.fresh.length}`);
      const result = await lotApi.create(lot);
      if (result.ok) done += 1;
      else failed += 1;
    }
    let filled = 0;
    for (const entry of parsed.fill) {
      setProgress(`Filling in ${filled + failed + 1} of ${parsed.fill.length}`);
      const result = await lotApi.update(entry.lot.id, entry.patch);
      if (result.ok) filled += 1;
      else failed += 1;
    }
    setProgress(undefined);
    setParsed(undefined);
    setFiles({});
    show({
      message:
        (failed === 0 ? `Loaded ${done} lots` : `Loaded ${done} lots; ${failed} were refused`) +
        (filled === 0 ? "" : `, filled in ${filled}`),
      tone: failed === 0 ? "success" : "danger",
    });
  }

  async function readLink() {
    setReading(true);
    setLinkError(undefined);
    setPlan(undefined);
    const result = await readSalePage(link);
    setReading(false);
    if (!result.ok) {
      setLinkError(result.error);
      return;
    }
    setPlan(planPageLots(lots, result.sale.lots));
    if (sale.sourceUrl !== result.sale.sourceUrl) {
      await saleApi.update(sale.id, { sourceUrl: result.sale.sourceUrl });
    }
  }

  async function applyPage() {
    if (plan === undefined) return;
    let done = 0;
    let failed = 0;
    for (const lot of plan.fresh) {
      setProgress(`Adding ${done + failed + 1} of ${plan.fresh.length + plan.updates.length}`);
      const result = await lotApi.create({ saleId: sale.id, ...lot });
      if (result.ok) done += 1;
      else failed += 1;
    }
    for (const update of plan.updates) {
      setProgress(`Updating ${done + failed + 1} of ${plan.fresh.length + plan.updates.length}`);
      const result = await lotApi.update(update.lot.id, update.patch);
      if (result.ok) done += 1;
      else failed += 1;
    }
    setProgress(undefined);
    setPlan(undefined);
    show({
      message:
        failed === 0
          ? `Brought in ${done} lots from the sale page`
          : `Brought in ${done} lots; ${failed} could not be saved`,
      tone: failed === 0 ? "success" : "danger",
    });
  }

  async function applyResults() {
    const lines = parseResultLines(resultsText);
    let matched = 0;
    const missing: string[] = [];
    for (const line of lines) {
      const lot = have.get(line.lotNumber.toLowerCase());
      if (lot === undefined) {
        missing.push(line.lotNumber);
        continue;
      }
      const result = await lotApi.update(lot.id, {
        result: line.result,
        soldPrice: line.price === undefined ? undefined : fromDollars(line.price),
      });
      if (result.ok) matched += 1;
    }
    setResultsText("");
    show({
      message:
        lines.length === 0
          ? "No results found. Put a lot number and a price on each line."
          : `Saved ${matched} results${missing.length === 0 ? "" : `. No lot ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}`}`,
      tone: matched > 0 ? "success" : "danger",
    });
  }

  async function applyLinks() {
    const groups = assignLinks(pasted);
    let matched = 0;
    const missing: string[] = [];
    for (const group of groups) {
      const lot = have.get(group.lotNumber.toLowerCase());
      if (lot === undefined) {
        missing.push(group.lotNumber);
        continue;
      }
      const result = await lotApi.update(lot.id, { links: mergeLinks(lot.links, group.links) });
      if (result.ok) matched += 1;
    }
    setPasted("");
    show({
      message:
        groups.length === 0
          ? "No links found. Put a lot number and a link on each line."
          : `Added links to ${matched} lots${missing.length === 0 ? "" : `. No lot ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? "…" : ""}`}`,
      tone: matched > 0 ? "success" : "danger",
    });
  }

  async function addLot() {
    const result = await lotApi.create({
      saleId: sale.id,
      lotNumber: newNumber.trim(),
      name: newName.trim(),
      sex: "other",
      pedigree: [],
      links: [],
      verdict: "unseen",
      bought: false,
    });
    if (!result.ok) {
      show({ message: "That lot needs a number and a name", tone: "danger" });
      return;
    }
    setNewNumber("");
    setNewName("");
    show({ message: `Lot ${newNumber.trim()} added`, tone: "success" });
  }

  async function removeSale() {
    const confirmed = await confirmDelete({
      tier: "elevated",
      recordName: sale.name,
      entity: "sale",
      dependents: lots.slice(0, 5).map((lot) => ({
        entity: "Lot",
        label: `${lot.lotNumber} ${lot.name}`,
        effect: "deleted" as const,
      })),
      consequence: `All ${lots.length} lots go with it, with your ratings, notes and prices. They stay in Trash for 30 days.`,
      action: "Delete sale",
    });
    if (!confirmed) return;
    for (const lot of lots) await lotApi.remove(lot.id, "Sale deleted");
    await saleApi.remove(sale.id, "Sale deleted");
    show({ message: `${sale.name} deleted`, tone: "danger" });
    onDeleted();
  }

  return (
    <Modal
      title="Sale tools"
      description={sale.name}
      placement="side"
      onClose={onClose}
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <div className="flex flex-col gap-density">
        <Select
          label="Where it stands"
          value={sale.status}
          onChange={(event) =>
            void saleApi.update(sale.id, { status: event.target.value as SaleStatus })
          }
          options={SALE_STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))}
        />

        <section
          aria-label="Read the sale page"
          className="flex flex-col gap-2 border-t border-edge pt-density"
        >
          <h3 className="font-semibold text-ink">Read the sale page</h3>
          <p className="text-sm text-muted">
            Paste the lots link from cci.auction or sconlinesales.com. New lots come in with their
            registration numbers, pedigree, photos and videos; lots already here only gain what they
            lacked, and once the sale closes the final prices come in too. Your ratings and notes
            are never touched.
          </p>
          <TextInput
            label="Sale link"
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <Button
            busy={reading}
            disabled={link.trim() === ""}
            why="Paste the sale link first"
            onClick={() => void readLink()}
          >
            Read the page
          </Button>
          {linkError === undefined ? null : (
            <p role="alert" className="text-sm text-danger">
              {linkError}
            </p>
          )}
          {plan === undefined ? null : (
            <>
              <p aria-live="polite" className="text-sm text-ink">
                {plan.fresh.length} new lots, {plan.updates.length} to fill in.
              </p>
              <Button
                variant="primary"
                busy={progress !== undefined}
                disabled={plan.fresh.length + plan.updates.length === 0}
                why="Nothing new on the page"
                onClick={() => void applyPage()}
              >
                {progress ?? "Bring them in"}
              </Button>
            </>
          )}
        </section>

        <section
          aria-label="Load the catalog"
          className="flex flex-col gap-2 border-t border-edge pt-density"
        >
          <h3 className="font-semibold text-ink">Load the catalog</h3>
          <p className="text-sm text-muted">
            Choose the lots file. Pedigree and notes files are optional. Lots already here are left
            alone, so your ratings are safe.
          </p>
          <FileBox
            label="Lots (CSV)"
            onFile={(file) =>
              void readCatalog({ ...files, ...(file === undefined ? {} : { lots: file }) })
            }
          />
          <FileBox
            label="Pedigree (CSV)"
            onFile={(file) =>
              void readCatalog({ ...files, ...(file === undefined ? {} : { pedigree: file }) })
            }
          />
          <FileBox
            label="Notes (CSV)"
            onFile={(file) =>
              void readCatalog({ ...files, ...(file === undefined ? {} : { notes: file }) })
            }
          />
          {parsed === undefined ? null : (
            <p aria-live="polite" className="text-sm text-ink">
              {parsed.fresh.length} new lots
              {parsed.existing === 0 ? "" : `, ${parsed.existing} already here`}
              {parsed.fill.length === 0 ? "" : ` (${parsed.fill.length} to fill in)`}
              {parsed.skipped.length === 0
                ? ""
                : `, ${parsed.skipped.length} rows skipped (${parsed.skipped[0]})`}
              .
            </p>
          )}
          <Button
            variant="primary"
            busy={progress !== undefined}
            disabled={parsed === undefined || parsed.fresh.length + parsed.fill.length === 0}
            why={parsed === undefined ? "Choose the lots file first" : "Nothing new to load"}
            onClick={() => void load()}
          >
            {progress ??
              (parsed !== undefined && parsed.fresh.length === 0
                ? `Fill in ${parsed.fill.length} lots`
                : `Load ${parsed?.fresh.length ?? ""} lots`)}
          </Button>
        </section>

        <section className="flex flex-col gap-2 border-t border-edge pt-density">
          <TextArea
            label="Paste video links"
            hint="One per line, lot number first: “12 https://…”. A lot line followed by links works too."
            rows={5}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
          />
          <Button
            disabled={pasted.trim() === ""}
            why="Paste the links first"
            onClick={() => void applyLinks()}
          >
            Attach to lots
          </Button>
        </section>

        <section
          aria-label="Paste the results"
          className="flex flex-col gap-2 border-t border-edge pt-density"
        >
          <TextArea
            label="Paste what the lots made"
            hint="One per line: “212 8250”, “213 no sale”, “214 9500 private”. Copy straight from the sale barn's sheet. These prices join the price history."
            rows={5}
            value={resultsText}
            onChange={(event) => setResultsText(event.target.value)}
          />
          <Button
            disabled={resultsText.trim() === ""}
            why="Paste the results first"
            onClick={() => void applyResults()}
          >
            Save results
          </Button>
        </section>

        <section
          aria-label="Add a lot"
          className="flex flex-col gap-2 border-t border-edge pt-density"
        >
          <div className="grid grid-cols-[6rem_1fr] gap-density">
            <TextInput
              label="Lot"
              value={newNumber}
              onChange={(e) => setNewNumber(e.target.value)}
            />
            <TextInput label="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <Button
            disabled={newNumber.trim() === "" || newName.trim() === ""}
            why="Give it a lot number and a name"
            onClick={() => void addLot()}
          >
            Add lot
          </Button>
        </section>

        <section
          aria-label="Registrations"
          className="flex flex-col gap-2 border-t border-edge pt-density"
        >
          <p className="text-sm text-muted">
            Check each lot&rsquo;s registration number against the crawled catalog and our herd,
            fill in pedigrees, and send new animals to the crawlers.
          </p>
          <Button onClick={onRegistrations}>Check registrations</Button>
        </section>

        <section
          aria-label="Download"
          className="flex flex-col gap-2 border-t border-edge pt-density"
        >
          <p className="text-sm text-muted">
            One row per lot, plain numbers and ISO dates. Opens in Excel or Tableau as is.
          </p>
          <Button
            onClick={() =>
              downloadCsv(
                csvFilename(sale.name, new Date()),
                lotsToCsv(sale.name, sale.saleDate, lots),
              )
            }
          >
            Download spreadsheet (CSV)
          </Button>
        </section>

        <div className="border-t border-edge pt-density">
          <Button variant="danger" onClick={() => void removeSale()}>
            Delete this sale
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function FileBox({
  label,
  onFile,
}: {
  readonly label: string;
  readonly onFile: (file: File | undefined) => void;
}) {
  return (
    <label className="flex min-h-12 flex-col justify-center gap-1 text-sm font-semibold text-ink">
      {label}
      <input
        type="file"
        accept=".csv,text/csv"
        onChange={(event) => onFile(event.target.files?.[0])}
        className="font-normal"
      />
    </label>
  );
}
