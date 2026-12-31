"use client";

import { useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { useLocale } from "next-intl";
import { Button, InteractiveButton } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Input } from "@/components/ui/form-controls";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  creditLines,
  type CreditCustomer,
  type CreditData,
  type CreditLine,
} from "@/lib/credit-types";
import { getSupabaseClient } from "@/lib/supabase";
import { DashboardPaginationFooter } from "../dashboard-collection-section";
import { WholesalePanel } from "../wholesale/wholesale-ui";
import { creditText } from "./credit-copy";

type CreditAccountRow = Omit<CreditCustomer, "role"> &
  Pick<
    CreditData,
    "lines" | "limits" | "available" | "used" | "overdue" | "hold" | "over_limit" | "frozen"
  > & {
    customer_type: "registered_account";
    credit_eligible: true;
    applied: boolean;
  };

type DirectoryRow =
  | CreditAccountRow
  | (Pick<CreditCustomer, "id" | "name"> & {
      customer_type: "registered_account" | "sales_created";
      credit_eligible: false;
    });

function canUseCredit(row: DirectoryRow): row is CreditAccountRow {
  return row.customer_type === "registered_account" && row.credit_eligible === true;
}

const pageSize = 20;
const columns =
  "lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.9fr)_repeat(3,minmax(0,1fr))_1rem] lg:items-center lg:gap-4";

function Balance({ row, line }: { row: CreditAccountRow; line: CreditLine }) {
  const { money, t } = creditText(useLocale());
  const enabled = row.lines.includes(line);
  const stock = line === "stock";
  return (
    <span className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-sm lg:grid">
      <span className="text-xs text-content-muted lg:hidden">{t(line)}</span>
      <span className="grid text-right tabular-nums [overflow-wrap:anywhere] lg:text-left">
        <span className="font-semibold text-content-strong">
          {stock ? t("stockCap") : money(row.limits[line])}
        </span>
        <span className="text-xs leading-5 text-content-muted">
          {!enabled
            ? t("inactive")
            : stock
              ? [t("used"), money(row.used.stock)].join(" ")
              : [t("available"), money(row.available[line])].join(" ")}
        </span>
      </span>
    </span>
  );
}

function CustomerRow({ row, onSelect }: { row: DirectoryRow; onSelect: (id: string) => void }) {
  const { t } = creditText(useLocale());
  const category = (
    <span className="mb-1 flex flex-wrap justify-between gap-1 border-b border-border-subtle pb-2 text-xs text-content-muted lg:mb-0 lg:border-0 lg:pb-0">
      <span className="lg:hidden">{t("category")}</span>
      <span>{t(row.customer_type)}</span>
    </span>
  );
  if (!canUseCredit(row)) {
    return (
      <li
        data-testid={"credit-customer-" + row.id}
        className={columns + " grid min-w-0 gap-2 px-3 py-4"}
      >
        <span className="font-semibold text-content-strong [overflow-wrap:anywhere]">
          {row.name}
        </span>
        {category}
        <span className="text-sm text-content-muted lg:col-span-3">{t("registeredOnly")}</span>
      </li>
    );
  }
  const paused = row.frozen || row.hold || row.overdue || row.over_limit;
  return (
    <li className="min-w-0">
      <InteractiveButton
        type="button"
        data-testid={"credit-customer-" + row.id}
        className={
          columns + " grid w-full gap-2 rounded-xl px-3 py-4 text-left hover:bg-surface-inset"
        }
        onClick={() => onSelect(row.id)}
      >
        <span className="flex min-w-0 items-center justify-between gap-2">
          <span className="grid min-w-0 gap-1">
            <span className="font-semibold text-primary [overflow-wrap:anywhere]">{row.name}</span>
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-content-muted">
              {row.pending > 0 ? (
                <StatusBadge tone="warning">
                  {t("pending")} {row.pending}
                </StatusBadge>
              ) : (
                t(row.applied ? "applied" : "notApplied")
              )}
              {paused && <StatusBadge tone="danger">{t("restricted")}</StatusBadge>}
            </span>
          </span>
          <ChevronRight
            aria-hidden="true"
            className="size-4 shrink-0 text-content-subtle lg:hidden"
          />
        </span>
        {category}
        {creditLines.map((line) => (
          <Balance key={line} line={line} row={row} />
        ))}
        <ChevronRight aria-hidden="true" className="hidden size-4 text-content-subtle lg:block" />
      </InteractiveButton>
    </li>
  );
}

