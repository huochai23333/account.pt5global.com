"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form-controls";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { creditLines, type CreditKind, type CreditLine, type CreditOrderInfo } from "@/lib/credit-types";
import { DashboardDialog } from "../dashboard-dialog";
import { creditText } from "./credit-copy";
import { useCreditAccount } from "./use-credit-account";
import { useCreditOrderInfo } from "./use-credit-orders";

type OrderProps = {
  kind: CreditKind;
  orderId: string;
  customerId: string;
  total: number;
  currency: string;
  client: boolean;
  closed?: boolean;
};

export function useCreditOrderState(kind: CreditKind, orderId: string, total?: number) {
  const info = useCreditOrderInfo(kind, orderId);
  if (info === undefined) return "loading";
  if (info?.status === "approved" && info.remaining === 0) {
    return total != null && Math.round(info.amount * 100) === Math.round(total * 100)
      ? "repaid-full"
      : "repaid";
  }
  return info?.status ?? null;
}

export function CreditOrder(props: OrderProps) {
  const { kind, orderId, customerId, total, currency, client, closed } = props;
  const { t, money } = creditText(useLocale());
  const info = useCreditOrderInfo(kind, orderId);
  const [open, setOpen] = useState(false);
  if (!info || info.customer_id !== customerId) return null;
  const canApply = client && !closed && info.eligible && !info.status;
  if (!info.status && !canApply && !info.previous_status) return null;
  return (
    <div
      data-testid={`credit-order-${kind}-${orderId}`}
      className="grid min-w-0 justify-items-start gap-1 whitespace-normal text-xs leading-5"
    >
      {!info.status && info.previous_status && (
        <span className="text-content-muted">{t(info.previous_status)}</span>
      )}
      {info.status && (
        <span className="font-medium text-content-strong">
          {t(info.status === "pending" ? "reserved" : "approved")} {money(info.amount, currency)}
        </span>
      )}
      {info.status === "approved" && (
        <>
          <span className="text-content-muted">
            {t("self")} {money(total - info.amount, currency)}
          </span>
          {info.remaining === 0 && <span className="text-status-success">{t("repaid")}</span>}
        </>
      )}
      {canApply && (
        <Button
          type="button"
          variant="outline"
          size="compact"
          onClick={(event) => {
            event.stopPropagation();
            setOpen(true);
          }}
        >
          {t("apply")}
        </Button>
      )}
      {open && canApply && info.rate && (
        <RequestDialog
          key={orderId}
          order={props}
          info={info}
          rate={info.rate}
          close={() => setOpen(false)}
        />
      )}
    </div>
  );
}

