"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { MailLeadLinkAction, MailLeadLinkItem } from "@/lib/mail/lead-link-types";

import { MailWorkspaceRequestError, requestMailJson } from "./mail-workspace-request";

type Decision = {
  receiptId: string;
  revision: string;
  assignmentId: string;
  action: MailLeadLinkAction;
};
const endpoint = "/api/mail/lead-links";

/** 关联提醒独立读写，不刷新会话、切换编辑器或触发草稿丢弃确认。 */
export function useMailLeadLinks(isAdmin: boolean, sending: boolean) {
  const [items, setItems] = useState<MailLeadLinkItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<Decision | null>(null);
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
      // 多人收件中，其他地址可能已先关联相同的认领。失效的待审核申请仍需管理员驳回。
      const visible = data.items.filter(
        (item) =>
          (isAdmin || item.isOwn) &&
          (item.candidates.length > 0 || (isAdmin && item.status === "pending" && item.selectedAssignmentId)),
      );
      // 同一状态沿用服务端的发件时间顺序，管理员优先看到待审核申请。
      const priority = isAdmin ? "pending" : "rejected";
      setItems(visible.sort((a, b) => Number(b.status === priority) - Number(a.status === priority)));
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
  }, [isAdmin]);

  useEffect(() => {
    mounted.current = true;
    if (!sending) void refresh();
    return () => {
      mounted.current = false;
      active.current?.abort();
    };
  }, [refresh, sending]);

  const save = async (decision: Decision) => {
    if (writing.current || active.current || !mounted.current) return;
    writing.current = true;
    setSaving(decision);
    setOutcome(null);
    try {
      const result = await requestMailJson<{ ok: boolean }>(endpoint, {
        method: "POST",
        body: JSON.stringify(decision),
        signal: AbortSignal.timeout(30000),
      });
      setOutcome(result.ok === true ? decision.action : "uncertain");
    } catch (error) {
      // 网络中断时写入仍可能成功，先读回最新申请，不自动重试。
      setOutcome(
        error instanceof MailWorkspaceRequestError && error.code === "mail_link_stale"
          ? "stale"
          : "uncertain",
      );
    } finally {
      writing.current = false;
      setSaving(null);
      void refresh();
    }
  };

  return { items, loading, failed, saving, outcome, refresh, save };
}
