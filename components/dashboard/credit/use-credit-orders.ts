"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { CreditKind, CreditOrderInfo } from "@/lib/credit-types";
import { getSupabaseClient } from "@/lib/supabase";
import { creditChanged } from "./use-credit-account";

type Entry = {
  id: string;
  kind: CreditKind;
  version: number;
  data?: CreditOrderInfo | null;
  listeners: Set<() => void>;
};

// Multiple cells and the mobile list can show the same order. Share a batch only
// while the cells are mounted. Late responses cannot replace a newer snapshot.
const mounted = new Map<string, Entry>();
const queue = new Set<Entry>();
let scheduled = false;

async function read(kind: CreditKind, entries: Entry[]) {
  const versions = entries.map((entry) => ++entry.version);
  let records: CreditOrderInfo[] = [];
  try {
    const { data, error } = await getSupabaseClient().rpc("credit_orders", {
      p_kind: kind,
      p_ids: entries.map((entry) => entry.id),
    });
    if (!error && Array.isArray(data)) records = data;
  } catch {
    // Keep the existing order readable when the credit service is unavailable.
  }
  const byId = new Map(records.map((item) => [item.id, item]));
  entries.forEach((entry, index) => {
    if (entry.version !== versions[index]) return;
    entry.data = byId.get(entry.id) ?? null;
    entry.listeners.forEach((listener) => listener());
  });
}

function enqueue(entry: Entry) {
  queue.add(entry);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    const batch = [...queue];
    queue.clear();
    for (const kind of ["wholesale", "inventory"] as const) {
      const entries = batch.filter((item) => item.kind === kind && item.listeners.size);
      for (let i = 0; i < entries.length; i += 200) void read(kind, entries.slice(i, i + 200));
    }
  });
}

function refresh() {
  mounted.forEach(enqueue);
}

const empty = () => undefined;

export function useCreditOrderInfo(kind: CreditKind, id: string) {
  const key = kind + "/" + id;
  const subscribe = useCallback(
    (listener: () => void) => {
      let entry = mounted.get(key);
      if (!entry) {
        entry = { id, kind, listeners: new Set(), version: 0 };
        if (!mounted.size) {
          window.addEventListener(creditChanged, refresh);
          window.addEventListener("focus", refresh);
        }
        mounted.set(key, entry);
        enqueue(entry);
      }
      entry.listeners.add(listener);
      return () => {
        entry.listeners.delete(listener);
        if (!entry.listeners.size) mounted.delete(key);
        if (!mounted.size) {
          window.removeEventListener(creditChanged, refresh);
          window.removeEventListener("focus", refresh);
        }
      };
    },
    [id, key, kind],
  );
  return useSyncExternalStore(subscribe, () => mounted.get(key)?.data, empty);
}
