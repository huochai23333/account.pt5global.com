import type { CreditInvoice } from "@/lib/credit-types";

// All dates come from the same business calendar. Never use the browser's clock for arrears.
export function addDays(iso: string, days: number) {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function addMonths(iso: string, months: number) {
  const anchor = new Date(iso);
  const endOfMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + months + 1, 0));
  endOfMonth.setUTCDate(Math.min(anchor.getUTCDate(), endOfMonth.getUTCDate()));
  return endOfMonth.toISOString().slice(0, 10);
}

export function overdueAge(bill: CreditInvoice) {
  const due = bill.effective_due_on;
  const today = bill.business_today;
  if (bill.status !== "overdue" || today <= due) return { days: 0, needsReview: false };
  return {
    days: (Date.parse(today) - Date.parse(due)) / 86_400_000,
    needsReview: today > addMonths(due, 3),
  };
}

function chargedPeriod(anchor: string, through: string) {
  if (through <= anchor) return null;
  const start = new Date(anchor);
  const end = new Date(through);
  const months =
    (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
  // Match the database's original monthly anchor, including partial months and short February.
  const count = months + Number(through > addMonths(anchor, months));
  return { first: addDays(anchor, 1), last: through, count };
}

export function feePeriods(bill: CreditInvoice) {
  if (bill.status === "pending") return { extension: null, overdue: null };
  let through = bill.business_today;
  if (bill.remaining_principal === 0) {
    // A later payment might cover fees alone. End both clocks at the final principal payment.
    const paidOn = bill.repayments.reduce(
      (last, payment) => (payment.principal > 0 && payment.paid_on > last ? payment.paid_on : last),
      "",
    );
    if (!paidOn) return { extension: null, overdue: null };
    if (paidOn < through) through = paidOn;
  }
  const due = bill.effective_due_on;
  return {
    extension:
      bill.extension_status === "approved" ? chargedPeriod(bill.due_on, through < due ? through : due) : null,
    overdue: chargedPeriod(due, through),
  };
}
