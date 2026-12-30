"use client";

import { DashboardPagedRecords } from "@/components/dashboard/dashboard-paged-records";

import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition } from "react";
import { Plus, RefreshCcw, ReceiptText } from "lucide-react";
import {
  DashboardFilterField,
  DashboardListSection,
  DashboardSearchInput,
} from "@/components/dashboard/dashboard-section-panel";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import type {
  WholesaleCustomer,
  WholesaleOrder,
  WholesaleOrderSettlement,
  WholesaleProfile,
} from "@/lib/wholesale";
import type {
  WholesaleSettlementRelease,
  WholesaleSettlementReleaseAllocation,
} from "@/lib/wholesale-settlement-releases";
import type {
  MonthlySettlementAllocatedUsdSummary,
  MonthlySettlementUnallocatedSummary,
} from "@/lib/wholesale-settlement-release-summary";
import type { SettlementReleaseClearSubmission } from "@/lib/wholesale-settlement-release-clear";
import { normalizeSearchText } from "@/lib/value-normalizers";
import { useDuplicateChecks } from "./use-duplicate-checks";
import { DuplicatePanel } from "./wholesale-duplicate-panel";
import { WholesaleSettlementReleaseAllocationDialog } from "./wholesale-settlement-release-allocation-dialog";
import { WholesaleSettlementReleaseCreateDialog } from "./wholesale-settlement-release-dialogs";
import {
  getSettlementReleaseSearchText,
  indexSettlementReleaseRows,
  WHOLESALE_SETTLEMENT_RELEASE_STATUSES,
} from "./wholesale-settlement-release-display";
import { WholesaleSettlementReleaseTable } from "./wholesale-settlement-release-table";
import { WholesaleSettlementReleaseSummary } from "./wholesale-settlement-release-summary";
import type { SettlementReleaseAllocationSubmission } from "./use-wholesale-settlement-release-actions";
import type { SettlementReleasePublicationActions } from "./use-wholesale-settlement-release-publication";
import {
  WholesaleEmptyState,
  WholesalePageShell,
} from "./wholesale-ui";
type WholesaleSettlementReleaseSectionProps = {
  allocations: WholesaleSettlementReleaseAllocation[];
  canAllocate: boolean;
  canPublish: boolean;
  customers: WholesaleCustomer[];
  onCancelRelease: (releaseId: string) => Promise<boolean>;
  onClearAllocations: (
    submission: SettlementReleaseClearSubmission,
    onError: (message: string) => void,
  ) => Promise<boolean>;
  publication: SettlementReleasePublicationActions;
  onSaveAllocations: (
    submission: SettlementReleaseAllocationSubmission,
  ) => Promise<boolean>;
  monthlyAllocatedUsd: MonthlySettlementAllocatedUsdSummary | null;
  monthlyUnallocated: MonthlySettlementUnallocatedSummary;
  orderSettlements: WholesaleOrderSettlement[];
  orders: WholesaleOrder[];
  pendingKey: string | null;
  profiles: WholesaleProfile[];
  releases: WholesaleSettlementRelease[];
};
const ALL = "all";
const REVIEW = "direct_review";
const FALLBACK_CURRENCIES = ["USD", "CNY", "EUR", "JPY", "AUD"];
export function WholesaleSettlementReleaseSection({
  allocations,
  canAllocate,
  canPublish,
  customers,
  onCancelRelease,
  onClearAllocations,
  publication,
  onSaveAllocations,
  monthlyAllocatedUsd,
  monthlyUnallocated,
  orderSettlements,
  orders,
  pendingKey,
  profiles,
  releases,
}: WholesaleSettlementReleaseSectionProps) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_settlement_release_section",
  );
  const tableText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_settlement_release_table",
  );
  const t = useTranslations("DuplicateChecks.releaseForm");
  const { report } = useDuplicateChecks();
  const directNumbers = useMemo(() => {
    const index = new Map<string, string[]>();
    for (const { release, order } of report.receipts) {
      const numbers = index.get(release.id) ?? [];
      numbers.push(order.order_number);
      index.set(release.id, numbers);
    }
    return index;
  }, [report.receipts]);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const refreshOrders = () => startRefresh(() => router.refresh());
  const [selection, setSelection] = useState<{
    release: WholesaleSettlementRelease;
    adjust: boolean;
  } | null>(null);
  const selectedAllocationRelease = selection?.release;
  const currentRelease = releases.find((item) => item.id === selectedAllocationRelease?.id);
  const [searchText, setSearchText] = useState("");
  const [searchAllFields, setSearchAllFields] = useState(false);
  function changeSearch(value: string, allFields = false) {
    setSearchText(value);
    setSearchAllFields(allFields);
  }
  const [statusFilter, setStatusFilter] = useState(ALL);
  const [receivedFrom, setReceivedFrom] = useState("");
  const [receivedTo, setReceivedTo] = useState("");
  const invalidRange = Boolean(receivedFrom && receivedTo && receivedFrom > receivedTo);
  const rangeErrorId = useId();
  function clearReceivedRange() {
    setReceivedFrom("");
    setReceivedTo("");
  }
  const {
    allocationsByReleaseId, customersById, ordersById, profilesById, salesReps,
  } = useMemo(
    () => indexSettlementReleaseRows({ allocations, customers, orders, profiles, releases }),
    [allocations, customers, orders, profiles, releases],
  );
  const searchValue = normalizeSearchText(searchText);
  const matchesRepName = salesReps.names.has(searchValue);
  const salesRepOnly = matchesRepName && !searchAllFields;
  const currencyOptions = useMemo(() => {
    const values = new Set([
      ...FALLBACK_CURRENCIES,
      ...orders.map((order) => order.customer_payment_currency),
      ...releases.map((release) => release.release_currency),
    ]);
    return Array.from(values).filter(Boolean).sort();
  }, [orders, releases]);
  const filteredReleases = useMemo(() => {
    return releases.filter((release) => {
      // 收款日与日历控件都是 YYYY-MM-DD，直接比较即可包含首尾两天，避免时区偏移。
      if (receivedFrom && release.received_on < receivedFrom) return false;
      if (receivedTo && release.received_on > receivedTo) return false;
      if (statusFilter === REVIEW) {
        if (!directNumbers.has(release.id)) return false;
      } else if (statusFilter !== ALL && release.status !== statusFilter) return false;
      if (!searchValue) return true;
      const salesRep = normalizeSearchText(salesReps.byRelease.get(release.id));
      // 完整姓名优先查名下客户，避免把替别人处理的收款算进来。仍可切换为全字段搜索。
      if (salesRepOnly) return salesRep === searchValue;
      if (salesRep.includes(searchValue)) return true;
      if (directNumbers.get(release.id)?.some((number) => normalizeSearchText(number).includes(searchValue))) return true;
      return normalizeSearchText(
        getSettlementReleaseSearchText({
          allocationsByReleaseId,
          ordersById,
          profilesById,
          release,
          statusLabel: tableText(`status.${release.status}`),
        }),
      ).includes(searchValue);
    });
  }, [
    allocationsByReleaseId,
    directNumbers,
    ordersById,
    profilesById,
    receivedFrom,
    receivedTo,
    releases,
    salesRepOnly,
    salesReps,
    searchValue,
    statusFilter,
    tableText,
  ]);
  const hasActiveFilters = searchText || receivedFrom || receivedTo || statusFilter !== ALL;
  return (
    <WholesalePageShell
      actions={
        canPublish ? (
          <Button
            variant="primary"
            size="default"
            onClick={() => {
              setCreateDialogOpen(true);
              refreshOrders();
            }}
            type="button"
          >
            <Plus className="size-4" />
            <UiMessage id="components_dashboard_wholesale_wholesale_settlement_release_section.text001" />
          </Button>
        ) : null
      }
      meta={uiText("summaryScope")}
      title={uiText("attribute003")}
    >
      <DuplicatePanel mode="receipts" onInspect={(number) => {
        // 待核对提醒覆盖全部收款，跳转时不能被前一次日期范围挡住。
        clearReceivedRange();
        setStatusFilter(REVIEW);
        changeSearch(number, true);
      }} />
      <WholesaleSettlementReleaseSummary
        allocations={allocations}
        monthlyAllocatedUsd={monthlyAllocatedUsd}
        monthlyUnallocated={monthlyUnallocated}
        releases={releases}
      />

      <DashboardListSection ariaLabel={uiText("attribute004")}>
        <div className="mb-4 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 md:grid-cols-[minmax(0,1fr)_14rem_auto]">
          <DashboardSearchInput
            ariaLabel={uiText("attribute006")}
            className="max-md:col-span-2"
            onChange={changeSearch}
            placeholder={uiText("attribute007")}
            value={searchText}
          />
          <Select
            aria-label={uiText("attribute008")}
            controlSize="compact"
            onValueChange={setStatusFilter}
            options={[
              { label: uiText("text003"), value: ALL },
              { label: t("filter"), value: REVIEW },
              ...WHOLESALE_SETTLEMENT_RELEASE_STATUSES.map((status) => ({
                label: tableText(`status.${status}`),
                value: status,
              })),
            ]}
            value={statusFilter}
          />
          <Button
            size="compact"
            disabled={!hasActiveFilters}
            onClick={() => {
              changeSearch("");
              setStatusFilter(ALL);
              clearReceivedRange();
            }}
            type="button"
            variant="outline"
          >
            <RefreshCcw className="size-4" />
            {uiText("text002")}
          </Button>
          <div className="col-span-full grid min-w-0 gap-3 sm:grid-cols-2">
            <DashboardFilterField label={uiText("receivedFrom")}>
              <DatePicker
                aria-describedby={invalidRange ? rangeErrorId : undefined}
                aria-invalid={invalidRange}
                controlSize="compact"
                data-testid="settlement-received-from"
                onValueChange={setReceivedFrom}
                value={receivedFrom}
              />
            </DashboardFilterField>
            <DashboardFilterField label={uiText("receivedTo")}>
              <DatePicker
                aria-describedby={invalidRange ? rangeErrorId : undefined}
                aria-invalid={invalidRange}
                controlSize="compact"
                data-testid="settlement-received-to"
                onValueChange={setReceivedTo}
                value={receivedTo}
              />
            </DashboardFilterField>
          </div>
          {invalidRange ? (
            <p className="col-span-full text-sm text-status-danger" id={rangeErrorId} role="alert">
              {uiText("invalidReceivedRange")}
            </p>
          ) : hasActiveFilters && (
            <div className="col-span-full flex flex-wrap items-center gap-x-2 text-xs text-content-muted">
              <span aria-live="polite">
                {salesRepOnly && uiText("salesRepScope")}
                {uiText("listCount", { count: filteredReleases.length, total: releases.length })}
              </span>
              {matchesRepName && (
                <Button
                  onClick={() => setSearchAllFields(!searchAllFields)}
                  size="compact"
                  type="button"
                  variant="link"
                >
                  {uiText(salesRepOnly ? "allFields" : "salesRepOnly")}
                </Button>
              )}
            </div>
          )}
        </div>

        {!invalidRange && <DashboardPagedRecords items={filteredReleases}
          queryKey={JSON.stringify([searchText, salesRepOnly, statusFilter, receivedFrom, receivedTo])}>
          {(pageRows) => (
            <>
            {filteredReleases.length > 0 ? (
              <WholesaleSettlementReleaseTable
                allocationsByReleaseId={allocationsByReleaseId}
                canAllocate={canAllocate}
                canPublish={canPublish}
                customersById={customersById}
                onCancelRelease={onCancelRelease}
                onOpenAllocation={(release, adjust) => {
                  setSelection({ release, adjust });
                  // 其他标签页可能刚建单。刷新服务端列表，保留弹窗内的搜索和输入。
                  refreshOrders();
                }}
                ordersById={ordersById}
                pendingKey={pendingKey}
                profilesById={profilesById}
                releases={pageRows}
                salesRepByRelease={salesReps.byRelease}
              />
            ) : (
              <WholesaleEmptyState
                description={uiText("attribute009")}
                icon={<ReceiptText className="size-6" />}
                title={uiText("attribute010")}
              />
            )}
            </>
          )}
        </DashboardPagedRecords>}
      </DashboardListSection>

      {createDialogOpen ? (
        <WholesaleSettlementReleaseCreateDialog
          currencyOptions={currencyOptions}
          customers={customers}
          profilesById={profilesById}
          publication={publication}
          onOpenChange={setCreateDialogOpen}
          pending={refreshing || pendingKey === "settlement-release:create"}
        />
      ) : null}

      {selection && selectedAllocationRelease ? (
        <WholesaleSettlementReleaseAllocationDialog
          adjust={selection.adjust}
          refreshing={refreshing}
          onRefreshOrders={refreshOrders}
          stale={currentRelease?.allocation_revision !== selectedAllocationRelease.allocation_revision ||
            currentRelease?.status !== selectedAllocationRelease.status}
          allocations={allocations}
          customers={customers}
          profilesById={profilesById}
          onClearAllocations={onClearAllocations}
          onOpenChange={(open) => {
            if (!open) setSelection(null);
          }}
          onSaveAllocations={onSaveAllocations}
          orderSettlements={orderSettlements}
          orders={orders}
          pendingAction={
            pendingKey ===
            `settlement-release:allocate:${selectedAllocationRelease.id}`
              ? "save"
              : pendingKey ===
                  `settlement-release:clear:${selectedAllocationRelease.id}`
                ? "clear"
                : null
          }
          release={selectedAllocationRelease}
        />
      ) : null}
    </WholesalePageShell>
  );
}
