"use client";

import { useState } from "react";
import { PencilLine } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, InteractiveButton } from "@/components/ui/button";
import type { WholesaleOrderListItem } from "@/lib/wholesale";

import { formatCurrency, formatDateTime, getCustomerName, getProfileName } from "./wholesale-display";
import { WholesaleOrderDetailsDialog } from "./wholesale-order-details-dialog";
import { OrderWarning } from "./wholesale-duplicate-panel";
import {
  WholesaleOrdersTable,
  type WholesaleOrdersTableProps,
  type WholesaleDesktopTableProps,
} from "./wholesale-orders-table";
import {
  WholesaleTable, WholesaleTd, WholesaleTh,
  wholesaleStickyFirstTdClassName, wholesaleStickyFirstThClassName,
} from "./wholesale-ui";

/** 两种列布局共用固定首列和详情弹窗，切换字段不会改变订单操作的位置或权限。 */
export function WholesaleOrdersDesktopTable({
  showAllColumns,
  ...props
}: WholesaleOrdersTableProps & { showAllColumns: boolean }) {
  const t = useTranslations("WholesaleBusiness.ordersUi");
  const [selectedOrder, setSelectedOrder] = useState<WholesaleOrderListItem | null>(null);
  const Table = showAllColumns ? WholesaleOrdersTable : WholesaleOrdersCompactTable;

  function renderOrderCell(order: WholesaleOrderListItem) {
    const edit = props.getOrderEditAction(order);
    const settling = props.pendingKey === `order:settle:${order.id}`;
    return (
      <WholesaleTd className={`${wholesaleStickyFirstTdClassName} w-[300px] min-w-[260px] px-3 py-2`}>
        <div className="flex items-center gap-1">
          <InteractiveButton
            aria-label={`${order.order_number} · ${t("compactColumns.details")}`}
            className="mr-auto min-h-button-compact text-left font-semibold text-primary underline underline-offset-4 [overflow-wrap:anywhere]"
            onClick={() => setSelectedOrder(order)}
            title={t("compactColumns.details")}
            type="button"
          >
            {order.order_number}
          </InteractiveButton>
          {edit ? (
            <Button
              aria-label={edit.label}
              data-testid={`wholesale-order-edit-${order.id}`}
              onClick={() => props.onOpenOrderEdit(order)}
              size="icon-compact"
              title={edit.label}
              type="button"
              variant="ghost"
            >
              <PencilLine className="size-4" />
            </Button>
          ) : null}
          {props.canMarkOrderSettled(order) ? (
            <Button
              data-testid={`wholesale-order-settle-${order.id}`}
              loading={settling}
              onClick={() => props.onOpenOrderSettlement(order)}
              size="compact"
              type="button"
              variant="outline"
            >
              {t("compactColumns.markSettled")}
            </Button>
          ) : null}
        </div>
        <OrderWarning orderId={order.id} />
      </WholesaleTd>
    );
  }

  return (
    <>
      <Table {...props} renderOrderCell={renderOrderCell} />
      {selectedOrder ? (
        <WholesaleOrderDetailsDialog
          canMarkOrderSettled={props.canMarkOrderSettled(selectedOrder)}
          canManageOrderListAttachments={props.canManageOrderListAttachments(selectedOrder)}
          canViewInternalFields
          credit={props.renderCredit?.(selectedOrder)}
          customerName={getCustomerName(props.customersById, selectedOrder.customer_id)}
          editAction={props.getOrderEditAction(selectedOrder)}
          onClose={() => setSelectedOrder(null)}
          onDeleteOrderListAttachment={props.onDeleteOrderListAttachment}
          onOpenOrderEdit={() => {
            setSelectedOrder(null);
            props.onOpenOrderEdit(selectedOrder);
          }}
          onOpenOrderSettlement={() => {
            setSelectedOrder(null);
            props.onOpenOrderSettlement(selectedOrder);
          }}
          onUploadOrderListAttachments={(files) => props.onUploadOrderListAttachments(selectedOrder, files)}
          open
          order={selectedOrder}
          orderListAttachments={props.orderListAttachmentsByOrderId.get(selectedOrder.id) ?? []}
          pendingKey={props.pendingKey}
          salesName={getProfileName(
            props.profilesById,
            selectedOrder.sales_user_id,
            t("fallbacks.unassigned"),
          )}
          settlements={props.orderSettlementsByOrderId.get(selectedOrder.id) ?? []}
        />
      ) : null}
    </>
  );
}

function WholesaleOrdersCompactTable({ customersById, orders, renderCredit, renderOrderCell }: WholesaleDesktopTableProps) {
  const t = useTranslations("WholesaleBusiness.ordersUi");
  return (
    <WholesaleTable minWidth={890}>
      <thead>
        <tr>
          <WholesaleTh className={wholesaleStickyFirstThClassName}>{t("compactColumns.order")}</WholesaleTh>
          <WholesaleTh>{t("compactColumns.customer")}</WholesaleTh>
          <WholesaleTh>{t("compactColumns.orderedAt")}</WholesaleTh>
          <WholesaleTh>{t("compactColumns.payment")}</WholesaleTh>
          <WholesaleTh>{t("compactColumns.courier")}</WholesaleTh>
          <WholesaleTh>{t("compactColumns.settlement")}</WholesaleTh>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr className="group" data-testid={`wholesale-order-row-${order.id}`} key={order.id}>
            {renderOrderCell(order)}
            <WholesaleTd className="max-w-[160px] whitespace-normal [overflow-wrap:anywhere]">
              {getCustomerName(customersById, order.customer_id)}
            </WholesaleTd>
            <WholesaleTd>{formatDateTime(order.ordered_at)}</WholesaleTd>
            <WholesaleTd>
              {formatCurrency(order.customer_payment_amount, order.customer_payment_currency)}
              {renderCredit?.(order)}
            </WholesaleTd>
            <WholesaleTd className="max-w-[160px] whitespace-normal [overflow-wrap:anywhere]">
              {order.courier_company ?? t("fallbacks.notRecorded")}
            </WholesaleTd>
            <WholesaleTd>{t(`statuses.${order.status}`)}</WholesaleTd>
          </tr>
        ))}
      </tbody>
    </WholesaleTable>
  );
}
