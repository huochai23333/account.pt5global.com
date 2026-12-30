"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { StatusBadge } from "@/components/ui/status-badge";
import type {
  CustomerInventoryOrder,
  CustomerInventoryPageData,
} from "@/lib/customer-inventory-types";
import { getWholesaleRoleCapabilities } from "@/lib/wholesale-role-permissions";

import { CustomerInventoryAttachmentsDialog } from "./customer-inventory-attachments-dialog";
import { CustomerInventoryItemsDialog } from "./customer-inventory-items-dialog";
import {
  CustomerInventoryOrderDialogs,
  type InventoryOrderDialogState,
} from "./customer-inventory-order-dialogs";
import { CustomerInventoryOrdersSection } from "./customer-inventory-orders-section";
import { useCustomerInventoryActions } from "./use-customer-inventory-actions";
import { WholesalePageShell } from "../wholesale/wholesale-ui";

export function CustomerInventoryClient({
  initialData,
}: {
  initialData: CustomerInventoryPageData;
}) {
  const t = useTranslations("CustomerInventory");
  const isClient = initialData.currentRole === "client";
  const capabilities = getWholesaleRoleCapabilities(initialData.currentRole);
  const canManageOrders = capabilities.canManageInventoryOrders;
  const [orderDialog, setOrderDialog] =
    useState<InventoryOrderDialogState>(null);
  const [attachmentOrder, setAttachmentOrder] =
    useState<CustomerInventoryOrder | null>(null);
  const [itemOrder, setItemOrder] =
    useState<CustomerInventoryOrder | null>(null);
  const { feedback, pendingKey, runAction } = useCustomerInventoryActions(
    t("feedback.connectionError"),
  );

  return (
    <WholesalePageShell
      meta={
        <StatusBadge tone="info">
          {t("header.orderCount", { count: initialData.orders.length })}
        </StatusBadge>
      }
      title={t("header.title")}
    >
      <div className="grid min-w-0 gap-4 sm:gap-6">
        <p className="max-w-4xl text-sm leading-7 text-content-muted">
          {isClient ? t("header.clientDescription") : t("header.description")}
        </p>

        {feedback ? (
          <div
            aria-live="polite"
            className={
              feedback.tone === "success"
                ? "rounded-record-card border border-status-success-border bg-status-success-soft px-4 py-3 text-sm text-status-success"
                : "rounded-record-card border border-status-danger-border bg-status-danger-soft px-4 py-3 text-sm text-status-danger"
            }
          >
            {feedback.message}
          </div>
        ) : null}

        <CustomerInventoryOrdersSection
          canManageOrders={canManageOrders}
          data={initialData}
          onAttachments={setAttachmentOrder}
          onItems={setItemOrder}
          onOrderDialog={setOrderDialog}
        />
      </div>

      <CustomerInventoryOrderDialogs
        data={initialData}
        dialog={orderDialog}
        key={
          orderDialog
            ? `${orderDialog.kind}:${
                orderDialog.kind === "create"
                  ? "new"
                  : orderDialog.order.id
              }`
            : "order-dialog-closed"
        }
        onClose={() => setOrderDialog(null)}
        pendingKey={pendingKey}
        runAction={runAction}
      />
      <CustomerInventoryAttachmentsDialog
        attachments={initialData.attachments.filter(
          (attachment) => attachment.order_id === attachmentOrder?.id,
        )}
        canWrite={canManageOrders}
        currentUserId={initialData.currentUserId}
        onClose={() => setAttachmentOrder(null)}
        order={attachmentOrder}
        pendingKey={pendingKey}
        runAction={runAction}
      />
      <CustomerInventoryItemsDialog
        canWrite={canManageOrders}
        items={initialData.items.filter(
          (item) => item.order_id === itemOrder?.id,
        )}
        // 兄弟弹窗必须使用不同的关闭态 key，否则 React 会把两个关闭弹窗误认为同一节点。
        key={itemOrder?.id ?? "item-dialog-closed"}
        onClose={() => setItemOrder(null)}
        order={itemOrder}
        pendingKey={pendingKey}
        runAction={runAction}
      />
    </WholesalePageShell>
  );
}
