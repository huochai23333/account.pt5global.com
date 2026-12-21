"use client";

import { useId, useMemo, useState } from "react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, InteractiveButton } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { unlinkedReleaseCount, type CheckOrder, type DuplicateReport } from "@/lib/wholesale-duplicate-checks";
import { useDuplicateChecks } from "./use-duplicate-checks";
import { formatCurrency, formatNumber } from "./wholesale-display";

type Mode = "orders" | "receipts" | "commission";
type Inspect = (number: string) => void;

function OrderNumber({ order, onInspect }: { order: CheckOrder; onInspect?: Inspect }) {
  const t = useTranslations("DuplicateChecks");
  if (!onInspect) return <strong>{order.order_number}</strong>;
  return (
    <InteractiveButton
      type="button" className="font-semibold text-primary underline underline-offset-4"
      aria-label={t("inspect", { number: order.order_number })}
      onClick={() => onInspect(order.order_number)}
    >
      {order.order_number}
    </InteractiveButton>
  );
}

function Evidence({ report, onInspect }: { report: DuplicateReport; onInspect?: Inspect }) {
  const t = useTranslations("DuplicateChecks");
  const { data, names } = useDuplicateChecks();
  const customer = (order: CheckOrder) =>
    data?.customers.find((row) => row.id === order.customer_id)?.unique_name || t("unknown");
  const style = "space-y-1 border-t border-status-warning/25 py-3 text-sm leading-6 text-content-strong";
  return (
    <div className="max-h-[45vh] overflow-y-auto overscroll-contain whitespace-normal [overflow-wrap:anywhere]">
      {report.orders.map(({ items }) => (
        <div key={items[0].id} className={style}>
          <p className="font-semibold">{t("orderFlag")} · {customer(items[0])}</p>
          <p>{t("orderSummary", {
            amount: items[0].customer_payment_currency + " " + formatNumber(items[0].customer_payment_amount),
            count: items[0].small_order_count,
          })}</p>
          {items.map((order) => (
            <p key={order.id}>
              <OrderNumber order={order} onInspect={onInspect} /> · {order.order_month.slice(0, 7)}
            </p>
          ))}
        </div>
      ))}
      {report.commissions.map(({ items }) => (
        <div key={items[0].commission.id} className={style}>
          <p className="font-semibold">{t("commissionFlag")} · {customer(items[0].order)}</p>
          {items.map(({ order, commission }) => (
            <p key={commission.id}>
              <OrderNumber order={order} /> · {commission.beneficiary_user_id
                ? names.get(commission.beneficiary_user_id) || t("unknown") : t("unassigned")}
              {" · "}{formatCurrency(commission.commission_amount_rmb)} · {commission.status === "settled"
                ? t("paid") : t("notPaid")}
            </p>
          ))}
        </div>
      ))}
      {report.receipts.map(({ release, order, direct, allocatedOrders }) => (
        <div key={direct.id + release.id} className={style}>
          <p className="font-semibold">
            {customer(order)} · {release.release_currency} {formatNumber(release.release_amount)}
          </p>
          <p>{t("direct")} · {direct.settled_on} · <OrderNumber order={order} onInspect={onInspect} /></p>
          <p>{t("published")} · {release.received_on} · {t(release.status)} · {release.customer_name}</p>
          {allocatedOrders.map((row) => (
            <p key={row.id}>{t("applied")} · <OrderNumber order={row} onInspect={onInspect} /></p>
          ))}
          <p className="text-xs text-content-muted">
            {release.customer_id || release.allocation_customer_id ? t("byId") : t("byName")}
          </p>
        </div>
      ))}
    </div>
  );
}

