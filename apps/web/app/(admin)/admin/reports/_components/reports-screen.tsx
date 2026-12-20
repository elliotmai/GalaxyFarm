"use client";

import Link from "next/link";

import { useEffect, useState } from "react";

import {
  Button,
  DataTable,
  EmptyState,
  PageBody,
  PageHeader,
  Pill,
  Section,
  StatRow,
  Tabs,
  TextInput,
  Tile,
  useToast,
  type Column,
  useHashTab,
  useHashValue,
  buttonClass,
} from "@galaxy-farm/ui";
import {
  formatMoney,
  type Animal,
  type FeedingPlan,
  type PastureCareLog,
  type PurchaseCandidate,
  type RoadmapItem,
  type Ulid,
  type ZoneAssignment,
} from "@galaxy-farm/core";
import type {
  AcquisitionRecord,
  HealthRecord,
  ProcessingRecord,
  SaleRecord,
} from "@galaxy-farm/module-cattle";
import type { FeedPurchase, FeedType } from "@galaxy-farm/module-feed";

import { csvFilename, downloadCsv, toCsv, type CsvColumn } from "@/lib/csv";
import {
  REPORTS_AWAITING_MODULES,
  capitalPlan,
  daysBetween,
  feedSpend,
  herdGrowth,
  herdProfitAndLoss,
  operatingCost,
  processingYields,
  type CapitalRow,
  type FeedSpendRow,
  type GrowthRow,
  type OperatingLine,
  type PnlRow,
  type ReportRange,
  type YieldRow,
} from "@/lib/reports";
import { useRecords } from "@/lib/local/use-records";
import { toDateInput } from "@/lib/date-input";
import { RecordsWait } from "@/app/_components/records-wait";

/**
 * The reports suite (spec §6, §7).
 *
 * Five reports that the modules built so far can actually answer, one tab
 * each, every one of them exportable to CSV. The four that need a module which
 * does not sync to devices yet are named at the bottom rather than left as a
 * gap somebody has to work out for themselves.
 *
 * The window is a row of chips rather than a select in the header: it is the
 * one control every visit touches, and the dates it resolves to are the
 * header's only line, so what the figures cover is never a click away.
 *
 * **Every report states its window and what it could not price.** A herd whose
 * feed has never been cataloged shows a flattering profit; a total that did
 * not say so would be arithmetically right and practically misleading, and
 * these are numbers somebody makes a decision on.
 */

const PERIODS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "365", label: "12 months" },
  { value: "custom", label: "Dates" },
] as const;

/**
 * A table's frame on a laptop only. On a phone `DataTable` draws its own
 * bordered list, and a card around that is a box in a box.
 */
const TABLE_FRAME = "sm:rounded-density sm:border sm:border-rule sm:bg-panel sm:px-density sm:py-2";

const dateInput = (value: Date): string => toDateInput(value);
const percent = (value: number | undefined): string =>
  value === undefined ? "—" : `${value.toFixed(1)}%`;
const formatDate = (value: Date): string =>
  value.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });

/** The tabs inside the detail fold, which the hash can name. */
const DETAIL_TABS: readonly string[] = ["pnl", "feed", "yields", "roadmap", "operating"];