export function CreditDirectory({
  active,
  reload,
  onSelect,
}: {
  active: boolean;
  reload: number;
  onSelect: (id: string) => void;
}) {
  const { t } = creditText(useLocale());
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState(false);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{
    key: string;
    rows: DirectoryRow[];
    total: number;
    failed: boolean;
  }>();
  const offset = (page - 1) * pageSize;
  const key = JSON.stringify([search, applied, page, reload]);

  useEffect(() => {
    if (!active) return;
    let ignore = false;
    const timer = window.setTimeout(
      async () => {
        try {
          const { data, error } = await getSupabaseClient().rpc("credit_directory", {
            p_search: search.trim(),
            p_applied: applied,
            p_offset: offset,
            p_limit: pageSize,
          });
          if (ignore) return;
          if (error || !Array.isArray(data?.rows) || !Number.isInteger(data.total))
            throw new Error();
          if (page > 1 && data.total <= offset) {
            setPage(Math.max(1, Math.ceil(data.total / pageSize)));
            return;
          }
          const rows: DirectoryRow[] = data.rows;
          setResult({
            key,
            rows: applied ? rows.filter((row) => canUseCredit(row) && row.applied) : rows,
            total: data.total,
            failed: false,
          });
        } catch {
          if (!ignore) setResult({ key, rows: [], total: 0, failed: true });
        }
      },
      search ? 200 : 0,
    );
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [active, search, applied, key, offset, page]);

  if (!active) return null;
  const count = Math.ceil((result?.total ?? 0) / pageSize);
  return (
    <WholesalePanel title={t("directory")}>
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap gap-2">
            {[false, true].map((option) => (
              <Button
                key={String(option)}
                type="button"
                size="compact"
                aria-pressed={applied === option}
                variant={applied === option ? "primary" : "outline"}
                onClick={() => {
                  setApplied(option);
                  setPage(1);
                }}
              >
                {t(option ? "applied" : "allCustomers")}
              </Button>
            ))}
          </div>
          <Input
            className="min-w-0 sm:max-w-sm"
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
        {result?.key !== key ? (
          <p role="status">{t("loading")}</p>
        ) : result.failed ? (
          <FeedbackNotice tone="error">{t("failed")}</FeedbackNotice>
        ) : !result.rows.length ? (
          <p role="status" className="py-6 text-center text-sm text-content-muted">
            {t("noCustomers")}
          </p>
        ) : (
          <>
            <div>
              <div
                className={
                  columns +
                  " hidden rounded-xl bg-surface-inset px-3 py-3 text-xs font-semibold text-content-muted"
                }
              >
                <span>{t("customer")}</span>
                <span>{t("category")}</span>
                {creditLines.map((line) => (
                  <span key={line}>{t(line)}</span>
                ))}
              </div>
              <ul className="min-w-0 divide-y divide-border-subtle">
                {result.rows.map((row) => (
                  <CustomerRow key={row.id} row={row} onSelect={onSelect} />
                ))}
              </ul>
            </div>
            <DashboardPaginationFooter
              startIndex={offset + 1}
              endIndex={offset + result.rows.length}
              totalItems={result.total}
              page={page}
              pageCount={count}
              hasPreviousPage={page > 1}
              hasNextPage={page < count}
              onNextPage={() => setPage(page + 1)}
              onPreviousPage={() => setPage(page - 1)}
            />
          </>
        )}
      </div>
    </WholesalePanel>
  );
}
