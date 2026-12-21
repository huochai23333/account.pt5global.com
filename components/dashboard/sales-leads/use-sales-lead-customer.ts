"use client";

import { useCallback, useRef, useState } from "react";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { convertSalesLeadToCustomer } from "@/lib/sales-lead-customer";
import { fetchSalesLeadDetail, getSalesLeadErrorCode, isLeadAccessError } from "@/lib/sales-leads";
import type { SalesLead, SalesLeadCustomerInput, SalesLeadDetail } from "@/lib/sales-leads-types";

/** 弹窗生命周期和提交互斥独立管理；页面只负责打开入口及刷新看板。 */
export function useSalesLeadCustomer(
  onSaved: (lead: SalesLead) => void,
  onUnavailable: (code: string) => void,
) {
  const [detail, setDetail] = useState<SalesLeadDetail | null>(null);
  const [pending, setPending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<"saved" | "confirming" | null>(null);
  const busy = useRef(false);
  const request = useRef(0);
  const cancelOpen = useCallback(() => {
    request.current += 1;
  }, []);
  const discard = useCallback(() => {
    request.current += 1;
    setDetail(null);
    setErrorCode(null);
  }, []);
  const open = useCallback(
    async (lead: SalesLead) => {
      if (busy.current) return;
      const supabase = getBrowserSupabaseClient();
      if (!supabase) return;
      busy.current = true;
      setPending(true);
      setNotice(null);
      setErrorCode(null);
      // 只有新详情确认了认领周期与查看权限，才允许挂载并初始化客户草稿。
      const version = ++request.current;
      try {
        const fresh = await fetchSalesLeadDetail(supabase, lead.id);
        if (version !== request.current || document.hidden) return;
        if (
          !fresh.lead.contacts_visible ||
          !lead.current_assignment_id ||
          fresh.lead.status !== "claimed" ||
          fresh.lead.current_assignment_id !== lead.current_assignment_id
        ) {
          throw new Error("sales_lead_assignment_changed");
        }
        setDetail(fresh);
      } catch (error) {
        if (version === request.current) onUnavailable(getSalesLeadErrorCode(error));
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [onUnavailable],
  );
  const close = useCallback(() => {
    if (busy.current) return;
    discard();
  }, [discard]);
  const submit = useCallback(
    async (input: SalesLeadCustomerInput) => {
      if (busy.current || !detail || !detail.lead.contacts_visible) return;
      const supabase = getBrowserSupabaseClient();
      if (!supabase) {
        setErrorCode("sales_lead_save_unconfirmed");
        return;
      }
      busy.current = true;
      setPending(true);
      setErrorCode(null);
      try {
        const { lead } = await convertSalesLeadToCustomer(supabase, input);
        setDetail(null);
        setNotice("saved");
        // 已核对真实客户后，列表刷新失败只能影响展示，不能让用户再建一份客户档案。
        onSaved(lead);
      } catch (error) {
        const code = getSalesLeadErrorCode(error);
        if (isLeadAccessError(code)) {
          discard();
          onUnavailable(code);
        } else setErrorCode(code);
        if (code === "sales_lead_save_unconfirmed") setNotice("confirming");
      } finally {
        busy.current = false;
        setPending(false);
      }
    },
    [detail, discard, onSaved, onUnavailable],
  );
  return { detail, errorCode, notice, pending, open, close, discard, cancelOpen, submit };
}
