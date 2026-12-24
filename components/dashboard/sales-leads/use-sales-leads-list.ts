"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { EMPTY_COUNTS, fetchSalesLeadPage, getSalesLeadErrorCode } from "@/lib/sales-leads";
import type {
  SalesLead,
  SalesLeadBoard,
  SalesLeadPageData,
  SalesLeadSource,
  SalesLeadStage,
} from "@/lib/sales-leads-types";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { withRequestTimeout } from "@/lib/request-timeout";

type Filters = Pick<SalesLeadPageData, "board" | "customerStage" | "sourceKind"> & {
  search: string;
  assigneeUserId: string | null;
  pendingEmailOnly: boolean;
};

export function useSalesLeadsList(initialData: SalesLeadPageData) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState<Filters>({
    board: initialData.board,
    sourceKind: initialData.sourceKind,
    customerStage: initialData.customerStage,
    search: "",
    assigneeUserId: null,
    pendingEmailOnly: false,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestVersion = useRef(0);
  const latest = useRef(filters);
  const { canManage, hasPermission, viewerId } = initialData;

  const invalidate = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    requestVersion.current += 1;
  }, []);

  const clearList = useCallback(
    (keepOffset = false) => {
      invalidate();
      const { sourceKind, customerStage, board } = latest.current;
      setData((previous) => ({
        ...previous,
        sourceKind,
        customerStage,
        board,
        recentImportRuns: previous.sourceKind === sourceKind ? previous.recentImportRuns : [],
        items: [],
        boardCounts: EMPTY_COUNTS,
        totalCount: 0,
        offset: keepOffset ? previous.offset : 0,
      }));
      setLoading(true);
      setError(null);
    },
    [invalidate],
  );

  // 同步、认领或转化完成时，用户可能已切换来源。只按当前筛选查询，不捕获旧筛选。
  const refresh = useCallback(
    async (nextOffset = 0, background = false) => {
      const supabase = getBrowserSupabaseClient();
      if (!supabase || !hasPermission || !viewerId || document.hidden) return;
      invalidate();
      const version = requestVersion.current;
      const query = latest.current;
      if (!background) setLoading(true);
      setError(null);
      try {
        let offset = nextOffset;
        while (version === requestVersion.current) {
          const page = await withRequestTimeout(
            fetchSalesLeadPage(supabase, { ...query, viewerId, canManage, offset }),
            { timeoutMs: background ? 8000 : 30000 },
          );
          if (version !== requestVersion.current) return;
          // 最后一条待发邮件确认后，原末页可能消失。按新总数回退，不提交过期筛选的响应。
          if (page.totalCount > 0 && offset >= page.totalCount) {
            offset = Math.floor((page.totalCount - 1) / page.limit) * page.limit;
            continue;
          }
          setData(page.totalCount === 0 ? { ...page, offset: 0 } : page);
          break;
        }
      } catch (nextError) {
        if (version !== requestVersion.current) return;
        clearList();
        setError(getSalesLeadErrorCode(nextError));
        setLoading(false);
      } finally {
        if (version === requestVersion.current) setLoading(false);
      }
    },
    [canManage, clearList, hasPermission, invalidate, viewerId],
  );

  const update = useCallback(
    (patch: Partial<Filters>, delay = 0) => {
      const query = { ...latest.current, ...patch };
      if (query.board !== "mine" && query.board !== "all_claimed") query.pendingEmailOnly = false;
      latest.current = query;
      setFilters(query);
      clearList();
      refreshTimer.current = setTimeout(() => void refresh(), delay);
    },
    [clearList, refresh],
  );

  const refreshAfterWrite = useCallback(
    (keepPage = false) => {
      // 登记联系后留在原页，但不把提交前的页码带到新筛选里。
      const keepOffset = keepPage && latest.current === filters;
      clearList(keepOffset);
      return refresh(keepOffset ? data.offset : 0);
    },
    [clearList, data.offset, filters, refresh],
  );

  useEffect(() => {
    // 页面恢复时也重新核验服务器权限。首次请求和后续切换共用版本号。
    refreshTimer.current = setTimeout(() => void refresh(), 0);
    return invalidate;
  }, [invalidate, refresh]);

  return {
    ...filters,
    data,
    loadError: error,
    loading,
    refresh,
    refreshAfterWrite,
    clearList,
    setAssigneeUserId: (assigneeUserId: string | null) => update({ assigneeUserId }),
    setPendingEmailOnly: (pendingEmailOnly: boolean) => update({ pendingEmailOnly }),
    setBoard: (board: SalesLeadBoard) => update({ board }),
    showConverted: (lead: SalesLead) => {
      const sourceKind = lead.source_kind ?? "partner";
      const current = latest.current;
      const sameFilter =
        sourceKind === current.sourceKind &&
        (!current.customerStage || lead.customer_stage === current.customerStage);
      update(
        sameFilter
          ? { board: "converted" }
          : { board: "converted", sourceKind, customerStage: null, search: "" },
      );
    },
    setSource: (sourceKind: SalesLeadSource) => {
      if (sourceKind !== latest.current.sourceKind) update({ sourceKind, customerStage: null });
    },
    setStage: (customerStage: SalesLeadStage | null) => update({ customerStage }),
    setSearch: (search: string) => update({ search }, 300),
    clearFilters: () => update({ search: "", assigneeUserId: null, customerStage: null, pendingEmailOnly: false }),
  };
}