function RequestDialog({
  order,
  info,
  rate,
  close,
}: {
  order: OrderProps;
  info: CreditOrderInfo;
  rate: number;
  close: () => void;
}) {
  const { t, money, restrictions } = creditText(useLocale());
  const { customerId, kind, orderId, total, currency } = order;
  const { data, run, busy, error } = useCreditAccount(customerId);
  const sliderId = useId();
  const [text, setText] = useState<Record<CreditLine, string>>({ starter: "", stock: "", earned: "" });
  const lines = creditLines.filter(
    (line) => data?.lines.includes(line) && (line !== "stock" || kind === "inventory"),
  );
  const pause = data && restrictions(data);
  const requested = { starter: 0, stock: 0, earned: 0 };
  const totalCents = Math.round(total * 100);
  const max = (line: CreditLine) =>
    line === "stock" ? Math.floor(totalCents / 2 / rate) / 100 : (data?.available[line] ?? 0);
  let valid = data?.role === "client" && !pause;
  for (const line of lines) {
    if (!text[line]) continue;
    if (!/^(?:\d+|\d*\.\d{1,2})$/.test(text[line]) || Number(text[line]) > max(line)) {
      valid = false;
    } else requested[line] = Number(text[line]);
  }
  const cents = creditLines.reduce((sum, line) => sum + Math.round(requested[line] * 100), 0);
  const rateUnits = BigInt(Math.round(rate * 1e8));
  const converted = Number((BigInt(cents) * rateUnits + 50000000n) / 100000000n);
  const withinCap = converted * (requested.stock > 0 ? 2 : 1) <= totalCents;
  const ready = valid && withinCap && converted > 0;

  function sliderLimit(line: CreditLine) {
    const otherCents = cents - Math.round(requested[line] * 100);
    const capped = line === "stock" || requested.stock > 0;
    const cap = capped ? Math.floor(totalCents / 2) : totalCents;
    // 反推折算后不超出订单上限的最大美元分值，和提交时的四舍五入保持一致。
    const usdCents = Number((BigInt(cap) * 100000000n + 49999999n) / rateUnits);
    return Math.min(max(line), Math.max(0, usdCents - otherCents) / 100);
  }

  async function submit() {
    if (!ready || busy) return;
    if (await run("draw", { order_id: orderId, kind, requested, rate, total, currency })) close();
  }

  return (
    <DashboardDialog
      open
      title={t("apply")}
      description={info.number}
      onOpenChange={(value) => {
        if (!value && !busy) close();
      }}
      actions={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={close}>
            {t("cancel")}
          </Button>
          <Button type="button" loading={busy} disabled={!ready} onClick={submit}>
            {t("request")}
          </Button>
        </>
      }
    >
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap justify-between gap-2 font-semibold">
          <span>{t("total")}</span>
          <span>{money(total, currency)}</span>
        </div>
        {currency !== "USD" && (
          <p className="text-sm text-content-muted">
            {t("rate")} {rate} {currency + "/USD"}
          </p>
        )}
        {error && <FeedbackNotice tone="error">{error}</FeedbackNotice>}
        {!data && !error && <p role="status">{t("loading")}</p>}
        {pause && <FeedbackNotice tone="info">{pause}</FeedbackNotice>}
        {data && !pause && (!lines.length || !lines.some((line) => max(line) > 0)) && (
          <FeedbackNotice tone="info">
            {t("unavailable")}{" "}
            {!lines.length && (
              <Link className="underline" href="/client/wholesale/credit">
                {t("activate")}
              </Link>
            )}
          </FeedbackNotice>
        )}
        {!pause && !!lines.length && (
          <>
            {lines.includes("stock") && (
              <FeedbackNotice tone="info" density="compact">
                {t("stockRule")}
              </FeedbackNotice>
            )}
            {lines.map((line) => {
              const limit = sliderLimit(line);
              const value = Math.min(limit, Math.max(0, Number(text[line]) || 0));
              const label = t(line) + " · " + t("usd");
              const update = (amount: string) => setText((current) => ({ ...current, [line]: amount }));
              return (
                <Field
                  key={line}
                  label={t(line)}
                  labelAction={
                    <span className="text-right text-xs tabular-nums text-content-muted">
                      {t("max")} {money(limit)}
                    </span>
                  }
                >
                  <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(6.25rem,36%)] items-center gap-3 sm:gap-5">
                    <Input
                      id={sliderId + "-" + line}
                      type="range"
                      min={0}
                      max={limit}
                      step={0.01}
                      aria-label={label}
                      aria-valuetext={money(value)}
                      disabled={busy || !limit}
                      className="h-11 min-w-0 cursor-pointer touch-pan-y rounded-lg border-0 bg-transparent px-0 accent-primary focus:ring-0 focus-visible:ring-2 disabled:bg-transparent sm:px-0"
                      value={value}
                      onChange={(e) => update(e.target.value)}
                    />
                    <Input
                      inputMode="decimal"
                      aria-label={label}
                      className="min-w-0 text-right tabular-nums"
                      disabled={busy || max(line) === 0}
                      value={text[line]}
                      placeholder="0.00"
                      maxLength={16}
                      onChange={(e) => update(e.target.value)}
                    />
                  </div>
                </Field>
              );
            })}
            {!valid || !withinCap ? (
              <FeedbackNotice tone="error">{t("credit_limit")}</FeedbackNotice>
            ) : (
              <dl className="grid gap-2 rounded-2xl bg-surface-inset p-4 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <dt>{t("combined")}</dt>
                  <dd>{money(cents / 100)}</dd>
                </div>
                <div className="flex flex-wrap justify-between gap-2 font-semibold">
                  <dt>{t("estimate")}</dt>
                  <dd>{money((totalCents - converted) / 100, currency)}</dd>
                </div>
              </dl>
            )}
          </>
        )}
      </div>
    </DashboardDialog>
  );
}
