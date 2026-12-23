"use client";

import Link from "next/link";
import { useId, useState } from "react";

import {
  Button,
  EmptyState,
  Modal,
  PageBody,
  PageHeader,
  Select,
  StatusChip,
  TextInput,
  useToast,
} from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import {
  cattleSaleSchema,
  saleLotSchema,
  saleTotals,
  type CattleSale,
  type SaleLot,
  type SaleStatus,
} from "@galaxy-farm/module-cattle";

import { RecordsWait } from "@/app/_components/records-wait";
import { useMutations } from "@/lib/local/mutations";
import { useRecords } from "@/lib/local/use-records";
import { lotFromPage, readSalePage } from "@/lib/sale-page-client";
import type { PageSale } from "@/lib/sale-page";
import { humanizeValidationMessage } from "@/lib/validation-message";

/**
 * The sales we are going to, and the ones behind us (Eli, 2026-12-20).
 *
 * One row per sale with the numbers that matter at a glance: lots, how many
 * Eli likes, and, once it is over, what the average lot made. A finished sale
 * stays here as price history.
 */

const STATUS_LABEL: Readonly<Record<SaleStatus, string>> = {
  planning: "Planning",
  sale_day: "Sale day",
  done: "Done",
};

export function ProspectsScreen({
  propertyId,
  actorId,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
}) {
  const query = { propertyId };
  const { records: sales, loading } = useRecords<CattleSale>("cattleSales", query);
  const { records: lots, loading: lotsLoading } = useRecords<SaleLot>("saleLots", query);
  const [adding, setAdding] = useState(false);

  const shown = [...sales].sort(
    (left, right) =>
      (right.saleDate ?? right.createdAt).getTime() - (left.saleDate ?? left.createdAt).getTime(),
  );

  return (
    <PageBody>
      <div className="flex flex-col gap-density">
        <PageHeader
          eyebrow="Cattle"
          title="Sale prospects"
          subtitle="Catalogs you have loaded, what you liked, and what everything made"
          actions={
            <Button variant="primary" onClick={() => setAdding(true)}>
              Add a sale
            </Button>
          }
        />
        {loading || lotsLoading ? (
          <RecordsWait label="Loading sales" />
        ) : shown.length === 0 ? (
          <EmptyState
            title="No sales yet"
            detail="Add the sale, then load its catalog (a CSV of the lots) or type lots in. Your ratings and notes stay on each lot."
            action={
              <Button variant="primary" onClick={() => setAdding(true)}>
                Add a sale
              </Button>
            }
          />
        ) : (
          <ul
            aria-label="Sales"
            className="flex flex-col divide-y divide-edge border border-edge bg-panel"
          >
            {shown.map((sale) => {
              const mine = lots.filter((lot) => lot.saleId === sale.id);
              const totals = saleTotals(mine);
              return (
                <li key={sale.id}>
                  <Link
                    href={`/admin/cattle/prospects/${sale.id}`}
                    className="flex min-h-[64px] items-center gap-3 px-density py-3 hover:bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate font-semibold text-ink">{sale.name}</span>
                      <span className="truncate text-sm text-muted">
                        {[
                          sale.saleDate?.toLocaleDateString("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                          }),
                          `${totals.lots} lots`,
                          totals.liked === 0 ? undefined : `${totals.liked} liked`,
                          totals.medianCents === undefined
                            ? undefined
                            : `median $${Math.round(totals.medianCents / 100).toLocaleString("en-US")}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <StatusChip
                      kind={
                        sale.status === "sale_day"
                          ? "due"
                          : sale.status === "done"
                            ? "done"
                            : "neutral"
                      }
                      label={STATUS_LABEL[sale.status]}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {adding ? (
        <AddSale propertyId={propertyId} actorId={actorId} onClose={() => setAdding(false)} />
      ) : null}
    </PageBody>
  );
}

function AddSale({
  propertyId,
  actorId,
  onClose,
}: {
  readonly propertyId: Ulid;
  readonly actorId: Ulid;
  readonly onClose: () => void;
}) {
  const formId = useId();
  const { show } = useToast();
  const api = useMutations<CattleSale>(
    "cattleSales",
    "cattleSales",
    cattleSaleSchema,
    propertyId,
    actorId,
  );
  const lotApi = useMutations<SaleLot>("saleLots", "saleLots", saleLotSchema, propertyId, actorId);
  const [link, setLink] = useState("");
  const [page, setPage] = useState<PageSale | undefined>();
  const [reading, setReading] = useState(false);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [venue, setVenue] = useState("");
  const [seller, setSeller] = useState("");
  const [status, setStatus] = useState<SaleStatus>("planning");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function readLink() {
    setReading(true);
    setError(undefined);
    setPage(undefined);
    const result = await readSalePage(link);
    setReading(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPage(result.sale);
    if (name.trim() === "") setName(result.sale.name);
    if (date === "" && result.sale.saleDate !== undefined) setDate(result.sale.saleDate);
    if (venue.trim() === "" && result.sale.venue !== undefined) setVenue(result.sale.venue);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await api.create({
        name,
        status,
        ...(page === undefined ? {} : { sourceUrl: page.sourceUrl }),
        ...(date === "" ? {} : { saleDate: new Date(`${date}T12:00:00`) }),
        ...(venue.trim() === "" ? {} : { venue: venue.trim() }),
        ...(seller.trim() === "" ? {} : { seller: seller.trim() }),
      });
      if (!result.ok) {
        setError(
          result.error.kind === "validation"
            ? humanizeValidationMessage(result.error.issues[0]?.message ?? "That is not valid")
            : "Could not save that sale",
        );
        return;
      }
      let loaded = 0;
      if (page !== undefined) {
        for (const lot of page.lots) {
          const made = await lotApi.create({ saleId: result.value.id, ...lotFromPage(lot) });
          if (made.ok) loaded += 1;
        }
      }
      onClose();
      show({
        message:
          page === undefined
            ? "Sale added. Open it to load the catalog."
            : `Sale added with ${loaded} lots`,
        tone: "success",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Add a sale"
      placement="side"
      onClose={onClose}
      footer={
        <>
          <Button type="submit" form={formId} variant="primary" busy={busy}>
            Add sale
          </Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => void submit(event)}
        className="flex flex-col gap-density"
      >
        <div className="flex flex-col gap-2">
          <TextInput
            label="Sale link"
            hint="From cci.auction or sconlinesales.com. Reads every lot with its registration number, sire, dam, photo and video."
            type="url"
            placeholder="https://cci.auction/auctions/6214/lots"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <Button
            busy={reading}
            disabled={link.trim() === ""}
            why="Paste the sale link first"
            onClick={() => void readLink()}
          >
            Read the sale
          </Button>
          {page === undefined ? null : (
            <p aria-live="polite" className="text-sm text-ink">
              Found {page.lots.length} lots in {page.name}.
            </p>
          )}
        </div>
        <TextInput
          label="Sale"
          placeholder="The Classic at Griswold"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <TextInput
          label="Sale date"
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
        <TextInput label="Where" value={venue} onChange={(e) => setVenue(e.target.value)} />
        <TextInput
          label="Sold by"
          hint="The consignor or auction company."
          value={seller}
          onChange={(e) => setSeller(e.target.value)}
        />
        <Select
          label="Where it stands"
          value={status}
          onChange={(e) => setStatus(e.target.value as SaleStatus)}
          options={(Object.keys(STATUS_LABEL) as SaleStatus[]).map((value) => ({
            value,
            label: STATUS_LABEL[value],
          }))}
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
