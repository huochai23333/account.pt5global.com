"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { withRequestTimeout } from "@/lib/request-timeout";
import { fetchSalesLeadDetail, getSalesLeadErrorCode } from "@/lib/sales-leads";
import type { SalesLead } from "@/lib/sales-leads-types";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import type { useSalesLeadActions } from "./use-sales-lead-actions";
import type { useSalesLeadCustomer } from "./use-sales-lead-customer";
import type { useSalesLeadsList } from "./use-sales-leads-list";

function expiresAt(lead: SalesLead | undefined) {
  if (lead?.status !== "claimed") return Infinity;
  const expiry = Date.parse(lead.expires_at ?? "");
  return Number.isFinite(expiry) ? expiry : 0;
}

/** 隐藏页面时撤下已读资料，恢复前重新核验归属。跟进工作台打开的详情可能不在当前页。 */
export function useSalesLeadAccess(
  list: ReturnType<typeof useSalesLeadsList>,
  actions: ReturnType<typeof useSalesLeadActions>,
  customer: ReturnType<typeof useSalesLeadCustomer>,
) {
  const [suspended, setSuspended] = useState(false);
  const checkVersion = useRef(0);
  const lead = (customer.detail ?? actions.detail)?.lead;
  const expiry = Math.min(expiresAt(lead), ...list.data.items.map(expiresAt));
  const unavailable = useEffectEvent((code: string) => {
    customer.discard();
    actions.closeDetails(code);
    list.clearList(true);
    void list.refresh(list.data.offset);
  });
  const currentDetail = useEffectEvent(() => lead);
  const checkDetail = useEffectEvent(async () => {
    if (document.hidden) return;
    const version = ++checkVersion.current;
    if (!lead) {
      setSuspended(false);
      return;
    }
    try {
      const client = getBrowserSupabaseClient();
      if (!client) throw new Error("sales_lead_read_not_allowed");
      const { lead: next } = await withRequestTimeout(fetchSalesLeadDetail(client, lead.id), {
        timeoutMs: 8000,
      });
      if (
        lead.status !== next.status ||
        lead.contacts_visible !== next.contacts_visible ||
        lead.current_assignment_id !== next.current_assignment_id ||
        lead.current_assignee_user_id !== next.current_assignee_user_id
      ) {
        throw new Error("sales_lead_assignment_changed");
      }
    } catch (error) {
      if (version === checkVersion.current && currentDetail() === lead)
        unavailable(getSalesLeadErrorCode(error));
    } finally {
      if (version === checkVersion.current) setSuspended(false);
    }
  });

  const hide = useEffectEvent(() => {
    checkVersion.current += 1;
    actions.cancelOpen();
    customer.cancelOpen();
    setSuspended(true);
    list.clearList(true);
  });
  const resume = useEffectEvent(() => {
    if (document.hidden) return;
    void list.refresh(list.data.offset);
    void checkDetail();
  });
  const poll = useEffectEvent(() => {
    if (document.hidden || suspended) return;
    if (
      !list.loading &&
      list.data.items.some((item) => item.contacts_visible && item.status === "claimed")
    ) {
      void list.refresh(list.data.offset, true);
    }
    if (lead?.contacts_visible && !customer.pending && !actions.actionPending) void checkDetail();
  });
  const expire = useEffectEvent(() => {
    if (expiresAt(lead) <= Date.now()) {
      unavailable("sales_lead_not_active");
    } else {
      list.clearList(true);
      void list.refresh(list.data.offset);
    }
  });

  useEffect(() => {
    // 浏览器恢复通常同时触发 visibilitychange、pageshow 和 focus，合并为一次重读。
    let deferred: number | undefined;
    const focus = () => {
      window.clearTimeout(deferred);
      deferred = window.setTimeout(resume, 50);
    };
    const visibility = () => (document.hidden ? hide() : focus());
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) focus();
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", restored);
    window.addEventListener("focus", focus);
    const timer = window.setInterval(poll, 10000);
    return () => {
      checkVersion.current += 1;
      window.clearTimeout(deferred);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", restored);
      window.removeEventListener("focus", focus);
    };
  }, []);

  useEffect(() => {
    if (!Number.isFinite(expiry)) return;
    // 30 天的期限可能超过浏览器单次定时上限，分段等待，避免立即循环刷新。
    let timer: number;
    const schedule = () => {
      const remaining = expiry - Date.now();
      timer = window.setTimeout(
        remaining > 2_000_000_000 ? schedule : expire,
        Math.min(2_000_000_000, remaining),
      );
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [expiry]);
  return suspended;
}
