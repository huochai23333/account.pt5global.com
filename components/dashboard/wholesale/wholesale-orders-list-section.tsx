"use client";

import { LoaderCircle, ReceiptText } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  DashboardOrderListSection,
  DashboardOrderPaginationActions,
} from "@/components/dashboard/dashboard-order-list-section";
import { FeedbackNotice } from "@/components/dashboard/dashboard-shared-ui";
import { UiMessage } from "@/components/i18n/ui-message";
import { ResponsiveDataView } from "@/components/ui/responsive-data-view";
import { Button } from "@/components/ui/button";
import type { WholesaleOrderFilters, WholesaleOrderPage } from "@/lib/wholesale-order-page";
import type { DashboardPaginationState } from "@/lib/dashboard-pagination";

import { WholesaleOrdersMobileList } from "./wholesale-orders-mobile-list";
import { ClientWholesaleOrdersTable } from "./client-wholesale-orders-table";
import { WholesaleOrderSummary } from "./wholesale-order-summary";
import { WholesaleOrdersDesktopTable } from "./wholesale-orders-compact-table";
import type { WholesaleOrdersTableProps } from "./wholesale-orders-table";
import { WholesaleEmptyState } from "./wholesale-ui";

type WholesaleOrderRenderProps = Omit<
  WholesaleOrdersTableProps,
  "canViewInternalFields" | "orders"
>;

/**
 * 批发订单列表独立处理加载、空状态、桌面表格、移动卡片和统一底栏。
 * 页面协调组件只负责准备权限与事件，不再直接承载完整列表渲染。
 */
export function WholesaleOrdersListSection({
  appliedFilters,
  loadError,
  loading,
  pagination,
  onPageChange,
  onRetry,
  page,
  renderProps,
}: {
  appliedFilters: WholesaleOrderFilters;
  loadError: string | null;
  loading: boolean;
  pagination: DashboardPaginationState;
  onPageChange: (page: number) => void;
  onRetry: () => void;
  page: WholesaleOrderPage | null;
  renderProps: WholesaleOrderRenderProps;
}) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_orders_section",
  );
  const t = useTranslations("WholesaleBusiness.ordersUi");
  const [showAllColumns, setShowAllColumns] = useState(false);
  return (
    <DashboardOrderListSection
      ariaLabel={uiText("attribute004")}
      controls={
        <DashboardOrderPaginationActions {...pagination} pending={loading}
          onNextPage={() => onPageChange(pagination.page + 1)}
          onPreviousPage={() => onPageChange(pagination.page - 1)} />
      }
      progress={
        // 单页时表头已经显示匹配笔数，无需重复整条底栏。
        page && page.orders.length > 0 && pagination.pageCount > 1
          ? {
              kind: "range",
              start: pagination.startIndex,
              end: pagination.endIndex,
              total: page.totalCount,
              unit: "orders",
            }
          : null
      }
    >
      {loadError ? (
        <div className="mb-4 space-y-3">
          <FeedbackNotice tone="error">{loadError}</FeedbackNotice>
          <Button
            size="default"
            onClick={onRetry}
            type="button"
            variant="outline"
          >
            <UiMessage id="components_dashboard_wholesale_wholesale_orders_section.text002" />
          </Button>
        </div>
      ) : null}

      {page?.warnings.map((warning) => (
        <FeedbackNotice key={`${warning.area}:${warning.message}`} tone="info">
          {warning.message}
        </FeedbackNotice>
      ))}

      <WholesaleOrderSummary appliedFilters={appliedFilters} page={loading ? null : page}>
        {page?.canViewInternalFields && page.orders.length > 0 ? (
          <Button
            className="hidden md:inline-flex"
            onClick={() => setShowAllColumns((current) => !current)}
            size="compact"
            type="button"
            variant="outline"
          >
            {showAllColumns ? t("compactColumns.showCommon") : t("compactColumns.showAll")}
          </Button>
        ) : null}
      </WholesaleOrderSummary>

      {loading ? (
        <div className="flex min-h-40 items-center justify-center gap-2 text-sm text-content-muted">
          <LoaderCircle className="size-4 animate-spin" />
          <UiMessage id="components_dashboard_wholesale_wholesale_orders_section.text003" />
        </div>
      ) : page && page.orders.length === 0 ? (
        <WholesaleEmptyState
          description={uiText("attribute005")}
          icon={<ReceiptText className="size-5" />}
          title={uiText("attribute006")}
        />
      ) : page ? (
        <ResponsiveDataView
          desktop={
            page.canViewInternalFields ? (
              <WholesaleOrdersDesktopTable
                {...renderProps}
                canViewInternalFields
                orders={page.orders}
                showAllColumns={showAllColumns}
              />
            ) : (
              <ClientWholesaleOrdersTable
                orders={page.orders}
                renderCredit={renderProps.renderCredit}
                clientContactsByOrderId={page.clientContactsByOrderId}
                orderListAttachmentsByOrderId={renderProps.orderListAttachmentsByOrderId}
              />
            )
          }
          mobile={
            <WholesaleOrdersMobileList
              {...renderProps}
              canViewInternalFields={page.canViewInternalFields}
              clientContactsByOrderId={page.clientContactsByOrderId}
              orders={page.orders}
            />
          }
        />
      ) : null}
    </DashboardOrderListSection>
  );
}
