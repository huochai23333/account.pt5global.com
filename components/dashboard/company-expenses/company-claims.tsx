"use client";
import { useState, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form-controls";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { withRequestTimeout } from "@/lib/request-timeout";
import { requireOperatorReimbursementBatchReceipt } from "@/lib/operator-reimbursement-receipts";
import type { Claim } from "@/lib/company-expenses";
import { DashboardFilterField } from "../dashboard-section-panel";
import { DashboardFormField, FormDialog } from "../dashboard-form-dialog";
import { formatCompanyExpenseAmount } from "./company-expenses-display";
import type { useCompanyExpensesViewModel } from "./use-company-expenses-view-model";

type Model = ReturnType<typeof useCompanyExpensesViewModel>;
function claimsOf(model: Model) {
  return model.expenses.flatMap((row) => (row.claim ? [row.claim] : []));
}
function periodsOf(rows: Claim[]) {
  return Array.from(
    new Map(
      rows.map((c) => [
        c.reimbursement_period_start,
        c.reimbursement_period_end,
      ]),
    ),
    ([value, end]) => ({ value, label: value + " – " + end }),
  ).sort((a, b) => b.value.localeCompare(a.value));
}
function employeesOf(rows: Claim[]) {
  return Array.from(
    new Map(rows.map((c) => [c.operator_user_id, c.employee])),
    ([value, label]) => ({ value, label }),
  );
}
export function ClaimFilters({ model }: { model: Model }) {
  const t = useTranslations("CompanyExpenses.claims");
  const claims = claimsOf(model);
  const options = {
    type: [
      { label: t("regular"), value: "regular" },
      { label: t("claim"), value: "claim" },
    ],
    employee: employeesOf(claims),
    status: [
      { label: t("unreimbursed"), value: "unreimbursed" },
      { label: t("reimbursed"), value: "reimbursed" },
    ],
    period: periodsOf(claims),
  };
  return (Object.keys(options) as (keyof typeof options)[]).map((k) => (
    <DashboardFilterField key={k} label={t(k)}>
      <Select
        value={model.claimFilters[k]}
        onValueChange={(v) => model.setClaimFilters((f) => ({ ...f, [k]: v }))}
        options={[{ label: t("all"), value: "all" }, ...options[k]]}
      />
    </DashboardFilterField>
  ));
}

export function ClaimActions({ model }: { model: Model }) {
  const t = useTranslations("CompanyExpenses.claims");
  const [mode, setMode] = useState<"add" | "confirm" | null>(null);
  return (
    <>
      <Button variant="outline" onClick={() => setMode("add")}>
        {t("add")}
      </Button>
      <Button variant="outline" onClick={() => setMode("confirm")}>
        {t("confirm")}
      </Button>
      {mode && (
        <ClaimDialog model={model} mode={mode} close={() => setMode(null)} />
      )}
    </>
  );
}

function periodAt(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "";
  const [y, m, d] = date.split("-").map(Number);
  return [25, 24]
    .map((day, i) =>
      new Date(Date.UTC(y, m - (d < 25 ? 2 : 1) + i, day))
        .toISOString()
        .slice(0, 10),
    )
    .join(" – ");
}

function ClaimDialog({
  model,
  mode,
  close,
}: {
  model: Model;
  mode: "add" | "confirm";
  close: () => void;
}) {
  const t = useTranslations("CompanyExpenses.claims"),
    locale = useLocale();
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
  }).format(new Date());
  const adding = mode === "add";
  // Keep the reviewed selection fixed even when background sync refreshes the page.
  const [pending] = useState(() =>
    claimsOf(model).filter((c) => c.status === "unreimbursed"),
  );
  const people = adding
    ? model.staff.map((s) => ({ value: s.id, label: s.name }))
    : employeesOf(pending);
  const [employee, setEmployee] = useState(() =>
    people.some((p) => p.value === model.actor)
      ? model.actor
      : (people[0]?.value ?? ""),
  );
  const [search, setSearch] = useState("");
  const [date, setDate] = useState(today);
  const [content, setContent] = useState("");
  const [amount, setAmount] = useState("");
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState("");
  const draft = useRef<{ key: string; id: string } | null>(null);
  const matches = people
    .filter((p) => p.label.toLowerCase().includes(search.trim().toLowerCase()))
    .map((p) => ({
      ...p,
      label: p.label + (p.value === model.actor ? " (" + t("me") + ")" : ""),
    }));
  const rows = pending.filter((c) => c.operator_user_id === employee);
  const periods = periodsOf(rows);
  const period = selected || periods[0]?.value;
  const batch = rows.filter((c) => c.reimbursement_period_start === period);
  const total =
    batch.reduce((sum, c) => sum + Math.round(c.amount * 100), 0) / 100;
  const actor = model.staff.find((s) => s.id === model.actor);
  async function submit() {
    if (lock.current || !employee) return;
    if (adding && !content.trim()) return setError(t("missing"));
    if (
      adding &&
      (!date ||
        date > today ||
        !/^\d{1,12}(\.\d{1,2})?$/.test(amount.trim()) ||
        Number(amount) <= 0)
    )
      return setError(t("invalid"));
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const db = getBrowserSupabaseClient();
      if (!db) throw new Error();
      if (adding) {
        const args = {
          p_employee: employee,
          p_date: date,
          p_content: content.trim(),
          p_amount: Number(amount),
        };
        const key = JSON.stringify(args);
        if (draft.current?.key !== key)
          draft.current = { key, id: crypto.randomUUID() };
        const id = draft.current.id;
        const { data, error } = await withRequestTimeout(
          db.rpc("create_company_claim", { p_id: id, ...args }),
        );
        if (error || data !== id) throw new Error();
      } else {
        if (!batch.length) throw new Error();
        const { data, error } = await withRequestTimeout(
          db.rpc("confirm_company_claims", {
            p_employee: employee,
            p_period: period,
            p_ids: batch.map((c) => c.id),
            p_total: total,
          }),
        );
        if (
          error ||
          data?.employee !== employee ||
          data?.count !== batch.length ||
          data?.total !== total
        )
          throw new Error();
        requireOperatorReimbursementBatchReceipt(
          {
            period_start: data.period,
            period_end: batch[0].reimbursement_period_end,
            updated_count: data.count,
            reimbursed_total: data.total,
          },
          period,
        );
      }
      await model.onClaimSaved(t(adding ? "saved" : "paid"), t("refresh"));
      close();
    } catch {
      setError(t("failed"));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <FormDialog
      title={t(mode)}
      description={adding ? undefined : t("review")}
      cancelLabel={t("cancel")}
      submitLabel={t(adding ? "save" : "confirm")}
      open
      pending={busy}
      submitDisabled={
        !matches.some((p) => p.value === employee) || (!adding && !batch.length)
      }
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
      onSubmit={() => void submit()}
      feedback={error ? { tone: "error", message: error } : null}
    >
      {people.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <DashboardFormField label={t("search")}>
              <Input
                value={search}
                disabled={busy}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setEmployee("");
                  setSelected("");
                }}
              />
            </DashboardFormField>
            <DashboardFormField label={t("employee")} required>
              <Select
                disabled={busy}
                value={employee || null}
                placeholder={matches.length ? t("employee") : t("none")}
                options={matches}
                onValueChange={(v) => {
                  setEmployee(v);
                  setSelected("");
                }}
              />
            </DashboardFormField>
          </div>
          {adding ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <DashboardFormField label={t("date")} required>
                  <DatePicker disabled={busy} max={today} value={date} onValueChange={setDate} />
                </DashboardFormField>
                <DashboardFormField label={t("amount")} required>
                  <Input
                    inputMode="decimal"
                    disabled={busy}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </DashboardFormField>
              </div>
              <DashboardFormField label={t("content")} required>
                <Input
                  disabled={busy}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
              </DashboardFormField>
              <p className="text-sm text-content-muted">
                {t("period")} · {periodAt(date)}
              </p>
            </>
          ) : (
            employee && (
              <>
                <DashboardFormField label={t("period")} required>
                  <Select
                    disabled={busy}
                    options={periods}
                    value={period}
                    onValueChange={setSelected}
                  />
                </DashboardFormField>
                <ul className="divide-y divide-current/10">
                  {batch.map((c) => (
                    <li
                      key={c.id}
                      className="flex flex-wrap justify-between gap-2 py-2 text-sm"
                    >
                      <span className="min-w-0 [overflow-wrap:anywhere]">
                        {c.spent_at} · {c.content}
                      </span>
                      <strong>
                        {formatCompanyExpenseAmount(c.amount, "CNY", locale)}
                      </strong>
                    </li>
                  ))}
                </ul>
                <p className="font-semibold">
                  {t("unreimbursed")} ({batch.length}) ·{" "}
                  {formatCompanyExpenseAmount(total, "CNY", locale)}
                </p>
              </>
            )
          )}
          <p className="text-sm text-content-muted">
            {t(adding ? "creator" : "confirmer")} · {actor?.name}
          </p>
        </>
      )}
    </FormDialog>
  );
}
