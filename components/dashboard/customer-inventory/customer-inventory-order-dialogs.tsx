"use client";

import * as FormControls from "@/components/ui/form-controls";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { inventorySalesSelection } from "@/lib/customer-inventory-salespeople";
import type {
  CustomerInventoryOrder,
  CustomerInventoryOrderItem,
  CustomerInventoryPageData,
} from "@/lib/customer-inventory-types";
import { getCustomerChoices } from "@/lib/wholesale-customer-choices";

import { CustomerInventoryOrderItemEditor } from "./customer-inventory-order-item-editor";
import type { RunInventoryAction } from "./use-customer-inventory-actions";
import {
  callRpc,
  numberValue,
  optionalValue,
  requiredValue,
} from "./customer-inventory-dialog-utils";

export type InventoryOrderDialogState =
  | { kind: "create" }
  | { kind: "edit"; order: CustomerInventoryOrder }
  | { kind: "notes"; order: CustomerInventoryOrder }
  | { kind: "pay"; order: CustomerInventoryOrder }
  | { kind: "cancel"; order: CustomerInventoryOrder }
  | null;

export function CustomerInventoryOrderDialogs({
  data,
  dialog,
  onClose,
  pendingKey,
  runAction,
}: {
  data: CustomerInventoryPageData;
  dialog: InventoryOrderDialogState;
  onClose: () => void;
  pendingKey: string | null;
  runAction: RunInventoryAction;
}) {
  const t = useTranslations("CustomerInventory");
  // 父级按订单和操作类型重新挂载弹窗，保留本次操作的明确选择。
  const [pickedCustomerId, setPickedCustomerId] = useState<string>();
  const [pickedSalesId, setPickedSalesId] = useState<string>();

  if (!dialog) return null;

  const activeDialog = dialog as NonNullable<InventoryOrderDialogState>;
  const formId = `inventory-order-${dialog.kind}-form`;
  const order = dialog.kind === "create" ? null : dialog.order;
  const actionKey = `${dialog.kind}:${order?.id ?? "new"}`;
  const customerOptions = getCustomerChoices(data.customers, data.profiles, true).map((customer) => ({
    label: customer.unique_name,
    value: customer.id,
  }));
  // 显式传 null，避免 Select 在新增或原客户已不可选时自行选中首项。
  const requestedCustomerId = pickedCustomerId ?? order?.customer_id;
  const customerId = customerOptions.find(({ value }) => value === requestedCustomerId)?.value ?? null;
  const previousCustomer = order && !customerOptions.some(({ value }) => value === order.customer_id)
    ? data.customers.find((customer) => customer.id === order.customer_id)?.unique_name ?? order.customer_id
    : null;
  const sales = inventorySalesSelection(
    data.profiles,
    order ? order.sales_user_id : data.currentUserId,
    pickedSalesId,
  );
  const oldSeller = order && !sales.preferredAvailable
    ? data.profiles.find((profile) => profile.user_id === order.sales_user_id)
    : null;
  const missingAssignment =
    (dialog.kind === "create" || dialog.kind === "edit") && (!customerId || !sales.value);

  async function handleSubmit(formData: FormData) {
    const currentDialog = activeDialog;
    if (missingAssignment) return;
    const success = await runAction(
      actionKey,
      getSuccessMessage(currentDialog.kind, t),
      async (supabase) => {
        if (currentDialog.kind === "create") {
          await callRpc(
            supabase.rpc("create_customer_inventory_order", {
              p_currency: requiredValue(formData, "currency"),
              p_customer_id: customerId,
              p_items: parseInventoryItems(formData),
              p_notes: optionalValue(formData, "notes"),
              p_paid_in_full: formData.get("paidInFull") === "on",
              p_purchase_amount: numberValue(formData, "purchaseAmount"),
              p_sales_user_id: sales.value,
            }),
          );
          return;
        }

        if (currentDialog.kind === "edit") {
          await callRpc(
            supabase.rpc("update_customer_inventory_order", {
              p_currency: requiredValue(formData, "currency"),
              p_customer_id: customerId,
              p_expected_revision: currentDialog.order.revision,
              p_items: parseInventoryItems(formData),
              p_notes: optionalValue(formData, "notes"),
              p_order_id: currentDialog.order.id,
              p_purchase_amount: numberValue(formData, "purchaseAmount"),
              p_sales_user_id: sales.value,
            }),
          );
          return;
        }

        if (currentDialog.kind === "notes") {
          await callRpc(
            supabase.rpc("update_customer_inventory_order_notes", {
              p_expected_revision: currentDialog.order.revision,
              p_notes: optionalValue(formData, "notes"),
              p_order_id: currentDialog.order.id,
            }),
          );
          return;
        }

        if (currentDialog.kind === "pay") {
          await callRpc(
            supabase.rpc("mark_customer_inventory_order_paid_in_full", {
              p_expected_revision: currentDialog.order.revision,
              p_order_id: currentDialog.order.id,
            }),
          );
          return;
        }

        await callRpc(
          supabase.rpc("cancel_customer_inventory_order", {
            p_expected_revision: currentDialog.order.revision,
            p_note: optionalValue(formData, "notes"),
            p_order_id: currentDialog.order.id,
          }),
        );
      },
    );

    if (success) onClose();
  }

  const isSimpleConfirm = dialog.kind === "pay" || dialog.kind === "cancel";

  return (
    <DashboardDialog
      actions={
        <>
          <Button onClick={onClose} type="button" variant="secondary">
            {t("common.cancel")}
          </Button>
          <Button
            disabled={pendingKey === actionKey || missingAssignment}
            loading={pendingKey === actionKey}
            form={formId}
            type="submit"
            variant={dialog.kind === "cancel" ? "danger" : "primary"}
          >
            {pendingKey === actionKey
              ? t("common.saving")
              : getSubmitLabel(dialog.kind, t)}
          </Button>
        </>
      }
      description={
        isSimpleConfirm
          ? t(`orderDialogs.${dialog.kind}Description`, {
              number: order?.order_number ?? "",
            })
          : t(`orderDialogs.${dialog.kind}Description`)
      }
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
      title={t(`orderDialogs.${dialog.kind}Title`)}
    >
      <form
        className="grid min-w-0 gap-5 sm:grid-cols-2"
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit(new FormData(event.currentTarget));
        }}
      >
        {dialog.kind === "create" || dialog.kind === "edit" ? (
          <>
            <FormControls.Field
              label={t("fields.customer")}
              hint={previousCustomer ? t("orderDialogs.previousCustomer", { name: previousCustomer }) : undefined}
              error={!customerOptions.length ? t("orderDialogs.noCustomer") : undefined}
              required
            >
              <Select
                disabled={!customerOptions.length || pendingKey === actionKey}
                name="customerId"
                onValueChange={setPickedCustomerId}
                options={customerOptions}
                placeholder={t("placeholders.customer")}
                required
                value={customerId}
              />
            </FormControls.Field>
            <FormControls.Field
              label={t("fields.salesman")}
              hint={order && !sales.preferredAvailable
                ? t("orderDialogs.previousSeller", {
                    name: oldSeller?.name?.trim() || oldSeller?.email || order.sales_user_id,
                  })
                : undefined}
              error={!sales.options.length ? t("orderDialogs.noSeller") : undefined}
              required
            >
              <Select
                disabled={!sales.options.length || pendingKey === actionKey}
                name="salesUserId"
                onValueChange={setPickedSalesId}
                options={sales.options}
                placeholder={t("placeholders.salesman")}
                required
                value={sales.value}
              />
            </FormControls.Field>
            <FormControls.Field label={t("fields.purchaseAmount")} required>
              <FormControls.Input
                defaultValue={order?.purchase_amount}
                min="0.01"
                name="purchaseAmount"
                required
                step="0.01"
                type="number"
              />
            </FormControls.Field>
            <FormControls.Field label={t("fields.currency")} required>
              <Select
                defaultValue={order?.currency ?? "USD"}
                name="currency"
                options={data.currencyOptions.map((currency) => ({
                  label: currency,
                  value: currency,
                }))}
                required
              />
            </FormControls.Field>
            <CustomerInventoryOrderItemEditor
              initialItems={data.items
                .filter((item) => item.order_id === order?.id)
                .sort((left, right) => left.sort_order - right.sort_order)}
            />
            {dialog.kind === "create" ? (
              <FormControls.ChoiceField
                description={t("orderDialogs.paidInFullHint")}
                label={t("orderDialogs.paidInFull")}
                name="paidInFull"
                rootClassName="sm:col-span-2"
              />
            ) : null}
          </>
        ) : null}
        {dialog.kind === "notes" ||
        dialog.kind === "cancel" ||
        dialog.kind === "create" ||
        dialog.kind === "edit" ? (
          <FormControls.Field
            className="sm:col-span-2"
            label={
              dialog.kind === "cancel"
                ? t("fields.cancelReason")
                : t("fields.notes")
            }
          >
            <FormControls.Textarea
              className="min-h-28 py-3"
              defaultValue={order?.notes ?? ""}
              name="notes"
            />
          </FormControls.Field>
        ) : null}
        {dialog.kind === "pay" ? (
          <p className="sm:col-span-2 text-sm leading-7 text-content-muted">
            {t("orderDialogs.payHint")}
          </p>
        ) : null}
      </form>
    </DashboardDialog>
  );
}

function parseInventoryItems(formData: FormData) {
  const raw = String(formData.get("items") ?? "[]");
  const parsed = JSON.parse(raw) as Array<
    Pick<
      CustomerInventoryOrderItem,
      "product_name" | "quantity" | "source_url"
    >
  >;

  // 浏览器原生 required 先给出就近反馈；这里仍检查整体结构，
  // 避免脚本请求把非数组内容传给数据库。
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 100) {
    throw new Error("customer_inventory_items_count_invalid");
  }
  return parsed;
}

function getSubmitLabel(
  kind: NonNullable<InventoryOrderDialogState>["kind"],
  t: ReturnType<typeof useTranslations>,
) {
  return t(`orderDialogs.${kind}Submit`);
}

function getSuccessMessage(
  kind: NonNullable<InventoryOrderDialogState>["kind"],
  t: ReturnType<typeof useTranslations>,
) {
  return t(`feedback.${kind}Success`);
}
