"use client";
import type { CommissionAction } from "@/lib/wholesale-commission-state";

import { DashboardPagedRecords } from "@/components/dashboard/dashboard-paged-records";

import { DashboardDirectoryFilters } from "@/components/dashboard/dashboard-resource-filter-section";
import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import {
  Calculator,
  CircleDollarSign,
  Clock3,
  ListFilter,
  ReceiptText,
} from "lucide-react";
import {
  DashboardFilterField,
  DashboardListSection,
} from "@/components/dashboard/dashboard-section-panel";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { CommissionRuleSetting } from "@/lib/commission-settings";
import type {
  WholesaleCommission,
  WholesaleCustomer,
  WholesaleOrder,
  WholesaleProfile,
} from "@/lib/wholesale";
import { formatCurrency } from "./wholesale-display";
import { WholesaleEmptyState, WholesaleStatGrid } from "./wholesale-ui";
import { useWholesaleIncentiveViewModel } from "./use-wholesale-incentive-view-model";
import { WholesaleCommissionRecords } from "./wholesale-commission-records";
import { DuplicatePanel } from "./wholesale-duplicate-panel";
type WholesaleCommissionSectionProps = {
  canAdmin: boolean;
  commissionRuleSettings: CommissionRuleSetting[];
  commissions: WholesaleCommission[];
  customersById: Map<string, WholesaleCustomer>;
  onSettleCommission: (action: CommissionAction) => void;
  orders: WholesaleOrder[];
  pendingKey: string | null;
  profilesById: Map<string, WholesaleProfile>;
};
const ALL = "all";
export function WholesaleCommissionSection({
  canAdmin,
  commissionRuleSettings,
  commissions,
  customersById,
  onSettleCommission,
  orders,
  pendingKey,
  profilesById,
}: WholesaleCommissionSectionProps) {
  const boardText = useTranslations("WholesaleBusiness.commissionBoards");
  const duplicateText = useTranslations("DuplicateChecks.commissionForm");
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_commission_section",
  );
  const {
    hasDuplicates,
    duplicatesOnly,
    setDuplicatesOnly,
    incentiveSearch,
    setIncentiveSearch,
    month,
    months,
    setMonth,
    incentiveStatusFilter,
    setIncentiveStatusFilter,
    incentiveSalesFilter,
    setIncentiveSalesFilter,
    orderById,
    commissionDescription,
    filteredCommissions,
    paidCommission,
    reviewCommission,
    pendingCommission,
    salesAccounts,
    activeCount,
  } = useWholesaleIncentiveViewModel({
    commissions,
    customersById,
    orders,
    profilesById,
    commissionRuleSettings,
  });
  return (
    <div className="space-y-3">
      <DuplicatePanel mode="commission" />
      <DashboardListSection ariaLabel={uiText("attribute003")}>
        <DashboardDirectoryFilters
          activeCount={activeCount}
          hasOtherFilters={month !== ALL || duplicatesOnly}
          primaryFilter={
            <DashboardFilterField label={boardText("calculatedMonth")}>
              <Select
                aria-label={boardText("calculatedMonth")}
                value={month}
                onValueChange={setMonth}
                options={[
                  { label: boardText("allMonths"), value: ALL },
                  ...months.map((key) => ({ label: key, value: key })),
                ]}
              />
            </DashboardFilterField>
          }
          onReset={() => {
            setIncentiveSearch("");
            setIncentiveStatusFilter(ALL);
            setIncentiveSalesFilter(ALL);
            setMonth(ALL);
            setDuplicatesOnly(false);
          }}
          onSearch={setIncentiveSearch}
          search={incentiveSearch}
          searchLabel={uiText("attribute004")}
          placeholder={uiText("attribute005")}
        >
          <DashboardFilterField label={uiText("attribute006")}>
            <Select
              aria-label={uiText("attribute006")}
              onValueChange={setIncentiveSalesFilter}
              options={[
                {
                  label: (
                    <UiMessage id="components_dashboard_wholesale_wholesale_commission_section.text002" />
                  ),
                  value: ALL,
                },
                ...salesAccounts.map((account) => ({
                  label: account.label,
                  value: account.userId,
                })),
              ]}
              value={incentiveSalesFilter}
            />
          </DashboardFilterField>
          <DashboardFilterField label={uiText("attribute007")}>
            <Select
              aria-label={uiText("attribute007")}
              onValueChange={setIncentiveStatusFilter}
              options={[
                {
                  label: (
                    <UiMessage id="components_dashboard_wholesale_wholesale_commission_section.text003" />
                  ),
                  value: ALL,
                },
                ...(["waiting", "exempt", "review"] as const).map((value) => ({
                  value,
                  label: boardText(value),
                })),
                {
                  label: (
                    <UiMessage id="components_dashboard_wholesale_wholesale_commission_section.text004" />
                  ),
                  value: "pending",
                },
                {
                  label: (
                    <UiMessage id="components_dashboard_wholesale_wholesale_commission_section.text005" />
                  ),
                  value: "settled",
                },
                {
                  label: (
                    <UiMessage id="components_dashboard_wholesale_wholesale_commission_section.text006" />
                  ),
                  value: "cancelled",
                },
              ]}
              value={incentiveStatusFilter}
            />
          </DashboardFilterField>
        </DashboardDirectoryFilters>
        <div className="my-2 flex flex-wrap items-start justify-between gap-2">
          {commissionDescription ? (
            <details className="min-w-0 flex-auto basis-40 text-sm leading-6 text-content-muted">
              <summary className="min-h-10 cursor-pointer py-2 font-semibold text-primary">
                {boardText("rules")}
              </summary>
              {commissionDescription}
            </details>
          ) : (
            <p className="text-sm text-status-warning" role="status">
              {boardText("missingRule")}
            </p>
          )}
          {(hasDuplicates || duplicatesOnly) && (
            <Button
              type="button"
              size="compact"
              variant={duplicatesOnly ? "primary" : "outline"}
              aria-pressed={duplicatesOnly}
              onClick={() => setDuplicatesOnly((value) => !value)}
            >
              <ListFilter className="size-4" />
              {duplicateText("duplicatesOnly")}
            </Button>
          )}
        </div>
        {filteredCommissions.length > 0 && (
          <div className="mb-4 space-y-2">
            <WholesaleStatGrid
              className={
                month === ALL
                  ? "min-[1360px]:grid-cols-2"
                  : "xl:grid-cols-3 min-[1360px]:grid-cols-3"
              }
              stats={[
                {
                  icon: <Clock3 className="size-4" />,
                  label: boardText("incentivePending"),
                  tone: "warning",
                  value: formatCurrency(pendingCommission),
                },
                {
                  icon: <ReceiptText className="size-4" />,
                  label: boardText("reviewTotal"),
                  tone: "info",
                  value: formatCurrency(reviewCommission),
                },
                ...(month === ALL
                  ? []
                  : [
                      {
                        icon: <CircleDollarSign className="size-4" />,
                        label: boardText("paidTotal"),
                        tone: "success" as const,
                        value: formatCurrency(paidCommission),
                      },
                    ]),
              ]}
            />
            <p className="text-xs leading-5 text-content-muted">
              {month !== ALL && (
                <strong>
                  {boardText("calculatedMonth")} {month} ·{" "}
                </strong>
              )}
              {boardText("filtered")}{" "}
              {hasDuplicates && duplicateText("totalsNote")}
            </p>
          </div>
        )}

        {filteredCommissions.length === 0 ? (
          <WholesaleEmptyState
            description={uiText("attribute008")}
            icon={<Calculator className="size-5" />}
            title={uiText("attribute009")}
          />
        ) : (
          <DashboardPagedRecords
            items={filteredCommissions}
            queryKey={JSON.stringify([
              incentiveSearch,
              month,
              incentiveStatusFilter,
              incentiveSalesFilter,
              duplicatesOnly,
            ])}
          >
            {(pageRows) => (
              <>
                <WholesaleCommissionRecords
                  canAdmin={canAdmin}
                  commissions={pageRows}
                  customersById={customersById}
                  onSettleCommission={onSettleCommission}
                  orderById={orderById}
                  pendingKey={pendingKey}
                  profilesById={profilesById}
                />
              </>
            )}
          </DashboardPagedRecords>
        )}
      </DashboardListSection>
    </div>
  );
}
