"use client";
import { CreditOrder } from "@/components/dashboard/credit/credit-order";
import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { hasWholesaleOrderInternalFields } from "@/lib/wholesale";
import type { WholesaleOrderListItem } from "@/lib/wholesale";
import { getCustomerChoices } from "@/lib/wholesale-customer-choices";
import { useWholesaleOrderFilters } from "./use-wholesale-order-filters";
import { useWholesaleOrderPage } from "./use-wholesale-order-page";
import { useWholesaleOrderListHandlers } from "./use-wholesale-order-list-handlers";
import { WholesaleOrderChangeSections } from "./wholesale-order-change-sections";
import { WholesaleOrderEditDialog } from "./wholesale-order-edit-dialog";
import { canCurrentUserManageWholesaleOrder } from "./wholesale-order-permissions";
import { WholesaleOrderFiltersPanel } from "./wholesale-order-filters";
import { WholesaleOrderFormDialog } from "./wholesale-order-form-dialog";
import { WholesaleOrderSettlementDialog } from "./wholesale-order-rate-dialogs";
import { useWholesaleOrderViewData } from "./wholesale-order-view-data";
import { WholesaleOrdersListSection } from "./wholesale-orders-list-section";
import type { WholesaleOrderEditAction } from "./wholesale-orders-table";
import type { WholesaleOrdersSectionProps } from "./wholesale-orders-section-types";
import { WholesalePageShell } from "./wholesale-ui";
import { OrderCheckProvider, useDuplicateChecks } from "./use-duplicate-checks";
import { DuplicatePanel } from "./wholesale-duplicate-panel";

export function WholesaleOrdersSection(props: WholesaleOrdersSectionProps) {
  const section = <OrderContent {...props} />;
  if (!props.currentUserId || !props.initialPage.canViewInternalFields || !props.canManageEveryOrder) {
    return section;
  }
  return <OrderCheckProvider key={props.currentUserId}>{section}</OrderCheckProvider>;
}

