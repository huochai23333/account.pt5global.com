"use client";

import { useState } from "react";

import { ClipboardList } from "lucide-react";
import { useLocale } from "next-intl";

import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { Surface } from "@/components/ui/surface";
import {
  creditLines,
  type CreditAmounts,
  type CreditDraw,
  type CreditLine,
  type CreditPanelProps,
} from "@/lib/credit-types";

import { CreditList, CreditValue, hasReviewerRole, useCreditAction, validMoney } from "./approval-common";
import { approvalCopy } from "./approval-copy";

const tones: Record<CreditDraw["status"], StatusTone> = {
  pending: "warning",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
};

const declined = { starter: 0, stock: 0, earned: 0 };

function total(amounts: CreditAmounts) {
  return creditLines.reduce((sum, line) => sum + Math.round(amounts[line] * 100), 0) / 100;
}

function orderCents(draw: CreditDraw, approved: number) {
  // The saved order rate has eight decimals. Match PostgreSQL round(amount * rate, 2).
  const rate = BigInt(Math.round(draw.rate * 100_000_000));
  const cents = BigInt(Math.round(approved * 100));
  return Number((cents * rate + 50_000_000n) / 100_000_000n);
}

function selfPay(draw: CreditDraw, approved: number) {
  return Math.max(Math.round(draw.total * 100) - orderCents(draw, approved), 0) / 100;
}

function canAct(data: CreditPanelProps["data"], draw: CreditDraw) {
  if (draw.status !== "pending") return false;
  if (data.role === "client") return draw.can_withdraw === true;
  return hasReviewerRole(data) && draw.can_manage;
}

export function ApprovalPanel(props: CreditPanelProps & { approvedOnly?: boolean }) {
  const { data, busy } = props;
  const t = approvalCopy(useLocale());
  const [selected, setSelected] = useState<string | null>(null);
  const current = data.draws.find((draw) => draw.id === selected && canAct(data, draw));
  const draws = data.draws.filter((draw) => !props.approvedOnly || draw.status === "approved").sort(
    (a, b) =>
      Number(b.status === "pending") - Number(a.status === "pending") ||
      b.created_at.localeCompare(a.created_at),
  );
  const client = data.role === "client";

  return (
    <>
      <CreditList
        key={data.customer_id}
        items={draws}
        icon={<ClipboardList aria-hidden="true" className="size-6" />}
        title={props.approvedOnly ? t.usedOrdersEmpty : t.empty}
        description={t.emptyHint}
        statuses={props.approvedOnly ? undefined : t.drawStatus}
        renderItem={(draw) => {
          const requested = total(draw.requested);
          const approved = draw.status === "approved" && draw.approved ? total(draw.approved) : null;
          const partial = approved !== null && approved < requested;
          return (
            <article className="grid min-w-0 gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="grid min-w-0 gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="min-w-0 font-semibold text-content-strong [overflow-wrap:anywhere]">
                      {draw.order_number}
                    </h3>
                    <StatusBadge tone={tones[draw.status]}>
                      {partial ? t.partial : t.drawStatus[draw.status]}
                    </StatusBadge>
                  </div>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-content-muted">
                    <span>{t.kind[draw.kind]}</span>
                    <span>
                      {t.submitted} {t.date(draw.created_at)}
                    </span>
                    {draw.reviewed_at && (
                      <span>
                        {t.reviewed} {t.date(draw.reviewed_at)}
                      </span>
                    )}
                  </p>
                </div>
                {canAct(data, draw) && (
                  <Button
                    type="button"
                    size="compact"
                    variant={client ? "outline" : "primary"}
                    disabled={busy}
                    onClick={() => setSelected(draw.id)}
                  >
                    {client ? t.withdraw : t.review}
                  </Button>
                )}
              </div>
              <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <CreditValue label={t.orderTotal} value={t.money(draw.total, draw.currency)} />
                <CreditValue
                  label={draw.status === "pending" ? t.reserved : t.requested}
                  value={t.money(requested)}
                />
                {approved !== null && (
                  <>
                    <CreditValue label={t.approved} value={t.money(approved)} />
                    <CreditValue label={t.selfPay} value={t.money(selfPay(draw, approved), draw.currency)} />
                  </>
                )}
              </dl>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-content-muted tabular-nums">
                {creditLines
                  .filter((line) => draw.requested[line] > 0)
                  .map((line) => (
                    <span key={line}>
                      {t.allocation(
                        t.line[line],
                        t.money(draw.requested[line]),
                        partial && draw.approved ? t.money(draw.approved[line]) : undefined,
                      )}
                    </span>
                  ))}
              </div>
              {draw.reason && hasReviewerRole(data) && (
                <p className="text-sm text-content-muted [overflow-wrap:anywhere]">
                  {t.reason} · {draw.reason}
                </p>
              )}
            </article>
          );
        }}
      />
      {current && <DrawDialog key={current.id} {...props} draw={current} close={() => setSelected(null)} />}
    </>
  );
}