/** 总览独立于分页、搜索和日期。行提示只显示与当前订单或收款有关的证据。 */
export function DuplicatePanel({ mode, onInspect }: { mode: Mode; onInspect?: Inspect }) {
  const t = useTranslations("DuplicateChecks");
  const { report, phase, refresh, data } = useDuplicateChecks();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  const missing = useMemo(() => data && mode !== "commission" ? unlinkedReleaseCount(data) : 0, [data, mode]);
  if (phase === "off") return null;
  if (phase === "loading") return <p role="status" className="text-sm text-content-muted">{t("reading")}</p>;
  if (phase === "error") return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-status-warning">
      {t("error")}
      <Button type="button" size="compact" variant="outline" onClick={() => void refresh()}>{t("retry")}</Button>
    </div>
  );
  const visible = {
    orders: mode === "orders" ? report.orders : [],
    receipts: mode === "commission" ? [] : report.receipts,
    commissions: mode === "commission" ? report.commissions : [],
  };
  const flagged = visible.orders.length + visible.receipts.length + visible.commissions.length;
  if (!flagged && !missing) return null;
  return (
    <div className="min-w-0 rounded-control-large border border-status-warning/25 bg-status-warning-soft px-4 text-sm [overflow-wrap:anywhere]">
      <InteractiveButton
        type="button" aria-controls={id} aria-expanded={expanded}
        className="flex min-h-12 w-full items-center gap-3 py-3 text-left text-status-warning"
        onClick={() => setExpanded(!expanded)}
      >
        <TriangleAlert className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1 font-semibold">
          {flagged ? t(mode, {
            orders: visible.orders.length, receipts: visible.receipts.length,
            commissions: visible.commissions.length,
          }) : t("incomplete", { count: missing })}
        </span>
        <span className="hidden sm:inline">{t(expanded ? "hide" : "show")}</span>
        <ChevronDown className={expanded ? "size-4 shrink-0 rotate-180" : "size-4 shrink-0"} aria-hidden="true" />
      </InteractiveButton>
      <div id={id} hidden={!expanded}>
        {expanded && <>
          <p className="pb-2 leading-6 text-content-strong">{t("scope")} {t(mode + "Rule")}</p>
          {missing > 0 && <p className="pb-2 text-xs leading-5 text-content-muted">{t("incomplete", { count: missing })}</p>}
          <Evidence report={visible} onInspect={onInspect ? (number) => {
            onInspect(number);
            setExpanded(false);
          } : undefined} />
        </>}
      </div>
    </div>
  );
}

function Warning({ report, detail }: { report: DuplicateReport; detail?: boolean }) {
  const t = useTranslations("DuplicateChecks");
  const flags = [
    report.orders.length ? t("orderFlag") : "",
    report.receipts.length ? t("receiptFlag") : "",
    report.commissions.length ? t("commissionFlag") : "",
  ].filter(Boolean);
  if (!flags.length) return null;
  if (!detail) return (
    <span className="flex flex-wrap gap-1 pt-1">
      {flags.map((label) => <StatusBadge key={label} tone="warning">{label}</StatusBadge>)}
    </span>
  );
  return (
    <div className="min-w-0 rounded-control-default bg-status-warning-soft px-3 pt-3">
      <p className="whitespace-normal text-sm font-semibold text-status-warning">{flags.join(" · ")} · {t("review")}</p>
      <Evidence report={report} />
    </div>
  );
}

export function OrderWarning({ orderId, detail, commission }: {
  orderId: string; detail?: boolean; commission?: boolean;
}) {
  const { report } = useDuplicateChecks();
  return <Warning detail={detail} report={{
    orders: commission ? [] : report.orders.filter(({ items }) => items.some((o) => o.id === orderId)),
    receipts: commission ? [] : report.receipts.filter(({ order, allocatedOrders }) =>
      order.id === orderId || allocatedOrders.some((o) => o.id === orderId)),
    commissions: !commission ? [] : report.commissions.filter(({ items }) =>
      items.some(({ order }) => order.id === orderId)),
  }} />;
}

export function ReleaseWarning({ releaseId, detail }: { releaseId: string; detail?: boolean }) {
  const { report } = useDuplicateChecks();
  return <Warning detail={detail} report={{
    orders: [], commissions: [], receipts: report.receipts.filter(({ release }) => release.id === releaseId),
  }} />;
}
