"use client";

import { DashboardPagedRecords } from "@/components/dashboard/dashboard-paged-records";

import { ResponsiveDataView } from "@/components/ui/responsive-data-view";

import { DashboardDirectoryFilters } from "@/components/dashboard/dashboard-resource-filter-section";
import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import {
  Calculator,
  CalendarRange,
  CircleDollarSign,
  PackageCheck,
} from "lucide-react";
import {
  DashboardFilterField,
  DashboardListSection,
  DashboardTableFrame,
} from "@/components/dashboard/dashboard-section-panel";
import { Select } from "@/components/ui/select";
import type { WholesaleCustomer } from "@/lib/wholesale";
import type { WholesaleReferralCommissionRow } from "@/lib/wholesale-referral-commissions";
import {
  formatCurrency,
  formatNumber,
  getCustomerName,
} from "./wholesale-display";
import {
  WholesaleEmptyState,
  WholesaleStatGrid,
  WholesaleTd,
  WholesaleTh,
} from "./wholesale-ui";
import { useWholesaleReferralCommissionViewModel } from "./use-wholesale-referral-commission-view-model";

const ALL = "all";
export function WholesaleReferralCommissionSection({
  customerChoices,
  customersById,
  referralRows,
}: {
  customerChoices: readonly WholesaleCustomer[];
  customersById: Map<string, WholesaleCustomer>;
  referralRows: WholesaleReferralCommissionRow[];
}) {
  const boardText = useTranslations("WholesaleBusiness.commissionBoards");
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_referral_commission_section",
  );
  const commissionText = useTranslations("Commission.settings");
  const {
    search,
    setSearch,
    customerFilter,
    setCustomerFilter,
    month,
    setMonth,
    months,
    filteredRows,
    totals,
    activeCount,
  } = useWholesaleReferralCommissionViewModel(customersById, referralRows, customerChoices);
  return (
    <DashboardListSection
      ariaLabel={uiText("attribute004")}
      bodyClassName="space-y-4"
    >
      <DashboardDirectoryFilters
        activeCount={activeCount}
        hasOtherFilters={month !== ALL}
        primaryFilter={
          <DashboardFilterField label={boardText("referralMonth")}>
            <Select
              aria-label={boardText("referralMonth")}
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
          setSearch("");
          setCustomerFilter(ALL);
          setMonth(ALL);
        }}
        onSearch={setSearch}
        search={search}
        searchLabel={uiText("attribute005")}
        placeholder={uiText("attribute006")}
      >
        <DashboardFilterField label={uiText("attribute007")}>
          <Select
            aria-label={uiText("attribute007")}
            onValueChange={setCustomerFilter}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text002" />
                ),
                value: ALL,
              },
              ...customerChoices.map((customer) => ({
                label: customer.unique_name,
                value: customer.id,
              })),
            ]}
            value={customerFilter}
          />
        </DashboardFilterField>
      </DashboardDirectoryFilters>
      {totals && (
        <div className="mb-4 space-y-2">
          <WholesaleStatGrid
            className="xl:grid-cols-3 min-[1360px]:grid-cols-3"
            stats={[
              {
                icon: <CircleDollarSign className="size-4" />,
                label: boardText("referralTotal"),
                tone: totals.amount === null ? "warning" : "success",
                value:
                  totals.amount === null
                    ? commissionText("calculationUnavailable")
                    : formatCurrency(totals.amount),
              },
              {
                icon: <CalendarRange className="size-4" />,
                label: boardText("monthlyRecords"),
                value: `${filteredRows.length}`,
              },
              {
                icon: <PackageCheck className="size-4" />,
                label: boardText("waybills"),
                value: `${totals.waybills}`,
              },
            ]}
          />
          <p className="text-xs leading-5 text-content-muted">
            <strong>
              {boardText("referralMonth")} {month} ·{" "}
            </strong>
            {boardText("filtered")}
          </p>
        </div>
      )}
      <DashboardPagedRecords
        items={filteredRows}
        queryKey={JSON.stringify([search, customerFilter, month])}
      >
        {(pageRows) => (
          <>
            {filteredRows.length === 0 ? (
              <WholesaleEmptyState
                description={uiText("attribute008")}
                icon={<Calculator className="size-5" />}
                title={uiText("attribute009")}
              />
            ) : (
              <>
                <ResponsiveDataView
                  desktop={
                    <>
                      <DashboardTableFrame>
                        <table className="w-full table-fixed border-collapse text-left text-sm">
                          <colgroup>
                            <col className="w-[20%]" />
                            <col className="w-[20%]" />
                            <col className="w-[12%]" />
                            <col className="w-[28%]" />
                            <col className="w-[20%]" />
                          </colgroup>
                          <thead>
                            <tr>
                              <WholesaleTh className="whitespace-normal">
                                <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text003" />
                              </WholesaleTh>
                              <WholesaleTh className="whitespace-normal">
                                <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text004" />
                              </WholesaleTh>
                              <WholesaleTh className="whitespace-normal">
                                <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text005" />
                              </WholesaleTh>
                              <WholesaleTh className="whitespace-normal">
                                <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text006" />
                              </WholesaleTh>
                              <WholesaleTh className="whitespace-normal">
                                <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text007" />
                              </WholesaleTh>
                            </tr>
                          </thead>
                          <tbody>
                            {pageRows.map((row) => (
                              <tr
                                key={`${row.referrerCustomerId}-${row.referredCustomerId}-${row.monthKey}`}
                              >
                                <WholesaleTd className="whitespace-normal">
                                  {getCustomerName(
                                    customersById,
                                    row.referrerCustomerId,
                                  )}
                                </WholesaleTd>
                                <WholesaleTd className="whitespace-normal">
                                  {getCustomerName(
                                    customersById,
                                    row.referredCustomerId,
                                  )}
                                </WholesaleTd>
                                <WholesaleTd className="whitespace-normal">
                                  {row.monthKey}
                                </WholesaleTd>
                                <WholesaleTd className="whitespace-normal">
                                  <ReferralCommissionBreakdown row={row} />
                                </WholesaleTd>
                                <WholesaleTd className="whitespace-normal">
                                  {row.amount === null
                                    ? commissionText("calculationUnavailable")
                                    : formatCurrency(row.amount)}
                                </WholesaleTd>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </DashboardTableFrame>
                    </>
                  }
                  mobile={
                    <>
                      {pageRows.map((row) => (
                        <div
                          className="rounded-sm border border-border-subtle bg-surface-interactive p-4"
                          key={`${row.referrerCustomerId}-${row.referredCustomerId}-${row.monthKey}`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <p className="break-words font-semibold text-content-strong">
                                {getCustomerName(
                                  customersById,
                                  row.referrerCustomerId,
                                )}
                              </p>
                              <p className="mt-1 break-words text-sm text-content-muted">
                                <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text008" />
                                {getCustomerName(
                                  customersById,
                                  row.referredCustomerId,
                                )}
                              </p>
                              <p className="mt-1 text-xs text-content-muted">
                                {row.monthKey}
                              </p>
                            </div>
                            <p className="shrink-0 text-sm font-semibold text-primary">
                              {row.amount === null
                                ? commissionText("calculationUnavailable")
                                : formatCurrency(row.amount)}
                            </p>
                          </div>
                          <div className="mt-3">
                            <ReferralCommissionBreakdown row={row} />
                          </div>
                        </div>
                      ))}
                    </>
                  }
                />
              </>
            )}
          </>
        )}
      </DashboardPagedRecords>
    </DashboardListSection>
  );
}
function ReferralCommissionBreakdown({
  row,
}: {
  row: WholesaleReferralCommissionRow;
}) {
  const t = useTranslations("Commission.settings");
  return (
    <div className="grid gap-1 text-xs leading-5 text-content-muted">
      <p>
        <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text009" />
        {formatCurrency(row.monthlyOrderAmountRmb)}
        <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text010" />{" "}
        {formatCurrency(row.amountCommissionRmb)}
      </p>
      <p>
        <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text011" />
        {formatNumber(row.waybillCount)}
        <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text012" />{" "}
        {row.waybillBonusUsd === null
          ? t("calculationUnavailable")
          : formatCurrency(row.waybillBonusUsd, "USD")}
        {(row.waybillBonusUsd ?? 0) > 0
          ? ` / ${row.waybillBonusRmb === null ? t("calculationUnavailable") : formatCurrency(row.waybillBonusRmb)}`
          : ""}
      </p>
      {row.rateMissing ? (
        <p className="text-status-warning">{t("missingExchangeRate")}</p>
      ) : null}
      {row.parameterMissing ? (
        <p className="text-status-warning">{t("missingParameterVersion")}</p>
      ) : null}
      <p className="break-words [overflow-wrap:anywhere]">
        <UiMessage id="components_dashboard_wholesale_wholesale_referral_commission_section.text013" />
        {row.orderNumbers.length > 0 ? row.orderNumbers.join("、") : "暂无"}
      </p>
    </div>
  );
}