function DrawDialog(props: CreditPanelProps & { draw: CreditDraw; close: () => void }) {
  const { data, draw, close } = props;
  const t = approvalCopy(useLocale());
  const action = useCreditAction(props, close);
  const [reason, setReason] = useState("");
  const [reject, setReject] = useState(false);
  const [text, setText] = useState<Record<CreditLine, string>>({
    starter: String(draw.requested.starter),
    stock: String(draw.requested.stock),
    earned: String(draw.requested.earned),
  });
  const client = data.role === "client";
  const reviewing = !client && !reject;
  const paused = data.frozen || data.overdue || data.hold || data.over_limit;
  const amounts = { starter: Number(text.starter), stock: Number(text.stock), earned: Number(text.earned) };
  const approved = total(amounts);
  const requested = total(draw.requested);
  // Inventory credit has an order-specific cap shared with the other lines.
  const halfOrderCents = Math.floor(Math.round(draw.total * 100) / 2);
  const stockRoom = Math.max(0, halfOrderCents - orderCents(draw, requested)) / 100;
  const withinLimits = creditLines.every((line) => validMoney(text[line], draw.requested[line]));
  const converted = withinLimits ? orderCents(draw, approved) : 0;
  const valid = converted > 0 && converted * (amounts.stock > 0 ? 2 : 1) <= Math.round(draw.total * 100);
  const allow = !action.disabled && (!reviewing || (!paused && valid));
  const approveLabel = valid && approved < requested ? t.approvePartial : t.approve;
  const title = client ? t.withdraw : reject ? t.reject : t.review;

  function submit() {
    if (!allow || !canAct(data, draw)) return;
    if (client) return action.submit("withdraw", { id: draw.id });
    return action.submit("review_draw", {
      id: draw.id,
      approved: reject ? declined : amounts,
      reason: reason.trim(),
    });
  }

  return (
    <DashboardDialog
      open
      title={title}
      description={[data.name, t.kind[draw.kind], draw.order_number].join(" · ")}
      onOpenChange={action.onOpenChange}
      actions={
        <>
          <Button
            type="button"
            variant="outline"
            disabled={action.disabled}
            onClick={() => (reject ? setReject(false) : close())}
          >
            {t.cancel}
          </Button>
          {reviewing && (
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
          <Button
            type="button"
            wrap
            variant={reviewing ? "primary" : "danger"}
            disabled={!allow}
            loading={Boolean(action.pending)}
            onClick={submit}
          >
            {client ? t.withdraw : reject ? t.confirmDecline : approveLabel}
          </Button>
        </>
      }
    >
      <div className="grid min-w-0 gap-5">
        <Surface as="div" variant="inset" padding="compact">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-live="polite">
            <CreditValue label={t.orderTotal} value={t.money(draw.total, draw.currency)} />
            <CreditValue label={t.requested} value={t.money(requested)} />
            {reviewing && (
              <>
                <CreditValue label={t.approved} value={valid ? t.money(approved) : "—"} />
                <CreditValue
                  label={t.selfPay}
                  value={valid ? t.money(selfPay(draw, approved), draw.currency) : "—"}
                />
              </>
            )}
          </dl>
        </Surface>
        <p className="text-sm leading-5 text-content-muted">
          {client ? t.withdrawal : reject ? t.declineHelp : t.decisionHelp}
        </p>
        {reviewing && (
          <div className="grid items-start gap-4 sm:grid-cols-3">
            {creditLines
              .filter((line) => draw.requested[line] > 0)
              .map((line) => (
                <Field
                  key={line}
                  label={t.line[line]}
                  required
                  hint={
                    <span className="grid gap-1 tabular-nums [overflow-wrap:anywhere]">
                      <span>
                        {t.orderReserved} · {t.money(draw.requested[line])}
                      </span>
                      <span>
                        {t.allReserved} · {t.money(data.reserved[line])}
                      </span>
                      {line === "stock" ? (
                        <span>
                          {t.stockRoom} · {t.money(stockRoom, draw.currency)}
                        </span>
                      ) : (
                        <span>
                          {t.freeBalance} · {t.money(data.available[line])}
                        </span>
                      )}
                    </span>
                  }
                  error={!validMoney(text[line], draw.requested[line]) && t.invalid}
                >
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    max={draw.requested[line]}
                    disabled={action.disabled || paused}
                    value={text[line]}
                    onChange={(event) => setText({ ...text, [line]: event.target.value })}
                  />
                </Field>
              ))}
          </div>
        )}
        {reviewing && draw.requested.stock > 0 && (
          <p className="text-xs leading-5 text-content-muted">{t.cap}</p>
        )}
        {reviewing && withinLimits && approved === 0 && (
          <FeedbackNotice tone="info" density="compact">
            {t.noApproval}
          </FeedbackNotice>
        )}
        {!client && (
          <Field label={t.reason}>
            <Textarea
              value={reason}
              disabled={action.disabled}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
        )}
        {reviewing && paused && (
          <FeedbackNotice tone="info" density="compact">
            {t.paused}
          </FeedbackNotice>
        )}
        {action.message && (
          <FeedbackNotice tone="error" density="compact">
            {action.message}
          </FeedbackNotice>
        )}
      </div>
    </DashboardDialog>
  );
}
