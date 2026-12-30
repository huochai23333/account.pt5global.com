"use client";

import {
  MoreHorizontal,
  PackageSearch,
  Pencil,
  ReceiptText,
  XCircle,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslations } from "next-intl";

import {
  CreditOrder,
  useCreditOrderState,
} from "@/components/dashboard/credit/credit-order";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CustomerInventoryOrder } from "@/lib/customer-inventory-types";

import {
  formatInventoryMoney,
  getPaymentStatusTone,
} from "./customer-inventory-display";
import type { InventoryOrderDialogState } from "./customer-inventory-order-dialogs";

function useInventoryOrderCredit(order: CustomerInventoryOrder) {
  return useCreditOrderState("inventory", order.id, order.purchase_amount);
}

export function InventoryOrderPaymentStatus({
  order,
}: {
  order: CustomerInventoryOrder;
}) {
  const t = useTranslations("CustomerInventory.paymentStatus");
  const credit = useInventoryOrderCredit(order);
  if (credit === "pending") {
    return <StatusBadge tone="warning">{t("credit_pending")}</StatusBadge>;
  }
  if (credit === "approved") {
    return <StatusBadge tone="info">{t("credit_active")}</StatusBadge>;
  }
  // 部分用信还清本金后，自付部分仍以原订单的线下收款记录为准。
  const status = credit === "repaid-full" ? "paid" : order.payment_status;
  return (
    <StatusBadge tone={getPaymentStatusTone(status)}>{t(status)}</StatusBadge>
  );
}

export function InventoryOrderAmountSummary({
  client,
  order,
}: {
  client: boolean;
  order: CustomerInventoryOrder;
}) {
  const t = useTranslations("CustomerInventory");
  const credit = useInventoryOrderCredit(order);
  return (
    <div className="grid min-w-44 gap-1 text-xs">
      <span className="font-semibold text-content-strong">
        {t("amounts.purchase")}:{" "}
        {formatInventoryMoney(order.purchase_amount, order.currency)}
      </span>
      {credit === null && order.payment_status !== "cancelled" ? (
        <>
          <span className="text-content-muted">
            {t("amounts.paid")}:{" "}
            {formatInventoryMoney(order.actual_payment_amount, order.currency)}
          </span>
          <span className="text-content-muted">
            {t("amounts.remaining")}:{" "}
            {formatInventoryMoney(order.remaining_amount, order.currency)}
          </span>
        </>
      ) : null}
      {order.payment_status !== "cancelled" ? (
        <CreditOrder
          client={client}
          closed={order.payment_status === "paid" || order.financial_locked}
          currency={order.currency}
          customerId={order.customer_id}
          kind="inventory"
          orderId={order.id}
          total={order.purchase_amount}
        />
      ) : null}
    </div>
  );
}

export function InventoryOrderItemsButton({
  canManageOrders,
  count,
  onClick,
}: {
  canManageOrders: boolean;
  count: number;
  onClick: () => void;
}) {
  const t = useTranslations("CustomerInventory");
  return (
    <Button onClick={onClick} size="compact" type="button" variant="outline">
      <PackageSearch aria-hidden="true" className="size-4" />
      {canManageOrders
        ? t("orders.manageItemCount", { count })
        : t("orders.itemCount", { count })}
    </Button>
  );
}

export function InventoryOrderActions({
  onOrderDialog,
  order,
}: {
  onOrderDialog: (dialog: InventoryOrderDialogState) => void;
  order: CustomerInventoryOrder;
}) {
  const t = useTranslations("CustomerInventory");
  const credit = useInventoryOrderCredit(order);
  const awaiting = order.payment_status === "awaiting_payment" && !order.financial_locked;
  const financialEditable = awaiting && credit === null;
  const canMarkPaid = awaiting && (credit === null || credit === "repaid");

  if (order.payment_status === "cancelled") return null;

  return (
    <div className="flex flex-wrap gap-2">
      {financialEditable ? (
        <Button
          onClick={() => onOrderDialog({ kind: "edit", order })}
          size="compact"
          type="button"
          variant="outline"
        >
          <Pencil aria-hidden="true" className="size-4" />
          {t("orders.edit")}
        </Button>
      ) : null}
      {canMarkPaid ? (
        <Button
          onClick={() => onOrderDialog({ kind: "pay", order })}
          size="compact"
          type="button"
          variant="outline"
        >
          <ReceiptText aria-hidden="true" className="size-4" />
          {t("orders.pay")}
        </Button>
      ) : null}
      {financialEditable ? (
        <Button
          onClick={() => onOrderDialog({ kind: "cancel", order })}
          size="compact"
          type="button"
          variant="danger"
        >
          <XCircle aria-hidden="true" className="size-4" />
          {t("orders.cancel")}
        </Button>
      ) : null}
      <Button
        onClick={() => onOrderDialog({ kind: "notes", order })}
        size="compact"
        type="button"
        variant="ghost"
      >
        <MoreHorizontal aria-hidden="true" className="size-4" />
        {t("orders.notes")}
      </Button>
    </div>
  );
}

export function InventoryOrderMobileField({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-semibold tracking-wide text-content-subtle">
        {label}
      </p>
      <p className="mt-1 break-words text-sm text-content-strong">{children}</p>
    </div>
  );
}
