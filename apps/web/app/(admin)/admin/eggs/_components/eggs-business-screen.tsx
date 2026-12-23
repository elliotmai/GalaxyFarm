"use client";

import Link from "next/link";
import { useState } from "react";

import { Callout, EmptyState, PageBody, PageHeader, Pill, buttonClass } from "@galaxy-farm/ui";
import type { Ulid } from "@galaxy-farm/core";
import { eggsOnHand, type EggDisposition, type EggLog } from "@galaxy-farm/module-poultry";

import { useRecords } from "@/lib/local/use-records";
import { eggCustomers, eggWeeks, weekStart } from "@/lib/egg-business";
import {
  dollars,
  dozensLabel,
  orderTotalCents,
  phoneLabel,
  smsHref,
  telHref,
  type EggOrder,
} from "@/lib/egg-orders";

const TABS = ["Orders", "Customers", "Sales", "Price"] as const;
type Tab = (typeof TABS)[number];

const day = (date: Date) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

function Key({ value, label, warn }: { value: string; label: string; warn?: boolean }) {
  return (
    <div className="rounded-density border border-rule bg-panel p-density">
      <div
        className={`text-2xl font-semibold tabular-nums ${warn === true ? "text-danger" : "text-ink"}`}
      >
        {value}
      </div>
      <div className="text-sm text-muted">{label}</div>
    </div>
  );
}

/**
 * The eggs business: key numbers, then Orders, Customers, Sales and the price
 * and public page. The full orders screen still lives at /admin/chickens/orders.
 */
export function EggsBusinessScreen({
  propertyId,
  orders,
  priceCents,
  unavailable,
}: {
  readonly propertyId: Ulid;
  readonly orders: readonly EggOrder[];
  readonly priceCents: number;
  readonly unavailable: boolean;
}) {
  const [tab, setTab] = useState<Tab>("Orders");
  const query = { propertyId };
  const { records: logs } = useRecords<EggLog>("eggLogs", query);
  const { records: gone } = useRecords<EggDisposition>("eggDispositions", query);

  const now = new Date();
  const endToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
  const onHandEggs = eggsOnHand(logs, gone, endToday);
  const open = orders.filter((order) => order.status === "new");
  const owedHalves = open.reduce((sum, order) => sum + order.halfDozens, 0);
  const shortEggs = Math.max(0, owedHalves * 6 - onHandEggs);

  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const soldMonth = gone.filter((entry) => entry.kind === "sold" && entry.disposedOn >= monthStart);
  const soldEggs = soldMonth.reduce((sum, entry) => sum + entry.quantity, 0);
  const soldCents = soldMonth.reduce((sum, entry) => sum + (entry.price?.cents ?? 0), 0);

  const customers = eggCustomers(orders);
  const weeks = eggWeeks(gone);
  const thisWeek = weekStart(now).getTime();

  return (
    <PageBody>
      <PageHeader
        title="Eggs"
        subtitle="Eli runs it. Orders come from the public order page."
        actions={
          <Link href="/admin/chickens/orders" className={buttonClass("secondary")}>
            Fill or add an order
          </Link>
        }
      />
      {unavailable ? (
        <Callout tone="danger" title="The egg orders could not load">
          Try again in a minute.
        </Callout>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Key
          value={String(Math.floor(onHandEggs / 12))}
          label={`dozen on hand (${onHandEggs} eggs)`}
        />
        <Key
          value={String(open.length)}
          label={
            shortEggs > 0 ? `open orders, ${Math.ceil(shortEggs / 12)} dozen short` : "open orders"
          }
          warn={shortEggs > 0}
        />
        <Key value={String(Math.floor(soldEggs / 12))} label="dozen sold this month" />
        <Key value={dollars(soldCents)} label="sold this month" />
      </div>

      <div role="tablist" aria-label="Eggs" className="mt-4 flex flex-wrap gap-2">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`min-h-[44px] rounded-full border px-4 ${
              tab === name ? "border-action bg-action text-white" : "border-rule bg-panel text-ink"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-2">
        {tab === "Orders" ? (
          open.length === 0 ? (
            <EmptyState
              title="No open orders"
              detail="New ones from the public page show up here."
            />
          ) : (
            open.map((order) => (
              <div
                key={order.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-density border border-rule bg-panel p-density"
              >
                <div>
                  <div className="font-semibold">{order.name}</div>
                  <div className="text-sm text-muted">
                    {dozensLabel(order.halfDozens)} · {order.city} · {day(order.createdAt)}
                    {order.priceCents > 0
                      ? ` · ${dollars(orderTotalCents(order.halfDozens, order.priceCents))}`
                      : ""}
                  </div>
                </div>
                <Pill tone="action">To fill</Pill>
              </div>
            ))
          )
        ) : null}

        {tab === "Customers" ? (
          customers.length === 0 ? (
            <EmptyState
              title="No egg customers yet"
              detail="Everyone who orders shows up here with their totals."
            />
          ) : (
            customers.map((customer) => (
              <div
                key={customer.key}
                className="flex flex-wrap items-center justify-between gap-2 rounded-density border border-rule bg-panel p-density"
              >
                <div>
                  <div className="font-semibold">{customer.name}</div>
                  <div className="text-sm text-muted">
                    {customer.halfDozens === 0
                      ? "Nothing filled yet"
                      : `${dozensLabel(customer.halfDozens).toLowerCase()} filled`}{" "}
                    · {customer.orders} {customer.orders === 1 ? "order" : "orders"} · last{" "}
                    {day(customer.last)}
                    {customer.cents > 0 ? ` · ${dollars(customer.cents)}` : ""}
                  </div>
                </div>
                {customer.phone === undefined ? null : (
                  <div className="flex gap-2">
                    <a className={buttonClass("secondary")} href={smsHref(customer.phone)}>
                      Text
                    </a>
                    <a
                      className={buttonClass("secondary")}
                      href={telHref(customer.phone)}
                      aria-label={`Call ${phoneLabel(customer.phone)}`}
                    >
                      Call
                    </a>
                  </div>
                )}
              </div>
            ))
          )
        ) : null}

        {tab === "Sales" ? (
          weeks.length === 0 ? (
            <EmptyState
              title="Nothing sold yet"
              detail="Filling an order, or logging eggs sold, adds a week here."
            />
          ) : (
            weeks.map((week) => (
              <div
                key={week.start.getTime()}
                className="flex flex-wrap items-center justify-between gap-2 rounded-density border border-rule bg-panel p-density"
              >
                <div>
                  <div className="font-semibold">
                    {week.start.getTime() === thisWeek ? "This week" : `Week of ${day(week.start)}`}
                  </div>
                  <div className="text-sm text-muted">
                    {Math.floor(week.sold / 12)} dozen sold · {week.gone} eggs given away or used
                  </div>
                </div>
                <div className="text-lg font-semibold tabular-nums">{dollars(week.cents)}</div>
              </div>
            ))
          )
        ) : null}

        {tab === "Price" ? (
          <div className="rounded-density border border-rule bg-panel p-density">
            <div className="text-sm text-muted">Price per half dozen</div>
            <div className="text-2xl font-semibold">
              {priceCents > 0 ? dollars(priceCents) : "No price set"}
            </div>
            <div className="mt-3 text-sm text-muted">Public order page</div>
            <a className="font-semibold underline" href="/eggs">
              /eggs
            </a>
            <div className="mt-3">
              <Link href="/admin/chickens/orders" className={buttonClass("secondary")}>
                Change the price
              </Link>
            </div>
          </div>
        ) : null}
      </div>
    </PageBody>
  );
}
