"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  isMailLeadBatchResult,
  MAIL_LEAD_BATCH_LIMIT,
  type MailLeadBatchAction,
  type MailLeadBatchRequest,
  type MailLeadLinkAction,
  type MailLeadLinkItem,
} from "@/lib/mail/lead-link-types";

import { MailWorkspaceRequestError, requestMailJson } from "./mail-workspace-request";

type Decision = {
  receiptId: string;
  revision: string;
  assignmentId: string;
  action: MailLeadLinkAction;
};
const endpoint = "/api/mail/lead-links";

/** 关联提醒独立读写，不刷新会话、切换编辑器或触发草稿丢弃确认。 */
export function useMailLeadLinks(sending: boolean) {
  const [items, setItems] = useState<MailLeadLinkItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<Decision | null>(null);
  const [batchSaving, setBatchSaving] = useState(false);
  const [batchResult, setBatchResult] = useState<{
    action: MailLeadBatchAction; applied: number; skipped: number;
  } | null>(null);
  const [outcome, setOutcome] = useState<MailLeadLinkAction | "uncertain" | "stale" | null>(null);
  const active = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const mounted = useRef(false);

  const refresh = useCallback(async () => {
    if (writing.current || !mounted.current) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    try {
      const data = await requestMailJson<{ items: MailLeadLinkItem[] }>(endpoint, {
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
      });
      if (controller.signal.aborted) return;
      // 保留服务端的发信时间顺序。已忽略和重复记录没有候选线索。
      setItems(data.items.filter((item) => item.isOwn === true && (
        item.status === "ignored" || item.status === "duplicate" ||
        ((item.status === "ambiguous" || item.status === "unmatched") && item.candidates.length > 0)
      )));
      setFailed(false);
    } catch {
      if (controller.signal.aborted) return;
      setItems([]);
      setFailed(true);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    if (!sending) void refresh();
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, [refresh, sending]);

  // 单条、批量共用一把写锁。超时也先从服务端读回，不重放可能已经执行的操作。
  const write = async (decision: Decision | MailLeadBatchRequest) => {
    if (writing.current || active.current || !mounted.current) return;
    writing.current = true;
    if ("items" in decision) setBatchSaving(true);
    else setSaving(decision);
    setOutcome(null);
    setBatchResult(null);
    try {
      const result = await requestMailJson<{ ok: boolean }>(endpoint, {
        method: "POST",
        body: JSON.stringify(decision),
        signal: AbortSignal.timeout(30000),
      });
      if ("items" in decision) {
        if (isMailLeadBatchResult(result, decision.items.length)) {
          setBatchResult({ action: decision.action, applied: result.applied, skipped: result.skipped });
        } else {
          setOutcome("uncertain");
        }
      } else {
        setOutcome(result.ok === true ? decision.action : "uncertain");
      }
    } catch (error) {
      // 网络中断时写入仍可能成功，先读回最新状态，不自动重试。
      setOutcome(
        error instanceof MailWorkspaceRequestError &&
          (error.code === "mail_link_stale" || error.code === "mail_link_denied")
          ? "stale"
          : "uncertain",
      );
    } finally {
      writing.current = false;
      setSaving(null);
      setBatchSaving(false);
      void refresh();
    }
  };

  const save = (decision: Decision) => write(decision);
  const saveBatch = async (action: MailLeadBatchAction, selected: MailLeadLinkItem[]) => {
    const expected = action === "ignore" ? "unmatched" : "ignored";
    if (!selected.length || selected.length > MAIL_LEAD_BATCH_LIMIT ||
        selected.some((item) => item.isOwn !== true || item.status !== expected)) return;
    // 批量仅改变列表的可见状态，不指定关联线索。
    await write({
      action,
      items: selected.map(({ receiptId, revision }) => ({ receiptId, revision, assignmentId: null })),
    });
  };

  return { items, loading, failed, saving, outcome, refresh, save, batchSaving, batchResult, saveBatch };
}
