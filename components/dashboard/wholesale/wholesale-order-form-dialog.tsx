"use client";
import { UiMessage } from "@/components/i18n/ui-message";
import { useTranslations } from "next-intl";
import { useMemo, useRef, useState } from "react";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { DashboardFilterField } from "@/components/dashboard/dashboard-section-panel";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import { buildOrderCurrencyOptions } from "./wholesale-order-currency";
import type { ExchangeRateRow } from "@/lib/exchange-rates";
import type { WholesaleCustomer, WholesaleProfile } from "@/lib/wholesale";
import { WholesaleField, WholesaleSubmitButton, WholesaleTextarea } from "./wholesale-ui";
import {
  dedupeWholesaleCurrencyOptions,
  WHOLESALE_PAYMENT_PLATFORM_OPTIONS,
} from "./wholesale-order-form-options";
import { useWholesaleOrderCreateSubmission } from "./use-wholesale-order-create-submission";
import { useOrderDuplicateGuard } from "./use-order-duplicate-guard";
import { useWholesaleOrderDraft } from "./use-wholesale-order-draft";
import { useWholesaleOrderFees } from "./use-wholesale-order-fees";
import { WholesaleOrderFeeFields } from "./wholesale-order-fee-fields";
type WholesaleOrderFormDialogProps = {
  customers: WholesaleCustomer[];
  exchangeRates: ExchangeRateRow[];
  onCreateOrder: (formData: FormData) => Promise<boolean>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pending: boolean;
  salesAccounts: WholesaleProfile[];
};
export function WholesaleOrderFormDialog(props: WholesaleOrderFormDialogProps) {
  return <OrderForm key={String(props.open)} {...props} />;
}
function OrderForm({
  customers,
  exchangeRates,
  onCreateOrder,
  onOpenChange,
  open,
  pending,
  salesAccounts,
}: WholesaleOrderFormDialogProps) {
  const [salesId, setSalesId] = useState("");
  const activeSales = salesAccounts.filter((p) => p.status === "active");
  const feePreview = useWholesaleOrderFees(String(open));
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_order_form_dialog",
  );
  const submission = useWholesaleOrderCreateSubmission({
    onCreateOrder,
    onOpenChange,
    open,
    pending,
  });
  const review = useOrderDuplicateGuard();
  const formRef = useRef<HTMLFormElement>(null);
  const draft = useWholesaleOrderDraft({
    open,
    pending: submission.pending || review.checking,
    onOpenChange: submission.handleOpenChange,
    title: uiText("attribute002"),
    discardMessage: uiText("discardDraftConfirm"),
  });
  const currencyOptions = useMemo(() => {
    const options = dedupeWholesaleCurrencyOptions(buildOrderCurrencyOptions(exchangeRates));
    // 公共币种构造函数已经提供 CNY 固定汇率 1，创建页直接复用同一规则。
    return options;
  }, [exchangeRates]);
  const defaultCurrency =
    currencyOptions.find((option) => option.currency === "USD")?.currency ??
    currencyOptions[0]?.currency ??
    "CNY";
  return (
    <DashboardDialog
      description={uiText("attribute001")}
      onOpenChange={draft.handleOpenChange}
      open={open}
      title={uiText("attribute002")}
    >
      <form
        ref={formRef}
        className="grid gap-4 md:grid-cols-2 xl:grid-cols-4"
        onChange={(event) => {
          draft.markDirty();
          feePreview.updateFromForm(event.currentTarget);
          review.preview(event.currentTarget);
        }}
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          if (await review.run(form, () => submission.submit(form))) draft.clearDraft();
        }}
      >
        <DashboardFilterField label={uiText("attribute003")} required>
          <Select
            aria-label={uiText("attribute003")}
            name="customer_id"
            onValueChange={(customerId) => {
              draft.markDirty();
              review.select(formRef.current, "customer_id", customerId);
              const owner = customers.find((c) => c.id === customerId)?.assigned_sales_user_id;
              setSalesId(activeSales.find((p) => p.user_id === owner)?.user_id ?? "");
            }}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_form_dialog.text001" />
                ),
                value: "",
              },
              ...customers.map((customer) => ({
                label: customer.unique_name,
                value: customer.id,
              })),
            ]}
            required
          />
        </DashboardFilterField>
        <DashboardFilterField label={uiText("attribute004")} required>
          <Select
            aria-label={uiText("attribute004")}
            name="sales_user_id"
            required
            value={salesId}
            onValueChange={setSalesId}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_form_dialog.text002" />
                ),
                value: "",
              },
              ...activeSales.map((profile) => ({
                label: profile.name || profile.email,
                value: profile.user_id,
              })),
            ]}
          />
        </DashboardFilterField>
        <WholesaleField
          label={uiText("attribute005")}
          min={0}
          name="small_order_count"
          required
          type="number"
        />
        <WholesaleField
          label={uiText("attribute006")}
          min={0}
          name="product_purchase_amount"
          required
          step="0.01"
          type="number"
        />
        <WholesaleField
          label={uiText("attribute007")}
          min={0}
          name="international_shipping_fee"
          required
          step="0.01"
          type="number"
        />
        <WholesaleOrderFeeFields fees={feePreview.fees} />
        <WholesaleField
          label={uiText("attribute008")}
          min={0}
          name="other_fee"
          step="0.01"
          type="number"
        />
        <WholesaleField
          label={uiText("attribute009")}
          min={0}
          name="referral_commission_fee"
          step="0.01"
          type="number"
        />
        <WholesaleField label={uiText("attribute010")} name="courier_company" />
        <DashboardFilterField label={uiText("attribute011")} required>
          <Select
            aria-label={uiText("attribute011")}
            defaultValue={defaultCurrency}
            name="customer_payment_currency"
            onValueChange={(currency) => {
              draft.markDirty();
              review.select(formRef.current, "customer_payment_currency", currency);
            }}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_form_dialog.text003" />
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
          label={uiText("attribute012")}
          min={0}
          name="customer_payment_amount"
          required
          step="0.01"
          type="number"
        />
        <DashboardFilterField label={uiText("attribute013")}>
          <Select
            aria-label={uiText("attribute013")}
            name="payment_platform"
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_order_form_dialog.text004" />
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
        <DashboardFilterField label={uiText("attribute014")} required>
          <DatePicker mode="month" name="order_month" required />
        </DashboardFilterField>
        <div className="md:col-span-2 xl:col-span-4">
          <WholesaleTextarea label={uiText("attribute015")} name="notes" />
        </div>
        {review.notice}
        <div className="flex justify-end md:col-span-2 xl:col-span-4">
          <WholesaleSubmitButton pending={submission.pending || review.checking}>
            <UiMessage id="components_dashboard_wholesale_wholesale_order_form_dialog.text005" />
          </WholesaleSubmitButton>
        </div>
      </form>
    </DashboardDialog>
  );
}
