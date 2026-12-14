"use client";

import { useTranslations } from "next-intl";
import { WalletCards } from "lucide-react";

import { MetricCard, MetricGrid } from "@/components/ui/data-display";
import { Surface } from "@/components/ui/surface";
import type { CompanyExpenseRow } from "@/lib/company-expenses";
import {
  formatCompanyExpenseAmount,
  getCompanyExpenseSummaries,
} from "./company-expenses-display";

/** 汇总卡只根据当前筛选结果计算展示值，不读取数据也不修改业务状态。 */
export function CompanyExpensesSummarySection({
  copy,
  expenses,
  locale,
}: {
  copy: { count: (count: number) => string; empty: string; title: string };
  expenses: CompanyExpenseRow[];
  locale: string;
}) {
  const t = useTranslations("CompanyExpenses.claims");
  const summaries = getCompanyExpenseSummaries(expenses);

  return (
    <MetricGrid layout="summary-strip">
      {summaries.length === 0 ? (
        <Surface
          as="div"
          className="text-sm leading-7 text-content-muted"
          padding="regular"
          variant="inset"
        >
          {copy.empty}
        </Surface>
      ) : (
        summaries.flatMap((summary) =>
          (["total", "regular", "reimbursed", "unreimbursed"] as const).map(
            (key) => (
              <MetricCard
                description={summary.currencyCode}
                icon={<WalletCards className="size-4" />}
                key={summary.currencyCode + key}
                label={t(key)}
                presentation="compact"
                value={formatCompanyExpenseAmount(
                  key === "total" ? summary.amount : summary[key],
                  summary.currencyCode,
                  locale,
                )}
              />
            ),
          ),
        )
      )}
    </MetricGrid>
  );
}
