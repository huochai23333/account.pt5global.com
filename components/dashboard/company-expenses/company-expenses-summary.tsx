"use client";

import { useTranslations } from "next-intl";
import { WalletCards } from "lucide-react";

import { MetricCard, MetricGrid } from "@/components/ui/data-display";
import type { CompanyExpenseRow } from "@/lib/company-expenses";
import {
  formatCompanyExpenseAmount,
  getCompanyExpenseSummaries,
} from "./company-expenses-display";

/** 选择费用月份或报销周期后才展示支出合计。待报销是未结事项，跨月仍需显示。 */
export function CompanyExpensesSummarySection({
  expenses,
  hasDateRange,
  locale,
}: {
  expenses: CompanyExpenseRow[];
  hasDateRange: boolean;
  locale: string;
}) {
  const t = useTranslations("CompanyExpenses.claims");
  const summaries = getCompanyExpenseSummaries(
    hasDateRange
      ? expenses
      : expenses.filter((row) => row.claim?.status === "unreimbursed"),
  );
  if (!summaries.length) return null;

  const fields = hasDateRange
    ? (["total", "regular", "reimbursed", "unreimbursed"] as const)
    : (["unreimbursed"] as const);

  return (
    <MetricGrid layout="summary-strip">
      {summaries.flatMap((summary) =>
        fields.map((key) => (
          <MetricCard
            className="[&>div:last-child]:whitespace-normal [&>div:last-child]:[overflow-wrap:anywhere]"
            description={summary.currencyCode}
            icon={<WalletCards className="size-4" />}
            key={summary.currencyCode + key}
            label={t(key)}
            presentation="compact"
            tone={
              key === "unreimbursed" && summary.unreimbursed > 0
                ? "warning"
                : "info"
            }
            value={formatCompanyExpenseAmount(
              key === "total" ? summary.amount : summary[key],
              summary.currencyCode,
              locale,
            )}
          />
        )),
      )}
    </MetricGrid>
  );
}
