import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import type { Ulid } from "@galaxy-farm/core";

import { RecordsWait } from "../app/_components/records-wait.js";
import {
  queryKey,
  readFailedSnapshot,
  resetLiveRecords,
  subscribeRecords,
} from "../lib/local/live-records.js";
import type { LocalStore } from "../lib/local/store.js";

/** 8c and GARDEN-R24: a screen waiting on the device says so when the device cannot answer. */

const PROPERTY = "01ARZ3NDEKTSV4RRFFQ69G5FP1" as Ulid;

/** A device whose reads answer `rows` first (if any), then fail. */
function device(rows?: readonly unknown[]): LocalStore {
  return {
    repository: () => ({
      observe: (_query: unknown, next: (records: unknown[]) => void, failed?: () => void) => {
        if (rows !== undefined) next([...rows]);
        failed?.();
        return () => undefined;
      },
    }),
  } as unknown as LocalStore;
}

afterEach(() => resetLiveRecords());

describe("waiting on the device", () => {
  it("keeps the space while it waits", () => {
    render(<RecordsWait label="Loading the seed box…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading the seed box…");
  });

  it("says the device could not read, with Reload, when a first read fails", () => {
    render(<RecordsWait />);
    act(() => {
      subscribeRecords(device(), queryKey("beds", { propertyId: PROPERTY }), () => undefined);
    });
    expect(readFailedSnapshot()).toBe(true);
    expect(screen.getByText("This device could not read its records")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reload to read records" })).toBeTruthy();
  });

  it("drops the notice once a read answers again", () => {
    let answer: ((records: unknown[]) => void) | undefined;
    const recovers = {
      repository: () => ({
        observe: (_query: unknown, next: (records: unknown[]) => void, failed?: () => void) => {
          answer = next;
          failed?.();
          return () => undefined;
        },
      }),
    } as unknown as LocalStore;
    subscribeRecords(recovers, queryKey("beds", { propertyId: PROPERTY }), () => undefined);
    expect(readFailedSnapshot()).toBe(true);
    answer?.([]);
    expect(readFailedSnapshot()).toBe(false);
  });

  it("keeps the notice while the failed read is still failing, whatever else answers", () => {
    subscribeRecords(device(), queryKey("beds", { propertyId: PROPERTY }), () => undefined);
    subscribeRecords(device([]), queryKey("crops", { propertyId: PROPERTY }), () => undefined);
    expect(readFailedSnapshot()).toBe(true);
  });

  it("stops speaking for the device when no screen waits on the failed read, and again when one returns", () => {
    const key = queryKey("beds", { propertyId: PROPERTY });
    const leave = subscribeRecords(device(), key, () => undefined);
    expect(readFailedSnapshot()).toBe(true);
    leave();
    expect(readFailedSnapshot()).toBe(false);
    subscribeRecords(device(), key, () => undefined);
    expect(readFailedSnapshot()).toBe(true);
  });

  it("does not raise the notice for a read that fails after its screen has gone", () => {
    let fail: (() => void) | undefined;
    const slow = {
      repository: () => ({
        observe: (_query: unknown, _next: unknown, failed?: () => void) => {
          fail = failed;
          return () => undefined;
        },
      }),
    } as unknown as LocalStore;
    const key = queryKey("beds", { propertyId: PROPERTY });
    const leave = subscribeRecords(slow, key, () => undefined);
    leave();
    fail?.();
    expect(readFailedSnapshot()).toBe(false);
    subscribeRecords(slow, key, () => undefined);
    expect(readFailedSnapshot()).toBe(true);
  });

  it("keeps rows it already has when a later read fails", () => {
    subscribeRecords(device([]), queryKey("crops", { propertyId: PROPERTY }), () => undefined);
    expect(readFailedSnapshot()).toBe(false);
  });
});
