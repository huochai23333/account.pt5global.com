"use client";

import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChoiceField } from "@/components/ui/form-controls";
import { findDirectMatches, type ReleaseCandidate } from "@/lib/wholesale-duplicate-checks";
import { useDuplicateChecks } from "./use-duplicate-checks";
import { formatNumber } from "./wholesale-display";
import { ReleaseWarning } from "./wholesale-duplicate-panel";

type AllocationReview = {
  releaseId: string;
  originalCustomer: string | null;
  revision: number;
  amounts: { order_id: string; amount: number }[];
};

// 服务端首屏和浏览器重查的排序可能不同，只有命中内容变化才要求重新核对。
function matchKey(matches: ReturnType<typeof findDirectMatches>) {
  const sorted = [...matches].sort((a, b) => a.direct.id.localeCompare(b.direct.id));
  return JSON.stringify(sorted.map(({ order, direct }) =>
    [order.id, order.order_number, order.customer_id, direct.id, direct.settled_on],
  ));
}

/** 确认只对当前客户、原币收款、分配方案和匹配到的直接结汇记录有效。 */
export function useSettlementReleaseReview(
  draft: ReleaseCandidate,
  pending: boolean,
  allocation?: AllocationReview,
) {
  const t = useTranslations("DuplicateChecks.releaseForm");
  const { data, refresh } = useDuplicateChecks();
  const [accepted, setAccepted] = useState<string | null>(null);
  const [notice, setNotice] = useState<"changed" | "unavailable" | null>(null);
  const [checking, setChecking] = useState(false);
  const inFlight = useRef(false);
  const version = useRef(0);
  const { customer_id, customer_name, release_amount, release_currency } = draft;
  const matches = useMemo(() => {
    if (!data || !release_currency || !(release_amount > 0)) return [];
    return findDirectMatches(data, { customer_id, customer_name, release_amount, release_currency });
  }, [data, customer_id, customer_name, release_amount, release_currency]);
  const records = matchKey(matches);
  const key = JSON.stringify([customer_id, customer_name, release_amount, release_currency, allocation, records]);
  const checked = accepted === key;
  const needsReview = matches.length > 0 && !checked;
  useEffect(() => () => { version.current++; }, [key, pending]);

  function reset() {
    version.current++;
    setAccepted(null);
    setNotice(null);
  }

  // 每次写请求单独核对，包括沿用原请求编号的重试。修改或关闭弹窗会作废正在等待的结果。
  async function verify() {
    if (pending || inFlight.current || needsReview) return false;
    const ticket = version.current;
    inFlight.current = true;
    setChecking(true);
    setNotice(null);
    setAccepted(null);
    try {
      const latest = await refresh().catch(() => null);
      if (!latest) {
        setNotice("unavailable");
        return false;
      }
      if (version.current !== ticket || matchKey(findDirectMatches(latest, draft)) !== records) {
        setNotice("changed");
        return false;
      }
      return true;
    } finally {
      inFlight.current = false;
      setChecking(false);
    }
  }

  // 手填的临时收款可在分配时选择正式客户。此时要比较新客户，不能沿用列表中旧客户的提示。
  const original = allocation && customer_id === allocation.originalCustomer;
  const prompt = matches.length > 0 && (
    <div className="grid min-w-0 gap-2 md:col-span-full">
      {original ? <ReleaseWarning releaseId={allocation.releaseId} detail /> : (
        <div role="status" className="rounded-record-card border border-status-warning/25 bg-status-warning-soft p-3 text-sm leading-6 [overflow-wrap:anywhere]">
          <p className="font-semibold">{t("directTitle")}</p>
          {matches.map(({ order, direct }) => (
            <p key={direct.id}>{t("directItem", {
              number: order.order_number,
              amount: formatNumber(direct.settlement_amount),
              currency: order.customer_payment_currency,
              date: direct.settled_on,
            })}</p>
          ))}
        </div>
      )}
      <ChoiceField
        checked={checked}
        disabled={pending || checking}
        label={t("confirm")}
        onChange={(event) => {
          setNotice(null);
          setAccepted(event.target.checked ? key : null);
        }}
      />
    </div>
  );
  const warning = (
    <>
      {notice && <p className="text-sm text-status-danger md:col-span-full" role="alert">{t(notice)}</p>}
      {prompt}
    </>
  );
  return { warning, checking, needsReview, reset, verify };
}
