import { ResponsiveDataView } from "@/components/ui/responsive-data-view";
import {
  CircleDollarSign,
  PackageCheck,
  Percent,
  TrendingUp,
} from "lucide-react";
import { useTranslations } from "next-intl";
import type { WholesaleOrderFilters, WholesaleOrderPageSummary } from "@/lib/wholesale-order-page";
import { formatCurrency, formatPercent } from "./wholesale-display";
import { WholesaleStatGrid } from "./wholesale-ui";
export function WholesaleOrderSummary({
  appliedFilters,
  canViewInternalFields,
  summary,
}: {
  appliedFilters: WholesaleOrderFilters;
  canViewInternalFields: boolean;
  summary: WholesaleOrderPageSummary;
}) {
  const t = useTranslations("WholesaleBusiness.ordersUi");
  const allTime = appliedFilters.searchMode === "exact_all_time";
  const stats = [
    {
      icon: <PackageCheck className="size-4" />,
      label: t("summary.orderCount"),
      tone: "info" as const,
      value: `${summary.orderCount}`,
    },
    ...(canViewInternalFields ? [{
      icon: <CircleDollarSign className="size-4" />,
      label: t("summary.customerPaymentRmb"),
      tone: "success" as const,
      value: formatCurrency(summary.customerPaymentRmbAmount),
    }] : []),
    ...(canViewInternalFields ? [
      ...([
        ["serviceFee", summary.serviceFeeAmount],
        ["cnTaxFee", summary.cnTaxFeeAmount],
        ["paymentProcessingFee", summary.paymentProcessingFeeAmount],
      ] as const).map(([key, amount]) => ({
        icon: <CircleDollarSign className="size-4" />, label: t(`fees.${key}`),
        tone: "info" as const, value: formatCurrency(amount),
      })), {
      icon: <TrendingUp className="size-4" />,
      label: t("summary.grossProfit"),
      tone: "success" as const,
      value: formatCurrency(summary.grossProfitAmount),
    },
    {
      icon: <Percent className="size-4" />,
      label: t("summary.averageMargin"),
      tone: "warning" as const,
      value: formatPercent(summary.averageMargin, t("fallbacks.notGenerated")),
    }] : []),
  ];
  return (
    <ResponsiveDataView
      desktop={<WholesaleStatGrid stats={stats} />}
      mobile={
        <details className="group rounded-control-large border border-border-subtle bg-surface-panel">
          <summary className="grid cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 px-4 py-3 text-sm font-semibold text-primary [&::-webkit-details-marker]:hidden">
            <span>{allTime ? t("summary.allTime") : t("summary.currentRange")}</span>
            <span className="whitespace-nowrap group-open:hidden">{t("summary.expand")}</span>
            <span className="hidden whitespace-nowrap group-open:block">{t("summary.collapse")}</span>
            {!allTime && (
              <span className="col-span-full text-xs font-medium tabular-nums text-content-muted">
                {t("summary.dateRange", {
                  from: appliedFilters.orderedFromDate.replaceAll("-", "/"),
                  to: appliedFilters.orderedToDate.replaceAll("-", "/"),
                })}
              </span>
            )}
          </summary>
          <div className="border-t border-border-subtle p-4">
            <WholesaleStatGrid stats={stats} />
          </div>
        </details>
      }
    />
  );
}
