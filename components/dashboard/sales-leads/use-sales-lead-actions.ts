"use client";

import { useCallback, useRef, useState } from "react";

import {
  fetchSalesLeadDetail,
  getSalesLeadErrorCode,
  isLeadAccessError,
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

export function useSalesLeadActions(onClaimed: () => void, refresh: (keepPage?: boolean) => Promise<void>) {
  const [detail, setDetail] = useState<SalesLeadDetail | null>(null);
  const [action, setAction] = useState<LeadAction | null>(null);
  const [actionPending, setActionPending] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const busy = useRef(false);
  const request = useRef(0);
  const cancelOpen = useCallback(() => { request.current += 1; }, []);
  const closeDetails = useCallback((code: string | null = null) => {
    request.current += 1;
    setAction(null);
    setDetail(null);
    setActionError(code);
  }, []);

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
      const code = getSalesLeadErrorCode(error);
      if (isLeadAccessError(code)) {
        closeDetails(code);
        await refresh();
      } else setActionError(code);
      return false;
    } finally {
      busy.current = false;
      setActionPending(null);
    }
  }, [closeDetails, refresh]);

  const openDetail = (lead: Pick<SalesLead, "id" | "current_assignment_id"> & Partial<Pick<SalesLead, "updated_at">>, suggest = false) => runAction(lead.id, async (supabase) => {
    const version = ++request.current;
    const next = await fetchSalesLeadDetail(supabase, lead.id);
    if (version !== request.current || document.hidden) return;
    if (suggest && (!canSuggestLeadReturn(next.lead, Date.now()) || next.lead.updated_at !== lead.updated_at)) {
      throw new Error("sales_lead_review_changed");
    }
    if (lead.current_assignment_id && next.lead.current_assignment_id !== lead.current_assignment_id) {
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
      await writeLeadReview(supabase, detail.lead, input.action, input.category, input.reason);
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
    closeDetails();
    await refresh(input.action === "contact");
  });

  return { action, actionError, actionPending, detail, claim, cancelOpen, closeDetails, openDetail, setAction, submitAction };
}
