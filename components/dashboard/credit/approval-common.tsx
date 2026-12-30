"use client";

import { useRef, useState, type ReactNode } from "react";

import { useLocale } from "next-intl";

import { DashboardPaginationFooter } from "@/components/dashboard/dashboard-collection-section";
import { EmptyState } from "@/components/dashboard/dashboard-feedback";
import { DashboardSearchInput } from "@/components/dashboard/dashboard-section-panel";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { CreditPanelProps } from "@/lib/credit-types";

import { approvalCopy } from "./approval-copy";

const PAGE_SIZE = 10;

export function CreditList<Item extends { id: string; status: string; order_number: string }>({
  items,
  statuses,
  renderItem,
  icon,
  title,
  description,
}: {
  items: Item[];
  statuses?: Record<string, string>;
  renderItem: (item: Item) => ReactNode;
  icon: ReactNode;
  title: string;
  description: string;
}) {
  const t = approvalCopy(useLocale());
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [requestedPage, setPage] = useState(1);

  if (!items.length) return <EmptyState icon={icon} title={title} description={description} />;

  const query = search.trim().toLowerCase();
  const filtered = items.filter(
    (item) =>
      (filter === "all" || item.status === filter) && item.order_number.toLowerCase().includes(query),
  );
  const pageCount = Math.ceil(filtered.length / PAGE_SIZE);
  const page = Math.min(requestedPage, pageCount || 1);
  const start = (page - 1) * PAGE_SIZE;
  const end = Math.min(start + PAGE_SIZE, filtered.length);

  return (
    <div className="grid min-w-0 gap-3">
      <div className={statuses ? "grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_14rem]" : "min-w-0"}>
        <DashboardSearchInput
          ariaLabel={t.search}
          placeholder={t.search}
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
        {statuses && (
          <Select
            aria-label={t.status}
            controlSize="compact"
            options={Object.entries({ all: t.all, ...statuses }).map(([value, label]) => ({
              value,
              label,
            }))}
            value={filter}
            onValueChange={(value) => {
              setFilter(value);
              setPage(1);
            }}
          />
        )}
      </div>
      {filtered.length ? (
        <>
          <ul className="min-w-0 divide-y divide-border-subtle">
            {filtered.slice(start, end).map((item) => (
              <li key={item.id} className="min-w-0 py-4">
                {renderItem(item)}
              </li>
            ))}
          </ul>
          <DashboardPaginationFooter
            startIndex={start + 1}
            endIndex={end}
            totalItems={filtered.length}
            page={page}
            pageCount={pageCount}
            hasPreviousPage={page > 1}
            hasNextPage={page < pageCount}
            onNextPage={() => setPage(page + 1)}
            onPreviousPage={() => setPage(page - 1)}
          />
        </>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-3 py-8 text-sm text-content-muted">
          {t.noMatches}
          <Button
            type="button"
            variant="outline"
            size="compact"
            onClick={() => {
              setFilter("all");
              setSearch("");
              setPage(1);
            }}
          >
            {t.reset}
          </Button>
        </div>
      )}
    </div>
  );
}

export function CreditValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <dt className="text-xs text-content-muted">{label}</dt>
      <dd className="text-sm font-semibold text-content-strong tabular-nums [overflow-wrap:anywhere]">
        {value}
      </dd>
    </div>
  );
}

// Team scope follows this order's salesperson, who may differ from the customer's current assignee.
export function hasReviewerRole({ role }: CreditPanelProps["data"]) {
  return role === "manager" || role === "finance" || role === "administrator";
}

export function validMoney(text: string, max: number) {
  return /^(?:\d+|\d*\.\d{1,2})$/.test(text) && Number(text) <= max;
}

export function useCreditAction({ run, busy, error }: CreditPanelProps, close: () => void) {
  const t = approvalCopy(useLocale());
  const lock = useRef(false);
  const [pending, setPending] = useState("");
  const [failed, setFailed] = useState(false);

  async function submit(action: string, payload: Record<string, unknown>) {
    if (busy || lock.current) return;
    lock.current = true;
    setPending(action);
    setFailed(false);
    try {
      if (await run(action, payload)) close();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setPending("");
    }
  }

  return {
    submit,
    pending,
    disabled: busy || Boolean(pending),
    message: failed ? error || t.failure : null,
    onOpenChange: (open: boolean) => {
      if (!open && !busy && !lock.current) close();
    },
  };
}