export function ReportsScreen({ propertyId }: { readonly propertyId: Ulid }) {
  const query = { propertyId };
  const { records: animals, loading } = useRecords<Animal>("animals", query);
  const { records: acquisitions } = useRecords<AcquisitionRecord>("acquisitionRecords", query);
  const { records: sales } = useRecords<SaleRecord>("saleRecords", query);
  const { records: health } = useRecords<HealthRecord>("healthRecords", query);
  const { records: processing } = useRecords<ProcessingRecord>("processingRecords", query);
  const { records: plans } = useRecords<FeedingPlan>("feedingPlans", query);
  const { records: purchases } = useRecords<FeedPurchase>("feedPurchases", query);
  const { records: feeds } = useRecords<FeedType>("feedTypes", query);
  const { records: assignments } = useRecords<ZoneAssignment>("zoneAssignments", query);
  const { records: roadmap } = useRecords<RoadmapItem>("roadmapItems", query);
  const { records: candidates } = useRecords<PurchaseCandidate>("purchaseCandidates", query);
  const { records: pastureCare } = useRecords<PastureCareLog>("pastureCareLogs", query);

  const { show } = useToast();
  const now = new Date();

  const [period, setPeriod] = useHashTab<string>(
    "period",
    PERIODS.map((entry) => entry.value),
    "365",
  );
  const [from, setFrom] = useState(() => dateInput(new Date(now.getTime() - 365 * 86_400_000)));
  const [to, setTo] = useState(() => dateInput(now));
  // The detail tables mount with the fold, so a closed fold has nothing to click.
  // A link or a refresh on one of its tabs (`#feed`) opens the fold.
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailView = useHashValue(undefined);
  useEffect(() => {
    if (detailView !== undefined && DETAIL_TABS.includes(detailView)) setDetailsOpen(true);
  }, [detailView]);

  /**
   * The window every figure on this page is computed over.
   *
   * A named period wins over the two boxes so that switching back to "Last 90
   * days" is not silently ignored because somebody typed dates earlier.
   */
  const range: ReportRange =
    period === "custom"
      ? { from: new Date(`${from}T00:00:00`), to: new Date(`${to}T23:59:59`) }
      : { from: new Date(now.getTime() - Number(period) * 86_400_000), to: now };

  const pnl = herdProfitAndLoss(
    { animals, acquisitions, sales, health, processing, plans, purchases, assignments },
    range,
  );
  const feedRows = feedSpend(purchases, feeds, range);
  const yields = processingYields(processing, animals, range);
  const growth = herdGrowth(animals, roadmap, now);
  const capital = capitalPlan(roadmap, candidates);
  const operating = operatingCost(
    { purchases, health, acquisitions, processing, pastureCare },
    range,
  );
  const spent = operating.reduce((total, line) => total + line.spend.cents, 0);
  const unpriced = operating.reduce((total, line) => total + line.unpriced, 0);

  function exportCsv<T>(report: string, columns: readonly CsvColumn<T>[], rows: readonly T[]) {
    if (rows.length === 0) {
      show({ message: "Nothing to export in this window", tone: "warning" });
      return;
    }

    downloadCsv(csvFilename(report, now), toCsv(columns, rows));
    show({ message: `${report} exported`, tone: "success" });
  }

  const pnlColumns: readonly Column<PnlRow>[] = [
    { key: "name", header: "Animal", render: (row) => row.name },
    { key: "status", header: "Status", render: (row) => row.status },
    { key: "cost", header: "Cost", render: (row) => formatMoney(row.totalCost) },
    { key: "feed", header: "of which feed", render: (row) => formatMoney(row.feedCost) },
    { key: "revenue", header: "Revenue", render: (row) => formatMoney(row.totalRevenue) },
    {
      key: "net",
      header: "Net",
      render: (row) => (
        <span className={row.net.cents < 0 ? "text-danger" : "text-calm"}>
          {formatMoney(row.net)}
        </span>
      ),
    },
    {
      key: "complete",
      header: "",
      render: (row) => (row.complete ? null : <Pill tone="action">partial</Pill>),
    },
  ];

  const feedColumns: readonly Column<FeedSpendRow>[] = [
    { key: "name", header: "Feed", render: (row) => row.name },
    { key: "category", header: "Category", render: (row) => row.category },
    {
      key: "quantity",
      header: "Bought",
      render: (row) => `${row.quantity} ${row.unit.replace(/_/g, " ")}`,
    },
    { key: "pounds", header: "Pounds", render: (row) => row.pounds?.toLocaleString() ?? "—" },
    {
      key: "average",
      header: "Average unit",
      render: (row) => (row.averageUnitCost === undefined ? "—" : formatMoney(row.averageUnitCost)),
    },
    {
      key: "spend",
      header: "Spend",
      // Short by the loads bought without a price, and it says so.
      render: (row) =>
        row.unpriced === 0
          ? formatMoney(row.spend)
          : `${formatMoney(row.spend)} + ${row.unpriced} unpriced`,
    },
  ];

  const yieldColumns: readonly Column<YieldRow>[] = [
    { key: "name", header: "Animal", render: (row) => row.name },
    { key: "date", header: "Delivered", render: (row) => formatDate(row.deliveredOn) },
    { key: "live", header: "Live lb", render: (row) => row.liveWeightLb ?? "—" },
    { key: "hanging", header: "Hanging lb", render: (row) => row.hangingWeightLb ?? "—" },
    { key: "dressing", header: "Dressing", render: (row) => percent(row.dressingPercent) },
    { key: "cutting", header: "Cutting yield", render: (row) => percent(row.cuttingYieldPercent) },
    { key: "kept", header: "Kept lb", render: (row) => row.poundsKept },
    { key: "sold", header: "Sold lb", render: (row) => row.poundsSold },
    {
      key: "perlb",
      header: "$/lb realized",
      render: (row) => (row.pricePerLbSold === undefined ? "—" : formatMoney(row.pricePerLbSold)),
    },
    { key: "revenue", header: "Revenue", render: (row) => formatMoney(row.revenue) },
  ];

  const capitalColumns: readonly Column<CapitalRow>[] = [
    { key: "title", header: "Want", render: (row) => row.title },
    { key: "domain", header: "For", render: (row) => row.domain },
    { key: "priority", header: "Priority", render: (row) => <Pill>{row.priority}</Pill> },
    {
      key: "budget",
      header: "Budget",
      render: (row) => (row.budget === undefined ? "—" : formatMoney(row.budget)),
    },
    { key: "candidates", header: "Looking at", render: (row) => row.candidates },
    {
      key: "best",
      header: "Cheapest true cost",
      render: (row) =>
        row.best === undefined ? (
          "—"
        ) : (
          <span className={row.overBudget ? "text-danger" : undefined}>
            {formatMoney(row.best)}
          </span>
        ),
    },
  ];

  const growthColumns: readonly Column<GrowthRow>[] = [
    { key: "year", header: "By", render: (row) => row.year },
    { key: "title", header: "Milestone", render: (row) => row.title ?? "—" },
    { key: "target", header: "Target", render: (row) => row.target ?? "—" },
    { key: "actual", header: "Head", render: (row) => row.actual },
    {
      key: "track",
      header: "",
      render: (row) =>
        row.onTrack === undefined ? null : (
          <Pill tone={row.onTrack ? "calm" : "action"}>{row.onTrack ? "met" : "short"}</Pill>
        ),
    },
  ];

  const operatingColumns: readonly Column<OperatingLine>[] = [
    { key: "category", header: "Category", render: (row) => row.category },
    { key: "records", header: "Records", render: (row) => row.records },
    { key: "spend", header: "Spend", render: (row) => formatMoney(row.spend) },
    {
      key: "unpriced",
      header: "",
      render: (row) =>
        row.unpriced === 0 ? null : <Pill tone="action">{row.unpriced} unpriced</Pill>,
    },
  ];

  if (loading) return <RecordsWait label="Loading records…" />;

  return (
    <PageBody>
      <PageHeader
        title="Money"
        subtitle={`${formatDate(range.from)} – ${formatDate(range.to)} · ${daysBetween(range)} days`}
      />

      <div className="flex flex-wrap items-end gap-2">
        <div role="group" aria-label="Period" className="flex flex-wrap items-center gap-1">
          {PERIODS.map((entry) => {
            const on = period === entry.value;
            return (
              <button
                key={entry.value}
                type="button"
                aria-pressed={on}
                onClick={() => setPeriod(entry.value)}
                className={[
                  "inline-flex min-h-target shrink-0 items-center whitespace-nowrap rounded-full px-3.5 text-sm",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action",
                  on
                    ? "bg-action/15 font-semibold text-action"
                    : "font-medium text-muted hover:bg-raised hover:text-ink",
                ].join(" ")}
              >
                {entry.label}
              </button>
            );
          })}
        </div>
        {period !== "custom" ? null : (
          <div className="flex flex-wrap items-end gap-2">
            <TextInput
              label="From"
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
            <TextInput
              label="Until"
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        )}
      </div>

      <StatRow>
        <Tile
          label="Spent"
          value={formatMoney({ cents: spent })}
          tone="action"
          hint={unpriced === 0 ? undefined : `${unpriced} with no figure`}
        />
        <Tile
          label="Herd net"
          value={formatMoney(pnl.rollup.net)}
          tone={pnl.rollup.net.cents < 0 ? "danger" : "calm"}
          hint="Our herd only: sales minus costs, cattle bought included"
          emphasis
        />
        <Tile
          label="Cost per head"
          value={formatMoney(pnl.rollup.costPerHead)}
          hint={`All costs ÷ ${pnl.rollup.animals} of our head`}
        />
        <Tile
          label="Fully costed"
          value={`${pnl.rollup.completeAnimals}/${pnl.rollup.animals}`}
          tone={pnl.rollup.completeAnimals === pnl.rollup.animals ? "neutral" : "action"}
        />
      </StatRow>

      {/* The one caveat that changes how every figure below reads, as one
          line rather than a box: feed nobody bought is valued at nothing. */}
      {pnl.feedIncomplete === 0 ? null : (
        <p className="text-sm text-action">
          {pnl.feedIncomplete} {pnl.feedIncomplete === 1 ? "animal eats" : "animals eat"} a feed
          with no purchase recorded — feed figures are a floor.
        </p>
      )}

      {/* The summary first: where the money went, one accent, each bar
          labelled with its figure, no grid and no decoration. The detail
          tables sit behind one fold, so the page is short. */}
      <SpendBars lines={operating} />

      {/* The strip is mounted only while the details is open. A closed <details>
          keeps its content laid out outside its box (Chrome skips it for paint
          and hit-testing), so the tabs looked present but could not be hit:
          a click on one landed on <main>. */}
      <details
        className="group flex flex-col gap-density"
        open={detailsOpen}
        onToggle={(event) => setDetailsOpen(event.currentTarget.open)}
      >
        <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold text-action underline-offset-4 hover:underline">
          Details: profit and loss, feed, processing, growth, operating cost
        </summary>
        {detailsOpen ? (
          <Tabs
            label="Reports"
            tabs={[
              { id: "pnl", label: "Profit and loss" },
              { id: "feed", label: "Feed" },
              { id: "yields", label: "Processing" },
              { id: "roadmap", label: "Growth and capital" },
              { id: "operating", label: "Operating cost" },
            ]}
          >
            {(active) =>
              active === "pnl" ? (
                <Section
                  title="Per animal, worst first"
                  description="Acquisition, feed, health and processing against sale, cut and packer revenue. Feed is allocated over this window from the plans in force."
                  actions={
                    <Button
                      onClick={() =>
                        exportCsv<PnlRow>(
                          "Herd P&L",
                          [
                            { header: "Animal", value: (row) => row.name },
                            { header: "Status", value: (row) => row.status },
                            { header: "Acquisition", value: (row) => row.acquisitionCost },
                            { header: "Feed", value: (row) => row.feedCost },
                            { header: "Health", value: (row) => row.healthCost },
                            { header: "Breeding", value: (row) => row.breedingCost },
                            { header: "Processing", value: (row) => row.processingCost },
                            { header: "Total cost", value: (row) => row.totalCost },
                            { header: "Sale revenue", value: (row) => row.saleRevenue },
                            { header: "Cut revenue", value: (row) => row.cutRevenue },
                            { header: "Packer revenue", value: (row) => row.packerRevenue },
                            { header: "Total revenue", value: (row) => row.totalRevenue },
                            { header: "Net", value: (row) => row.net },
                            {
                              header: "Fully costed",
                              value: (row) => (row.complete ? "yes" : "no"),
                            },
                          ],
                          pnl.rows,
                        )
                      }
                    >
                      Export CSV
                    </Button>
                  }
                >
                  <div className={TABLE_FRAME}>
                    <DataTable
                      caption="Per-animal profit and loss"
                      columns={pnlColumns}
                      rows={pnl.rows}
                      rowKey={(row) => row.animalId}
                      empty={<EmptyState title="No cattle in this window" />}
                    />
                  </div>
                </Section>
              ) : active === "feed" ? (
                <Section
                  title="Feed spend"
                  description="Bought, average unit cost, and pounds where known."
                  actions={
                    <Button
                      onClick={() =>
                        exportCsv<FeedSpendRow>(
                          "Feed spend",
                          [
                            { header: "Feed", value: (row) => row.name },
                            { header: "Category", value: (row) => row.category },
                            { header: "Unit", value: (row) => row.unit },
                            { header: "Purchases", value: (row) => row.purchases },
                            { header: "Quantity", value: (row) => row.quantity },
                            { header: "Pounds", value: (row) => row.pounds },
                            { header: "Average unit cost", value: (row) => row.averageUnitCost },
                            { header: "Spend", value: (row) => row.spend },
                          ],
                          feedRows,
                        )
                      }
                    >
                      Export CSV
                    </Button>
                  }
                >
                  <div className={TABLE_FRAME}>
                    <DataTable
                      caption="Feed spend by feed"
                      columns={feedColumns}
                      rows={feedRows}
                      rowKey={(row) => row.feedTypeId}
                      empty={
                        <EmptyState
                          title="No feed bought in this window"
                          detail="Purchases are recorded on the Feed inventory screen."
                        />
                      }
                    />
                  </div>
                </Section>
              ) : active === "yields" ? (
                <Section
                  title="Processing yields"
                  description="Dressing against the rail, cutting yield against the box, and what a pound realized. 60–64% is an ordinary dressing range for finished beef."
                  actions={
                    <Button
                      onClick={() =>
                        exportCsv<YieldRow>(
                          "Processing yields",
                          [
                            { header: "Animal", value: (row) => row.name },
                            { header: "Delivered", value: (row) => row.deliveredOn },
                            { header: "Live lb", value: (row) => row.liveWeightLb },
                            { header: "Hanging lb", value: (row) => row.hangingWeightLb },
                            {
                              header: "Dressing %",
                              value: (row) => row.dressingPercent?.toFixed(1),
                            },
                            {
                              header: "Cutting yield %",
                              value: (row) => row.cuttingYieldPercent?.toFixed(1),
                            },
                            { header: "Kept lb", value: (row) => row.poundsKept },
                            { header: "Sold lb", value: (row) => row.poundsSold },
                            { header: "$/lb realized", value: (row) => row.pricePerLbSold },
                            { header: "Revenue", value: (row) => row.revenue },
                          ],
                          yields,
                        )
                      }
                    >
                      Export CSV
                    </Button>
                  }
                >
                  <div className={TABLE_FRAME}>
                    <DataTable
                      caption="Processing yields"
                      columns={yieldColumns}
                      rows={yields}
                      rowKey={(row) => row.recordId}
                      empty={
                        <EmptyState
                          title="Nothing processed in this window"
                          detail="Processing records are entered on the Sales screen."
                        />
                      }
                    />
                  </div>
                </Section>
              ) : active === "roadmap" ? (
                <div className="flex flex-col gap-density">
                  <Section
                    title="Herd growth against the roadmap"
                    description="Head at each milestone's year, against its target."
                    actions={
                      <Button
                        onClick={() =>
                          exportCsv<GrowthRow>(
                            "Herd growth",
                            [
                              { header: "Year", value: (row) => row.year },
                              { header: "Milestone", value: (row) => row.title },
                              { header: "Target", value: (row) => row.target },
                              { header: "Head", value: (row) => row.actual },
                            ],
                            growth,
                          )
                        }
                      >
                        Export CSV
                      </Button>
                    }
                  >
                    <div className={TABLE_FRAME}>
                      <DataTable
                        caption="Herd growth against target"
                        columns={growthColumns}
                        rows={growth}
                        rowKey={(row) => `${row.year}-${row.title ?? ""}`}
                        empty={
                          <EmptyState
                            title="No milestones set"
                            detail="Add a herd-size milestone with a year and a head count on the cattle roadmap."
                            action={
                              <Link
                                href="/admin/cattle/roadmap"
                                className={buttonClass("secondary")}
                              >
                                Open the cattle roadmap
                              </Link>
                            }
                          />
                        }
                      />
                    </div>
                  </Section>

                  <Section
                    title="Capital planning"
                    description="Open wants against budget, and the cheapest true cost still in the running — hauling, inspection and repairs included."
                    actions={
                      <Button
                        onClick={() =>
                          exportCsv<CapitalRow>(
                            "Capital planning",
                            [
                              { header: "Want", value: (row) => row.title },
                              { header: "For", value: (row) => row.domain },
                              { header: "Priority", value: (row) => row.priority },
                              { header: "Budget", value: (row) => row.budget },
                              { header: "Candidates", value: (row) => row.candidates },
                              { header: "Cheapest true cost", value: (row) => row.best },
                              {
                                header: "Over budget",
                                value: (row) => (row.overBudget ? "yes" : "no"),
                              },
                            ],
                            capital,
                          )
                        }
                      >
                        Export CSV
                      </Button>
                    }
                  >
                    <div className={TABLE_FRAME}>
                      <DataTable
                        caption="Open wants and what is being looked at"
                        columns={capitalColumns}
                        rows={capital}
                        rowKey={(row) => row.itemId}
                        empty={
                          <EmptyState
                            title="Nothing on the wishlist"
                            detail="Wants live on the cattle, horse and equipment roadmaps."
                          />
                        }
                      />
                    </div>
                  </Section>
                </div>
              ) : (
                <Section
                  title="What the place cost to run"
                  description="Every category with a record in this window. Records with no figure are counted, not treated as free, so a total beside an unpriced count is a floor."
                  actions={
                    <Button
                      onClick={() =>
                        exportCsv<OperatingLine>(
                          "Operating cost",
                          [
                            { header: "Category", value: (row) => row.category },
                            { header: "Records", value: (row) => row.records },
                            { header: "Spend", value: (row) => row.spend },
                            { header: "Unpriced records", value: (row) => row.unpriced },
                          ],
                          operating,
                        )
                      }
                    >
                      Export CSV
                    </Button>
                  }
                >
                  <div className={TABLE_FRAME}>
                    <DataTable
                      caption="Operating cost by category"
                      columns={operatingColumns}
                      rows={operating}
                      rowKey={(row) => row.category}
                      empty={<EmptyState title="Nothing spent in this window" />}
                    />
                  </div>

                  {/* Named rather than left as a gap, but folded: it is read once. */}
                  <details className="mt-density text-sm text-muted">
                    <summary className="inline-flex min-h-target cursor-pointer items-center font-medium text-ink">
                      {REPORTS_AWAITING_MODULES.length} reports waiting on other modules
                    </summary>
                    <ul className="mt-1 flex flex-col gap-1">
                      {REPORTS_AWAITING_MODULES.map((entry) => (
                        <li key={entry.report}>
                          <span className="text-ink">{entry.report}</span> — {entry.waitingOn}
                        </li>
                      ))}
                    </ul>
                  </details>
                </Section>
              )
            }
          </Tabs>
        ) : null}
      </details>
    </PageBody>
  );
}

/**
 * Spend by category as horizontal bars: the largest first, the figure written
 * beside each bar, a single accent. Lengths are relative to the largest
 * category, so the chart reads in the same proportions as the table below it.
 */
function SpendBars({ lines }: { readonly lines: readonly OperatingLine[] }) {
  const rows = [...lines]
    .filter((line) => line.spend.cents > 0)
    .sort((a, b) => b.spend.cents - a.spend.cents)
    .slice(0, 8);
  if (rows.length === 0) return null;
  const largest = rows[0]?.spend.cents ?? 1;
  return (
    <section aria-labelledby="spend-bars" className="flex flex-col gap-3">
      <h2 id="spend-bars" className="text-ink">
        Where the money went
      </h2>
      <ol className="flex flex-col gap-2">
        {rows.map((line) => (
          <li
            key={line.category}
            className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 text-sm"
          >
            <span className="truncate text-ink">{line.category}</span>
            <span className="h-3 overflow-hidden rounded-full bg-raised" aria-hidden>
              <span
                className="block h-full rounded-full bg-action"
                style={{ width: `${Math.max(2, (line.spend.cents / largest) * 100)}%` }}
              />
            </span>
            <span className="tabular-nums text-ink">{formatMoney(line.spend)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
