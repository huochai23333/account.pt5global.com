"use client";

import { useState } from "react";

import { ReceiptText } from "lucide-react";
import { useLocale } from "next-intl";

import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import type { CreditInvoice, CreditPanelProps } from "@/lib/credit-types";

import { CreditList, CreditValue, hasReviewerRole } from "./approval-common";
import { invoiceCopy } from "./invoice-copy";
import { InvoiceDialog, type InvoiceAction } from "./invoice-dialog";
import { overdueAge } from "./invoice-periods";

const tones: Record<CreditInvoice["status"], StatusTone> = {
  active: "neutral",
  pending: "warning",
  extended: "info",
  overdue: "danger",
  paid: "success",
};

function allowed(data: CreditPanelProps["data"], bill: CreditInvoice, action: InvoiceAction) {
  if (bill.customer_id !== data.customer_id) return false;
  if (action === "details") return true;
  if (bill.status === "paid") return false;
  if (action === "extend") return data.role === "client" && bill.can_extend;
  if (!hasReviewerRole(data)) return false;
  if (action === "review") return bill.can_review && bill.extension_status === "pending";
  return bill.can_repay && bill.oldest && bill.outstanding > 0;
}

function billOrder(a: CreditInvoice, b: CreditInvoice) {
  return (
    Number(a.status === "paid") - Number(b.status === "paid") ||
    Number(b.oldest) - Number(a.oldest) ||
    (a.status === "paid"
      ? b.issued_on.localeCompare(a.issued_on)
      : a.effective_due_on.localeCompare(b.effective_due_on))
  );
}

export function InvoicePanel(props: CreditPanelProps) {
  const { data, busy } = props;
  const t = invoiceCopy(useLocale());
  const [selected, setSelected] = useState<{ id: string; action: InvoiceAction; version: number } | null>(
    null,
  );
  const bills = data.invoices.filter((bill) => bill.customer_id === data.customer_id).sort(billOrder);
  const current =
    selected &&
    bills.find(
      (bill) =>
        bill.id === selected.id && bill.version === selected.version && allowed(data, bill, selected.action),
    );

  return (
    <>
      <CreditList
        key={data.customer_id}
        items={bills}
        statuses={t.statusLabels}
        title={t.empty}
        description={t.emptyHint}
        icon={<ReceiptText className="size-6" aria-hidden="true" />}
        renderItem={(bill) => {
          const paid = bill.status === "paid";
          const paused = bill.status === "pending" && bill.business_today > bill.due_on;
          const late = overdueAge(bill);
          const open = (action: InvoiceAction) => setSelected({ id: bill.id, version: bill.version, action });
          return (
            <article className="grid min-w-0 gap-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid min-w-0 gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 font-semibold text-content-strong [overflow-wrap:anywhere]">
                      {bill.order_number}
                    </h3>
                    <StatusBadge tone={tones[bill.status]}>
                      {late.days ? t.lateDays(late.days) : t.statusLabels[bill.status]}
                    </StatusBadge>
                    {bill.oldest && !paid && hasReviewerRole(data) && (
                      <StatusBadge emphasis="outline" tone="info">
                        {t.oldest}
                      </StatusBadge>
                    )}
                  </div>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-content-muted">
                    <span>{t.kind[bill.kind]}</span>
                    <span>{t.line[bill.line]}</span>
                    <span>
                      {t.issued} {bill.issued_on}
                    </span>
                  </p>
                </div>
                <div className="grid min-w-0 gap-1 sm:text-end">
                  <span className="text-xs text-content-muted">{paid ? t.principal : t.outstanding}</span>
                  <strong className="font-semibold text-content-strong tabular-nums [overflow-wrap:anywhere]">
                    {t.money(paid ? bill.principal : bill.outstanding)}
                  </strong>
                </div>
              </div>
              {!paid && (
                <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <CreditValue
                    label={t.due}
                    value={
                      <span className={bill.status === "overdue" ? "text-status-danger" : undefined}>
                        {bill.effective_due_on}
                      </span>
                    }
                  />
                  <CreditValue label={t.remaining} value={t.money(bill.remaining_principal)} />
                  <CreditValue label={t.extensionFee} value={paused ? "—" : t.money(bill.extension_fee)} />
                  <CreditValue label={t.overdueFee} value={paused ? "—" : t.money(bill.overdue_fee)} />
                </dl>
              )}
              {paused && <p className="text-xs leading-5 text-status-warning">{t.activePause}</p>}
              {late.needsReview && data.role !== "client" && (
                <p className="text-sm leading-5 text-status-danger">{t.reviewRecovery}</p>
              )}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!paid && !bill.oldest && hasReviewerRole(data) && (
                  <p className="me-auto text-xs leading-5 text-content-muted">{t.oldestFirst}</p>
                )}
                <Button type="button" size="compact" variant="outline" onClick={() => open("details")}>
                  {t.details}
                </Button>
                {allowed(data, bill, "extend") && (
                  <Button type="button" size="compact" disabled={busy} onClick={() => open("extend")}>
                    {t.extend}
                  </Button>
                )}
                {allowed(data, bill, "repay") && (
                  <Button
                    type="button"
                    size="compact"
                    disabled={busy}
                    variant={bill.can_review ? "outline" : "primary"}
                    onClick={() => open("repay")}
                  >
                    {t.record}
                  </Button>
                )}
                {allowed(data, bill, "review") && (
                  <Button type="button" size="compact" disabled={busy} onClick={() => open("review")}>
                    {t.review}
                  </Button>
                )}
              </div>
            </article>
          );
        }}
      />
      {current && selected && (
        <InvoiceDialog
          key={[current.id, selected.action].join("-")}
          {...props}
          bill={current}
          mode={selected.action}
          close={() => setSelected(null)}
        />
      )}
    </>
  );
}