function OrderContent({
  canEdit,
  canManageEveryOrder,
  canReassignOrder,
  currentRole,
  currentUserId,
  customers,
  customersById,
  exchangeRates,
  initialPage,
  onCreateOrder,
  onDeleteOrderListAttachment,
  onMarkOrderSettled,
  onUpdateOrder,
  onUploadOrderListAttachments,
  pendingKey,
  profilesById,
  salesAccounts,
}: WholesaleOrdersSectionProps) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_orders_section",
  );
  const t = useTranslations("WholesaleBusiness.ordersUi");
  // 三处客户选择框共用候选名单。历史订单、变更记录及权限判断仍读取原档案。
  const customerChoices = useMemo(
    () => getCustomerChoices(customers, profilesById),
    [customers, profilesById],
  );
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [selectedEditOrder, setSelectedEditOrder] =
    useState<WholesaleOrderListItem | null>(null);
  const [selectedSettlementOrder, setSelectedSettlementOrder] =
    useState<WholesaleOrderListItem | null>(null);
  const filterState = useWholesaleOrderFilters();
  const checks = useDuplicateChecks();
  const pageState = useWholesaleOrderPage({
    filters: filterState.queryFilters,
    initialPage,
  });
  const page = pageState.page;
  const refreshOrderAndChecks = async () => {
    // 已保存的订单仍按原流程确认回执。预警读取失败单独提示，不把成功误报为失败。
    void checks.refresh();
    await pageState.refreshAfterWrite();
  };
  const viewData = useWholesaleOrderViewData(page);
  // 编辑与结汇使用相同的订单管理权限，再分别检查内部字段和结汇状态。
  const canManageOrder = useCallback(
    (order: WholesaleOrderListItem) =>
      canCurrentUserManageWholesaleOrder({
        canEdit,
        canManageEveryOrder,
        currentUserId,
        customer: customersById.get(order.customer_id),
        order,
      }),
    [canEdit, canManageEveryOrder, currentUserId, customersById],
  );
  const canMarkOrderSettled = useCallback(
    (order: WholesaleOrderListItem) => order.status !== "settled" && canManageOrder(order),
    [canManageOrder],
  );
  const getOrderEditAction = useCallback(
    (order: WholesaleOrderListItem): WholesaleOrderEditAction | null => {
      if (!hasWholesaleOrderInternalFields(order) || !canManageOrder(order)) {
        return null;
      }
      return { label: t("actions.edit") };
    },
    [canManageOrder, t],
  );
  const refreshAfter = useCallback(
    async (action: () => boolean | Promise<boolean>) => {
      const succeeded = await action();
      // 请求失败时页面数据没有变化，也不能用旧的服务端结果覆盖用户正在处理的内容。
      if (!succeeded) return false;
      await pageState.refreshPage();
      return true;
    },
    [pageState],
  );
  const orderListHandlers = useWholesaleOrderListHandlers({
    attachmentsByOrderId: viewData.orderListAttachmentsByOrderId,
    canEdit,
    canManageEveryOrder,
    currentRole,
    currentUserId,
    customersById,
    onDelete: onDeleteOrderListAttachment,
    onDeleted: pageState.removeOrderListAttachment,
    onUpload: onUploadOrderListAttachments,
    refreshAfter,
  });
  return (
    <WholesalePageShell
      actions={
        canEdit ? (
          <Button
            variant="primary"
            size="default"
            onClick={() => setCreateDialogOpen(true)}
            type="button"
          >
            <Plus className="size-4" />
            <UiMessage id="components_dashboard_wholesale_wholesale_orders_section.text001" />
          </Button>
        ) : null
      }
      title={uiText("attribute003")}
    >
      <DuplicatePanel mode="orders" onInspect={filterState.inspectOrder} />
      <WholesaleOrderFiltersPanel
        customers={customerChoices}
        filters={filterState.filters}
        hasActiveFilters={filterState.hasActiveFilters}
        // 客户的订单数据已经由数据库限制为本人范围，所以前端隐藏无意义的客户筛选框。
        hideCustomerFilter={currentRole === "client"}
        // 计入月份属于内部经营字段，客户响应会裁掉该字段，因此客户页面也不提供此筛选。
        hideOrderMonthFilter={currentRole === "client"}
        onClear={filterState.clearFilters}
        onExactSearch={filterState.activateExactSearch}
        onExitExactSearch={filterState.exitExactSearch}
        onSelectDatePreset={filterState.applyDatePreset}
        onUpdate={filterState.updateFilter}
        salesAccounts={salesAccounts}
      />

      <WholesaleOrdersListSection
        appliedFilters={pageState.appliedFilters}
        loadError={pageState.loadError}
        loading={pageState.loading}
        pagination={pageState.pagination}
        onPageChange={(nextPage) => void pageState.goToPage(nextPage)}
        onRetry={() => void pageState.refreshPage()}
        page={page}
        renderProps={{
          canMarkOrderSettled,
          canManageOrderListAttachments:
            orderListHandlers.canManageOrderListAttachments,
          customersById,
          getOrderEditAction,
          onDeleteOrderListAttachment:
            orderListHandlers.deleteOrderListAttachment,
          onOpenOrderEdit: setSelectedEditOrder,
          onOpenOrderSettlement: setSelectedSettlementOrder,
          onUploadOrderListAttachments:
            orderListHandlers.uploadOrderListAttachments,
          orderListAttachmentsByOrderId: viewData.orderListAttachmentsByOrderId,
          orderSettlementsByOrderId: viewData.orderSettlementsByOrderId,
          pendingKey,
          profilesById,
          renderCredit: currentRole === "client" || canManageEveryOrder
            ? (order) => (
                <CreditOrder
                  client={currentRole === "client"}
                  closed={order.status === "settled" || order.status === "partial_settled"}
                  currency={order.customer_payment_currency}
                  customerId={order.customer_id}
                  kind="wholesale"
                  orderId={order.id}
                  total={order.customer_payment_amount}
                />
              )
            : undefined,
        }}
      />

      {page?.canViewInternalFields ? (
        <WholesaleOrderChangeSections
          customersById={customersById}
          logs={page.orderChangeLogs}
          ordersById={viewData.ordersById}
          profilesById={profilesById}
        />
      ) : null}

      <WholesaleOrderFormDialog
        customers={customerChoices}
        exchangeRates={exchangeRates}
        onCreateOrder={(formData) =>
          onCreateOrder(formData, refreshOrderAndChecks)
        }
        onOpenChange={setCreateDialogOpen}
        open={createDialogOpen}
        pending={pendingKey === "order:create"}
        salesAccounts={salesAccounts}
      />

      {selectedEditOrder &&
      hasWholesaleOrderInternalFields(selectedEditOrder) ? (
        <WholesaleOrderEditDialog
          canReassignOrder={canReassignOrder}
          customers={customerChoices}
          originalCustomerName={customersById.get(selectedEditOrder.customer_id)?.unique_name}
          exchangeRates={exchangeRates}
          key={selectedEditOrder.id}
          onOpenChange={(open) => {
            if (!open) setSelectedEditOrder(null);
          }}
          onUpdateOrder={(formData) =>
            onUpdateOrder(formData, refreshOrderAndChecks)
          }
          open
          order={selectedEditOrder}
          pending={pendingKey === `order:update:${selectedEditOrder.id}`}
          salesAccounts={salesAccounts}
        />
      ) : null}

      {selectedSettlementOrder && page && currentUserId ? (
        <WholesaleOrderSettlementDialog
          exchangeRates={exchangeRates}
          onOpenChange={(open) => {
            if (!open) setSelectedSettlementOrder(null);
          }}
          onSettleOrder={(formData) =>
            onMarkOrderSettled(formData, refreshOrderAndChecks)
          }
          order={selectedSettlementOrder}
          settlements={
            viewData.orderSettlementsByOrderId.get(
              selectedSettlementOrder.id,
            ) ?? []
          }
          pending={pendingKey === `order:settle:${selectedSettlementOrder.id}`}
          viewerId={currentUserId}
        />
      ) : null}
    </WholesalePageShell>
  );
}
