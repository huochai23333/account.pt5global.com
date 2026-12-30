"use client";

import { useState } from "react";

import { useLocale } from "next-intl";

import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Field, Input } from "@/components/ui/form-controls";
import { Surface } from "@/components/ui/surface";
import type { CreditInvoice, CreditPanelProps } from "@/lib/credit-types";

import { CreditValue, useCreditAction, validMoney } from "./approval-common";
import { invoiceCopy } from "./invoice-copy";
import { addDays, feePeriods, overdueAge } from "./invoice-periods";

export type InvoiceAction = "details" | "extend" | "review" | "repay";

type InvoiceDialogProps = CreditPanelProps & {
  bill: CreditInvoice;
  mode: InvoiceAction;
  close: () => void;
};

function InvoiceDetails({ bill }: { bill: CreditInvoice }) {
  const t = invoiceCopy(useLocale());
  const periods = feePeriods(bill);
  return (
    <>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="col-span-full">
          <dt className="text-xs text-content-muted">{t.reference}</dt>
          <dd className="mt-1 break-all font-mono text-sm text-content-strong">{bill.id}</dd>
        </div>
        <CreditValue label={t.issued} value={bill.issued_on} />
        <CreditValue label={t.principal} value={t.money(bill.principal)} />
        <CreditValue label={t.paidPrincipal} value={t.money(bill.paid_principal)} />
        {bill.extension_status && (
          <>
            <CreditValue label={t.originalDue} value={bill.due_on} />
            <CreditValue label={t.result} value={t.drawStatus[bill.extension_status]} />
            {bill.requested_days && <CreditValue label={t.requestedDays} value={bill.requested_days} />}
            {bill.approved_days && <CreditValue label={t.approvedDays} value={bill.approved_days} />}
            {bill.requested_on && <CreditValue label={t.requestedDate} value={bill.requested_on} />}
            {bill.reviewed_on && <CreditValue label={t.decisionDate} value={bill.reviewed_on} />}
          </>
        )}
      </dl>
      {(periods.extension || periods.overdue) && (
        <dl className="grid gap-3 sm:grid-cols-2">
          {periods.extension && <CreditValue label={t.extensionPeriod} value={t.period(periods.extension)} />}
          {periods.overdue && <CreditValue label={t.overduePeriod} value={t.period(periods.overdue)} />}
        </dl>
      )}
      {bill.repayments.length > 0 && (
        <section className="grid gap-2">
          <h3 className="font-semibold text-content-strong">{t.history}</h3>
          <ul className="divide-y divide-border-subtle">
            {bill.repayments.map((row, index) => (
              <li key={[row.paid_on, index].join("-")} className="grid min-w-0 gap-2 py-3">
                <time className="text-sm text-content-muted" dateTime={row.paid_on}>
                  {row.paid_on}
                </time>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <CreditValue label={t.repaid} value={t.money(row.amount)} />
                  <CreditValue label={t.extensionFee} value={t.money(row.extension_fee)} />
                  <CreditValue label={t.overdueFee} value={t.money(row.overdue_fee)} />
                  <CreditValue label={t.principalPart} value={t.money(row.principal)} />
                </dl>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export function InvoiceDialog(props: InvoiceDialogProps) {
  const { bill, close, mode, data } = props;
  const t = invoiceCopy(useLocale());
  const action = useCreditAction(props, close);
  const reviewing = mode === "review";
  const repaying = mode === "repay";
  const reading = mode === "details";
  const paused = bill.status === "pending" && bill.business_today > bill.due_on;
  const late = overdueAge(bill);
  const title = { details: t.details, extend: t.extend, review: t.review, repay: t.record }[mode];
  const [input, setInput] = useState(reviewing ? String(bill.requested_days ?? "") : "");
  const [reject, setReject] = useState(false);
  const maxDays = reviewing ? Math.min(bill.requested_days ?? 0, 60) : 60;
  const value = Number(input);
  const valid = repaying
    ? validMoney(input, bill.outstanding) && value > 0
    : /^\d+$/.test(input) && value >= 1 && value <= maxDays;
  const balance = Math.round(bill.outstanding * 100) - Math.round(value * 100);
  const principalPart = Math.max(0, Math.round(bill.remaining_principal * 100) - balance);
  const payload = { invoice_id: bill.id, version: bill.version };

  function submit() {
    if (reading || action.disabled || (!valid && !reject)) return;
    if (repaying) return action.submit("repay", { ...payload, amount: value });
    if (reviewing) {
      return action.submit(
        "review_extension",
        reject ? { ...payload, approve: false } : { ...payload, approve: true, days: value },
      );
    }
    return action.submit("extend", { ...payload, days: value });
  }

  return (
    <DashboardDialog
      open
      title={reject ? t.reject : title}
      onOpenChange={action.onOpenChange}
      description={[data.name, t.kind[bill.kind], bill.order_number, t.line[bill.line]].join(" · ")}
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={action.disabled}
            onClick={() => (reject ? setReject(false) : close())}
          >
            {reading ? t.close : t.cancel}
          </Button>
          {reviewing && !reject && (
            <Button
              type="button"
              wrap
              variant="danger"
              disabled={action.disabled}
              onClick={() => setReject(true)}
            >
              {t.reject}
            </Button>
          )}
          {!reading && (
            <Button
              type="button"
              wrap
              variant={reject ? "danger" : "primary"}
              aria-label={repaying ? t.restore : undefined}
              disabled={action.disabled || (!valid && !reject)}
              loading={Boolean(action.pending)}
              onClick={submit}
            >
              {repaying ? (
                <span>
                  <span className="sm:hidden">{t.restoreCompact}</span>
                  <span className="hidden sm:inline">{t.restore}</span>
                </span>
              ) : reject ? (
                t.confirmDecline
              ) : reviewing ? (
                t.approve
              ) : (
                t.send
              )}
            </Button>
          )}
        </>
      }
    >
      <div className="grid min-w-0 gap-5">
        <Surface as="div" padding="compact" variant="inset" className="grid gap-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            {late.days ? (
              <span className="text-sm font-semibold text-status-danger">{t.lateDays(late.days)}</span>
            ) : (
              <span className="text-sm font-semibold text-content-strong">{t.statusLabels[bill.status]}</span>
            )}
            <span className="text-xs text-content-muted">
              {t.today} {bill.business_today}
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <CreditValue label={t.outstanding} value={t.money(bill.outstanding)} />
            <CreditValue label={t.due} value={bill.effective_due_on} />
            <CreditValue label={t.remaining} value={t.money(bill.remaining_principal)} />
            <CreditValue label={t.extensionFee} value={paused ? "—" : t.money(bill.extension_fee)} />
            <CreditValue label={t.overdueFee} value={paused ? "—" : t.money(bill.overdue_fee)} />
            {reviewing && <CreditValue label={t.requestedDays} value={bill.requested_days} />}
          </dl>
        </Surface>
        {late.needsReview && data.role !== "client" && (
          <p className="text-sm leading-5 text-status-danger">{t.reviewRecovery}</p>
        )}
        {paused && (
          <FeedbackNotice tone="info" density="compact">
            {t.activePause}
          </FeedbackNotice>
        )}
        {reading ? (
          <InvoiceDetails bill={bill} />
        ) : repaying ? (
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label={t.amount} required hint={t.allocationHelp} error={input && !valid && t.amountError}>
              <Input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                max={bill.outstanding}
                value={input}
                disabled={action.disabled}
                onChange={(event) => setInput(event.target.value)}
              />
            </Field>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-1" aria-live="polite">
              <CreditValue label={t.restoreValue} value={valid ? t.money(principalPart / 100) : "—"} />
              <CreditValue label={t.projected} value={valid ? t.money(balance / 100) : "—"} />
            </dl>
          </div>
        ) : (
          !reject && (
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <Field
                label={reviewing ? t.approvedDays : t.requestedDays}
                required
                hint={t.dayRange(maxDays)}
                error={input && !valid && t.dayError}
              >
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={maxDays}
                  step={1}
                  value={input}
                  disabled={action.disabled}
                  onChange={(event) => setInput(event.target.value)}
                />
              </Field>
              <dl aria-live="polite">
                <CreditValue label={t.newDue} value={valid ? addDays(bill.due_on, value) : "—"} />
              </dl>
            </div>
          )
        )}
        {!repaying && (
          <p className="text-xs leading-5 text-content-muted">
            {mode === "extend" && <strong className="block text-content-strong">{t.once}</strong>}
            {t.charges}
          </p>
        )}
        {action.message && (
          <FeedbackNotice density="compact" tone="error">
            {action.message}
          </FeedbackNotice>
        )}
      </div>
    </DashboardDialog>
  );
}
