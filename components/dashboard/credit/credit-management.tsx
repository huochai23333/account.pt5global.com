"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import type { CreditPanelProps } from "@/lib/credit-types";
import { hasReviewerRole, validMoney } from "./approval-common";
import { creditText } from "./credit-copy";

export function Management({ data, run, busy }: CreditPanelProps) {
  const locale = useLocale();
  const { t, money } = creditText(locale);
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const [mode, setMode] = useState<"adjust" | "freeze">("adjust");
  const original = data.limits.earned;
  const valid = validMoney(value, 999999999999.99);
  const raw = (data.earned ?? 0) + (data.adjustment ?? 0);
  const delta =
    Number(value) === original ? 0 : (Math.round(Number(value) * 100) - Math.round(raw * 100)) / 100;
  const freeze = data.frozen ? "unfreeze" : "freeze";
  if (!hasReviewerRole(data)) return null;
  return (
    <div className="grid min-w-0 gap-5">
      <dl className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["automatic", data.earned],
            ["manual", data.adjustment],
            ["current", original],
          ] as const
        ).map(([label, amount]) => (
          <div key={label} className="grid gap-1">
            <dt className="text-sm text-content-muted">{t(label)}</dt>
            <dd className="font-semibold tabular-nums">{money(amount ?? 0)}</dd>
          </div>
        ))}
      </dl>
      {!!data.missing_rates && (
        <FeedbackNotice tone="info">
          {t("missing")} {data.missing_rates}
        </FeedbackNotice>
      )}
      {data.reset_on && (
        <p className="text-sm text-content-muted">
          {t("reset")} {data.reset_on}
        </p>
      )}
      {data.role === "administrator" && (
        <form
          className="grid min-w-0 gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            if (busy || !reason.trim() || (mode === "adjust" && (!valid || !delta))) return;
            const payload =
              mode === "adjust" ? { amount: delta, expected_limit: original } : { frozen: !data.frozen };
            if (await run(mode, { ...payload, reason: reason.trim() })) {
              setValue("");
              setReason("");
            }
          }}
        >
          <Select
            aria-label={t("manage")}
            value={mode}
            disabled={busy}
            options={[
              { label: t("adjust"), value: "adjust" },
              { label: t(freeze), value: "freeze" },
            ]}
            onValueChange={(next) => setMode(next === "adjust" ? "adjust" : "freeze")}
          />
          {mode === "adjust" ? (
            <Field
              label={t("target")}
              required
              hint={valid ? [t("difference"), money(delta)].join(" ") : ""}
            >
              <Input
                inputMode="decimal"
                value={value}
                disabled={busy}
                onChange={(e) => setValue(e.target.value)}
              />
            </Field>
          ) : (
            <FeedbackNotice tone="info">{t("warning")}</FeedbackNotice>
          )}
          <Field label={t("reason")} required>
            <Textarea
              value={reason}
              maxLength={500}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <Button
            type="submit"
            className="justify-self-start"
            variant={mode === "freeze" && !data.frozen ? "danger" : "primary"}
            loading={busy}
            disabled={!reason.trim() || (mode === "adjust" && (!valid || !delta))}
          >
            {t(mode === "adjust" ? mode : freeze)}
          </Button>
        </form>
      )}
      {!!data.adjustments?.length && (
        <section className="grid gap-3">
          <h3 className="font-semibold">{t("history")}</h3>
          {data.adjustments.map((item) => (
            <div
              className="grid gap-1 border-t border-border-subtle pt-3 text-sm [overflow-wrap:anywhere]"
              key={item.created_at}
            >
              <p className="font-semibold">
                {t(
                  item.action === "adjust" ? "adjust" : item.action === "freeze" ? "freeze" : "unfreeze",
                )}{" "}
                {item.amount ? money(item.amount) : null}
              </p>
              {item.previous_limit != null && item.result_limit != null && (
                <p className="tabular-nums">
                  {money(item.previous_limit)} → {money(item.result_limit)}
                </p>
              )}
              <p>{item.reason}</p>
              <p className="text-xs text-content-muted">
                {new Date(item.created_at).toLocaleString(locale)} · {item.actor}
              </p>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
