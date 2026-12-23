"use client";

import { DashboardPagedRecords } from "@/components/dashboard/dashboard-paged-records";

import { Select } from "@/components/ui/select";

import { Filter } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DashboardFilterField,
  DashboardListSection,
} from "@/components/dashboard/dashboard-section-panel";
import { DashboardDirectoryFilters } from "@/components/dashboard/dashboard-resource-filter-section";
import { DashboardSectionHeader } from "@/components/dashboard/dashboard-section-header";
import { EmptyState } from "@/components/dashboard/dashboard-shared-ui";
import type {
  BusinessVipMembershipAction,
  BusinessVipPageData,
  BusinessVipRow,
} from "@/lib/business-vip-management";
import type { Locale } from "@/lib/locale";

import {
  BUSINESS_VIP_STATUS_FILTERS,
  type BusinessVipStatusFilter,
} from "./business-vip-display";
import { BusinessVipWholesaleCustomerList } from "./business-vip-wholesale-list";
import { BusinessVipWholesaleRecordTable } from "./business-vip-wholesale-records";

export function BusinessVipHeaderSection({
  data,
  summary,
}: {
  data: BusinessVipPageData;
  summary: { activeCount: number; pendingCount: number; totalCount: number };
}) {
  const t = useTranslations("BusinessVip");
  return (
    <DashboardSectionHeader
      meta={
        <>
          <span>{t(`business.${data.business}`)}</span>
          <span aria-live="polite" className="flex flex-wrap gap-x-4">
            <span>{t("summary.total")} <strong className="text-content-strong">{summary.totalCount}</strong></span>
            <span>{t("summary.active")} <strong className="text-content-strong">{summary.activeCount}</strong></span>
          </span>
        </>
      }
      presentation="work"
      title={t("header.title")}
    />
  );
}

export function BusinessVipFiltersSection({
  onSearchTextChange,
  onStatusFilterChange,
  searchText,
  statusFilter,
}: {
  onSearchTextChange: (value: string) => void;
  onStatusFilterChange: (value: BusinessVipStatusFilter) => void;
  searchText: string;
  statusFilter: BusinessVipStatusFilter;
}) {
  const t = useTranslations("BusinessVip");

  return (
    <DashboardDirectoryFilters
      activeCount={statusFilter === "all" ? 0 : 1}
      onReset={() => {
        onSearchTextChange("");
        onStatusFilterChange("all");
      }}
      onSearch={onSearchTextChange}
      placeholder={t("filters.searchPlaceholder")}
      search={searchText}
      searchLabel={t("filters.search")}
    >
      <DashboardFilterField label={t("filters.status")}>
        <Select
          onValueChange={onStatusFilterChange}
          options={BUSINESS_VIP_STATUS_FILTERS.map((filter) => ({
            label: t(`filters.statusOptions.${filter}`),
            value: filter,
          }))}
          value={statusFilter}
        />
      </DashboardFilterField>
    </DashboardDirectoryFilters>
  );
}

export function BusinessVipDirectorySection({
  paginationKey,
  canAdmin,
  canRequest,
  filteredRows,
  locale,
  onOpenWholesaleAction,
  onOpenWholesaleRecords,
  pendingActionKey,
}: {
  paginationKey: string;
  canAdmin: boolean;
  canRequest: boolean;
  filteredRows: BusinessVipRow[];
  locale: Locale;
  onOpenWholesaleAction: (
    row: BusinessVipRow,
    action: BusinessVipMembershipAction,
  ) => void;
  onOpenWholesaleRecords: (row: BusinessVipRow) => void;
  pendingActionKey: string | null;
}) {
  const t = useTranslations("BusinessVip");

  return (
    <>
      <DashboardListSection
        title={t("directory.wholesaleTitle")}
      >
        {filteredRows.length === 0 ? (
          <EmptyState
            description={t("directory.emptyDescription")}
            icon={<Filter className="size-5" />}
            title={t("directory.emptyTitle")}
          />
        ) : (
          <DashboardPagedRecords items={filteredRows}
            queryKey={paginationKey}>
            {(pageRows) => (
              <>
              <BusinessVipWholesaleCustomerList
                canManage={canAdmin || canRequest}
                locale={locale}
                onOpenAction={onOpenWholesaleAction}
                onOpenRecords={onOpenWholesaleRecords}
                pendingActionKey={pendingActionKey}
                rows={pageRows}
              />
              </>
            )}
          </DashboardPagedRecords>
        )}
      </DashboardListSection>
      <DashboardListSection
        title={t("operationRecords.title")}
      >
        <BusinessVipWholesaleRecordTable
          locale={locale}
          rows={filteredRows}
          paginationKey={paginationKey}
        />
      </DashboardListSection>
    </>
  );
}
