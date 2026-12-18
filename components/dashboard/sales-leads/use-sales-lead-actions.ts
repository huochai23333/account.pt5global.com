"use client";

import { useCallback, useRef, useState } from "react";

import {
  fetchSalesLeadDetail,
  getSalesLeadErrorCode,
} from "@/lib/sales-leads";
import {
  addSalesLeadContact,
  assignSalesLead,
  claimSalesLead,
  returnSalesLead,
  writeLeadReview,
} from "@/lib/sales-lead-write";
import type { SalesLead, SalesLeadContactInput, SalesLeadDetail } from "@/lib/sales-leads-types";
import { getBrowserSupabaseClient } from "@/lib/supabase";

import { canSuggestLeadReturn, isFollowUpAllowed } from "./sales-leads-display";

export type LeadAction = "contact" | "return" | "assign" | "suggest" | "keep" | "delete";
export type LeadActionInput = {
  action: LeadAction;
  leadId: string;
  reason: string;
  category?: string;
  assigneeUserId?: string;
  contact?: Omit<SalesLeadContactInput, "leadId">;
};

type LeadClient = NonNullable<ReturnType<typeof getBrowserSupabaseClient>>;

export function useSalesLeadActions(onClaimed: () => void, refresh: () => Promise<void>) {
  const [detail, setDetail] = useState<SalesLeadDetail | null>(null);
  const [action, setAction] = useState<LeadAction | null>(null);
  const [actionPending, setActionPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const busy = useRef(false);

  const runAction = useCallback(async (leadId: string, task: (client: LeadClient) => Promise<void>) => {
    // ref 在同一渲染帧内就能阻止第二次提交，列表刷新也不会释放这把锁。
    if (busy.current) return false;
    const supabase = getBrowserSupabaseClient();
    if (!supabase) return false;
    busy.current = true;
    setActionPending(leadId);
    setActionError(null);
    try {
      await task(supabase);
      return true;
    } catch (error) {
      setActionError(getSalesLeadErrorCode(error));
      return false;
    } finally {
      busy.current = false;
      setActionPending(null);
    }
  }, []);

  const openDetail = (lead: Pick<SalesLead, "id" | "current_assignment_id"> & Partial<Pick<SalesLead, "updated_at">>, suggest = false) => runAction(lead.id, async (supabase) => {
    const next = await fetchSalesLeadDetail(supabase, lead.id);
    if (suggest && (!canSuggestLeadReturn(next.lead, Date.now()) || next.lead.updated_at !== lead.updated_at)) {
      await refresh();
      throw new Error("sales_lead_review_changed");
    }
    if (lead.current_assignment_id && next.lead.current_assignment_id !== lead.current_assignment_id) {
      await refresh();
      throw new Error("sales_lead_not_active");
    }
    setDetail(next);
    if (suggest) setAction("suggest");
  });

  const claim = (leadId: string) => runAction(leadId, async (supabase) => {
    try {
      await claimSalesLead(supabase, leadId);
      onClaimed();
    } catch (error) {
      // 更新可能已被其他人认领的大厅，再由 runAction 显示原失败原因。
      await refresh();
      throw error;
    }
  });

  const submitAction = (input: LeadActionInput) => runAction(input.leadId, async (supabase) => {
    if (input.action === "suggest" || input.action === "keep" || input.action === "delete") {
      if (!detail || detail.lead.id !== input.leadId) throw new Error("sales_lead_review_changed");
      try {
        await writeLeadReview(supabase, detail.lead, input.action, input.category, input.reason);
      } catch (error) {
        // 他人已处理时退出失效的弹窗，刷新后显示最新列表。其他失败保留表单。
        if (getSalesLeadErrorCode(error) === "sales_lead_review_changed") {
          setAction(null);
          setDetail(null);
          await refresh();
        }
        throw error;
      }
    } else if (input.action === "contact" && input.contact) {
      if (!detail?.lead.current_assignment_id || detail.lead.id !== input.leadId) {
        throw new Error("sales_lead_not_active");
      }
      // 弹窗可能长时间保持打开，提交时再核对一次实际时钟。
      const now = Date.now();
      const expiry = detail.lead.expires_at;
      if (!expiry || !(Date.parse(expiry) > now)) throw new Error("sales_lead_not_active");
      if (input.contact.nextFollowUpAt && !isFollowUpAllowed(input.contact.nextFollowUpAt, now, expiry)) {
        throw new Error("sales_lead_follow_up_outside_claim");
      }
      await addSalesLeadContact(supabase, { leadId: input.leadId, ...input.contact }, detail.lead);
    } else if (input.action === "return") {
      await returnSalesLead(supabase, input.leadId, input.reason);
    } else if (input.action === "assign" && input.assigneeUserId) {
      await assignSalesLead(supabase, input.leadId, input.assigneeUserId, input.reason);
    } else {
      throw new Error("sales_lead_action_invalid");
    }
    // 只有服务确认凭证后才关闭表单，失败时保留本次填写内容。
    setAction(null);
    setDetail(null);
    await refresh();
  });

  return { action, actionError, actionPending, detail, claim, openDetail, setAction, setDetail, submitAction };
}
