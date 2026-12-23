"use client";

import { useId, useState, type ReactNode } from "react";
import { ChevronDown, CircleDollarSign, Percent, TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { WholesaleOrderFilters, WholesaleOrderPage } from "@/lib/wholesale-order-page";
import { formatCurrency, formatPercent } from "./wholesale-display";
import { WholesaleOrderAssessmentPanel } from "./wholesale-order-assessment-panel";
import { WholesaleStatGrid } from "./wholesale-ui";

/** 查询范围和命中笔数始终可见。换页或重新筛选时保留用户是否展开汇总的选择。 */
export function WholesaleOrderSummary({
  appliedFilters,
  children,
  page,
}: {
  appliedFilters: WholesaleOrderFilters;
  children?: ReactNode;
  page: WholesaleOrderPage | null;
}) {
  const t = useTranslations("WholesaleBusiness.ordersUi");
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  if (!page) return null;
  const { summary, canViewInternalFields } = page;

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="mr-auto flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 text-sm tabular-nums">
          <span className="font-semibold text-content-strong" aria-live="polite">
            {t("summary.matchCount", { count: page.totalCount })}
          </span>
          <span className="text-xs text-content-muted">
            {appliedFilters.searchMode === "exact_all_time"
              ? t("summary.allTime")
              : t("summary.dateRange", {
                  from: appliedFilters.orderedFromDate.replaceAll("-", "/"),
                  to: appliedFilters.orderedToDate.replaceAll("-", "/"),
                })}
          </span>
        </div>
        {canViewInternalFields ? (
          <Button
            aria-controls={panelId}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            size="compact"
            type="button"
            variant="ghost"
          >
            {t("summary.currentRange")}
            <ChevronDown className={expanded ? "size-4 rotate-180" : "size-4"} />
          </Button>
        ) : null}
        {children}
      </div>

      {/* 折叠不卸载评估，避免丢失正在接收的结果。客户视图不挂载内部统计与评估。 */}
      {canViewInternalFields ? (
        <div className="mt-3 space-y-3" hidden={!expanded} id={panelId}>
          {page.totalCount > 0 ? (
            <WholesaleStatGrid
              stats={[
                {
                  icon: <CircleDollarSign className="size-4" />,
                  label: t("summary.customerPaymentRmb"),
                  tone: "success",
                  value: formatCurrency(summary.customerPaymentRmbAmount),
                },
                {
                  icon: <TrendingUp className="size-4" />,
                  label: t("summary.grossProfit"),
                  tone: "success",
                  value: formatCurrency(summary.grossProfitAmount),
                },
                {
                  icon: <Percent className="size-4" />,
                  label: t("summary.averageMargin"),
                  tone: "warning",
                  value: formatPercent(summary.averageMargin, t("fallbacks.notGenerated")),
                },
                ...([
                  ["serviceFee", summary.serviceFeeAmount],
                  ["cnTaxFee", summary.cnTaxFeeAmount],
                  ["paymentProcessingFee", summary.paymentProcessingFeeAmount],
                ] as const).map(([key, amount]) => ({
                  icon: <CircleDollarSign className="size-4" />,
                  label: t(`fees.${key}`),
                  tone: "info" as const,
                  value: formatCurrency(amount),
                })),
              ]}
            />
          ) : null}
          <WholesaleOrderAssessmentPanel filters={appliedFilters} matchedOrderCount={page.totalCount} />
        </div>
      ) : null}
    </div>
  );
}
