"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { checkDuplicates, type DuplicateData, type DuplicateReport } from "@/lib/wholesale-duplicate-checks";
import { readCommissionChecks, readDuplicateRows } from "@/lib/wholesale-duplicate-rows";
import type { WholesaleProfile } from "@/lib/wholesale-types";

type Snapshot = {
  phase: "loading" | "off" | "ready" | "error";
  data: DuplicateData | null;
};
type Checks = Snapshot & {
  report: DuplicateReport;
  names: Map<string, string>;
  refresh: () => Promise<DuplicateData | null>;
};
const empty: Checks = {
  data: null, report: { orders: [], receipts: [], commissions: [] },
  names: new Map(), phase: "off", refresh: async () => null,
};
const Context = createContext<Checks>(empty);
export const useDuplicateChecks = () => useContext(Context);

type SnapshotProps = {
  data: DuplicateData | null;
  profiles?: WholesaleProfile[];
  children: ReactNode;
  live?: "orders" | "receipts" | "commission";
};

/** 以服务端按角色筛选后的全量记录为准。仅有权限执行写入的页面在提交时重新读取。 */
export function DuplicateProvider({ data: initial, children, profiles, live }: SnapshotProps) {
  const [snapshot, setSnapshot] = useState<(Snapshot & { source: DuplicateData | null }) | null>(null);
  const sequence = useRef(0);
  const invalidate = useCallback(() => { sequence.current++; }, []);
  const refresh = useCallback(async () => {
    if (!live) return null;
    const ticket = ++sequence.current;
    try {
      const client = getBrowserSupabaseClient();
      if (!client) throw new Error("client unavailable");
      const data = live === "commission"
        ? await readCommissionChecks(client, initial?.customers ?? [])
        : await readDuplicateRows(client);
      if (sequence.current !== ticket) return null;
      setSnapshot({ source: initial, data, phase: "ready" });
      return data;
    } catch {
      if (sequence.current === ticket && live === "orders") {
        setSnapshot({ source: initial, data: null, phase: "error" });
      }
      return null;
    }
  }, [initial, live]);
  useEffect(() => {
    let active = true;
    if (live === "orders") void Promise.resolve().then(() => { if (active) void refresh(); });
    return () => { active = false; invalidate(); };
  }, [refresh, invalidate, live]);
  const { data, phase }: Snapshot = snapshot?.source === initial ? snapshot : {
    data: initial, phase: initial ? "ready" : live === "orders" ? "loading" : "off",
  };
  const checks = useMemo<Checks>(() => ({
    data, phase, refresh,
    names: new Map(profiles?.map((p) => [p.user_id, p.name || p.email || ""])),
    report: data ? checkDuplicates(data) : empty.report,
  }), [data, phase, profiles, refresh]);
  return <Context.Provider value={checks}>{children}</Context.Provider>;
}

export function OrderCheckProvider({ children }: { children: ReactNode }) {
  return <DuplicateProvider live="orders" data={null}>{children}</DuplicateProvider>;
}
