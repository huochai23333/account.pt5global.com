"use client";

import * as FormControls from "@/components/ui/form-controls";
import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import {
  DashboardFilterField,
  dashboardFilterInputClassName,
} from "@/components/dashboard/dashboard-section-panel";
import { buildOrderCurrencyOptions, formatEditableNumericValue } from "./wholesale-order-currency";
import type { ExchangeRateRow } from "@/lib/exchange-rates";
import type { WholesaleCustomer, WholesaleOrder, WholesaleProfile } from "@/lib/wholesale";
import {
  dedupeWholesaleCurrencyOptions,
  WHOLESALE_PAYMENT_PLATFORM_OPTIONS,
} from "./wholesale-order-form-options";
import {
  hasWholesaleOrderFieldChanges,
  toMonthInputValue,
} from "./wholesale-order-edit-form-utils";
import { WholesaleField, WholesaleSubmitButton } from "./wholesale-ui";
import { useWholesaleOrderFees } from "./use-wholesale-order-fees";
import { useWholesaleOrderDraft } from "./use-wholesale-order-draft";
import { useOrderDuplicateGuard } from "./use-order-duplicate-guard";
import { WholesaleOrderFeeFields } from "./wholesale-order-fee-fields";
type WholesaleOrderEditDialogProps = {
  canReassignOrder: boolean;
  customers: WholesaleCustomer[];
  originalCustomerName?: string;
  exchangeRates: ExchangeRateRow[];
  onOpenChange: (open: boolean) => void;
  onUpdateOrder: (formData: FormData) => Promise<boolean>;
  open: boolean;
  order: WholesaleOrder | null;
  pending: boolean;
  salesAccounts: WholesaleProfile[];
};
export function WholesaleOrderEditDialog({
  canReassignOrder,
  customers,
  originalCustomerName,
  exchangeRates,
  onOpenChange,
  onUpdateOrder,
  open,
  order,
  pending,
  salesAccounts,
}: WholesaleOrderEditDialogProps) {
  const feePreview = useWholesaleOrderFees(`${order?.id ?? ""}:${open}`, {
    smallOrderCount: order?.small_order_count ?? 0,
    productPurchaseAmount: order?.product_purchase_amount ?? 0,
    internationalShippingFee: order?.international_shipping_fee ?? 0,
  });
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_order_edit_dialog",
  );
  const review = useOrderDuplicateGuard();
  const formRef = useRef<HTMLFormElement>(null);
  const [nextCustomerId, setNextCustomerId] = useState<string | null>(null);
  const draft = useWholesaleOrderDraft({
    open,
    pending: pending || review.checking,
    onOpenChange,
    title: uiText("title"),
    discardMessage: uiText("discardDraftConfirm"),
  });
  const currencyOptions = useWholesaleCurrencyOptions(exchangeRates, order);
  const defaultCurrency =
    order?.customer_payment_currency ??
    currencyOptions.find((option) => option.currency === "USD")?.currency ??
    currencyOptions[0]?.currency ??
    "CNY";
  if (!order) {
    return null;
  }
  // 旧客户转岗后只回显原名称。用户明确改选前保留原关联，不把旧客户补回候选。
  const customerId = nextCustomerId ?? order.customer_id;
  const selectable = customers.some((customer) => customer.id === customerId);
  const keepOriginal = !canReassignOrder || (!selectable && customerId === order.customer_id);
  return (
    <DashboardDialog
      description={uiText("description")}
      onOpenChange={draft.handleOpenChange}
      open={open}
      title={uiText("title")}
    >
      <form
        ref={formRef}
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
        key={order.id}
        onChange={(event) => {
          draft.markDirty();
          feePreview.updateFromForm(event.currentTarget);
          review.preview(event.currentTarget);
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const formData = new FormData(form);
          const hasOrderChanges = hasWholesaleOrderFieldChanges(formData, order);
          if (hasOrderChanges && !(await review.run(form, () => onUpdateOrder(formData)))) return;
          // 没有修改时直接关闭；保存失败时保留输入，方便用户检查后重试。
          draft.clearDraft();
          onOpenChange(false);
        }}
      >
        <FormControls.Input name="order_id" type="hidden" value={order.id} />
        {keepOriginal ? (
          <FormControls.Input name="customer_id" type="hidden" value={order.customer_id} />
        ) : null}
        {!canReassignOrder ? (
          <FormControls.Input name="sales_user_id" type="hidden" value={order.sales_user_id ?? ""} />
        ) : null}

        <DashboardFilterField label={uiText("attribute001")}>
          <Select
            aria-label={uiText("attribute001")}
            value={selectable ? customerId : null}
            placeholder={keepOriginal ? originalCustomerName ?? "—" : uiText("text001")}
            disabled={!canReassignOrder}
            name={keepOriginal ? undefined : "customer_id"}
            onValueChange={(customerId) => {
              setNextCustomerId(customerId);
              draft.markDirty();
              review.select(formRef.current, "customer_id", customerId);
            }}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_edit_dialog.text001" />
                ),
                value: "",
              },
              ...customers.map((customer) => ({
                label: customer.unique_name,
                value: customer.id,
              })),
            ]}
            required={!keepOriginal}
          />
        </DashboardFilterField>
        <DashboardFilterField label={uiText("attribute002")} required>
          <Select
            aria-label={uiText("attribute002")}
            required={canReassignOrder}
            defaultValue={
              salesAccounts.some((p) => p.status === "active" && p.user_id === order.sales_user_id)
                ? (order.sales_user_id ?? "")
                : ""
            }
            disabled={!canReassignOrder}
            name="sales_user_id"
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_edit_dialog.text002" />
                ),
                value: "",
              },
              ...salesAccounts
                .filter((p) => p.status === "active")
                .map((profile) => ({
                  label: profile.name || profile.email,
                  value: profile.user_id,
                })),
            ]}
          />
        </DashboardFilterField>
        <WholesaleField
          defaultValue={order.small_order_count}
          label={uiText("attribute003")}
          min={0}
          name="small_order_count"
          required
          type="number"
        />
        <WholesaleField
          defaultValue={formatEditableNumericValue(order.product_purchase_amount)}
          label={uiText("attribute004")}
          min={0}
          name="product_purchase_amount"
          required
          step="0.01"
          type="number"
        />
        <WholesaleField
          defaultValue={formatEditableNumericValue(order.international_shipping_fee)}
          label={uiText("attribute005")}
          min={0}
          name="international_shipping_fee"
          required
          step="0.01"
          type="number"
        />
        <WholesaleOrderFeeFields fees={feePreview.fees} />
        <WholesaleField
          defaultValue={formatEditableNumericValue(order.other_fee)}
          label={uiText("attribute006")}
          min={0}
          name="other_fee"
          step="0.01"
          type="number"
        />
        <WholesaleField
          defaultValue={formatEditableNumericValue(order.referral_commission_fee)}
          label={uiText("attribute007")}
          min={0}
          name="referral_commission_fee"
          step="0.01"
          type="number"
        />
        <WholesaleField
          defaultValue={order.courier_company ?? ""}
          label={uiText("attribute008")}
          name="courier_company"
        />
        <DashboardFilterField label={uiText("attribute009")}>
          <Select
            aria-label={uiText("attribute009")}
            defaultValue={defaultCurrency}
            name="customer_payment_currency"
            onValueChange={(currency) => {
              draft.markDirty();
              review.select(formRef.current, "customer_payment_currency", currency);
            }}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_edit_dialog.text003" />
                ),
                value: "",
              },
              ...currencyOptions.map((option) => ({
                label: option.currency,
                value: option.currency,
              })),
            ]}
            required
          />
        </DashboardFilterField>
        <WholesaleField
          defaultValue={formatEditableNumericValue(order.customer_payment_amount)}
          label={uiText("attribute010")}
          min={0}
          name="customer_payment_amount"
          required
          step="0.01"
          type="number"
        />
        <DashboardFilterField label={uiText("attribute011")}>
          <Select
            aria-label={uiText("attribute011")}
            defaultValue={order.payment_platform ?? ""}
            name="payment_platform"
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_edit_dialog.text004" />
                ),
                value: "",
              },
              ...WHOLESALE_PAYMENT_PLATFORM_OPTIONS.map((platform) => ({
                label: platform,
                value: platform,
              })),
            ]}
          />
        </DashboardFilterField>
        <DashboardFilterField label={uiText("attribute012")}>
          <DatePicker
            defaultValue={toMonthInputValue(order.order_month)}
            mode="month"
            name="order_month"
            required
          />
        </DashboardFilterField>
        <div className="md:col-span-2 xl:col-span-4">
          <DashboardFilterField label={uiText("attribute013")}>
            <FormControls.Textarea
              className={`${dashboardFilterInputClassName} h-auto min-h-24 py-3 sm:h-auto`}
              defaultValue={order.notes ?? ""}
              name="notes"
            />
          </DashboardFilterField>
        </div>
        {review.notice}
        <div className="flex justify-end md:col-span-2 xl:col-span-4">
          <WholesaleSubmitButton pending={pending || review.checking}>{uiText("saveAction")}</WholesaleSubmitButton>
        </div>
      </form>
    </DashboardDialog>
  );
}
function useWholesaleCurrencyOptions(
  exchangeRates: ExchangeRateRow[],
  order: WholesaleOrder | null,
) {
  return useMemo(() => {
    const options = dedupeWholesaleCurrencyOptions(buildOrderCurrencyOptions(exchangeRates));
    const orderCurrency = order?.customer_payment_currency;
    // 公共构造函数包含人民币固定汇率，编辑页不另行计算折让。
    const nextOptions = [...options];
    const hasOrderCurrency =
      !orderCurrency || nextOptions.some((option) => option.currency === orderCurrency);
    if (!hasOrderCurrency && orderCurrency) {
      nextOptions.push({
        currency: orderCurrency,
        dailyExchangeRate: formatEditableNumericValue(order?.settlement_exchange_rate),
        transactionRate: "",
      });
    }
    return nextOptions;
  }, [exchangeRates, order]);
}
