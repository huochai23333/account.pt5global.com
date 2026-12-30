"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { DashboardFilterField } from "@/components/dashboard/dashboard-section-panel";
import { UiMessage } from "@/components/i18n/ui-message";
import { Select } from "@/components/ui/select";
import type { WholesaleCustomer, WholesaleProfile, WholesaleReferral } from "@/lib/wholesale";
import { getCustomerChoices } from "@/lib/wholesale-customer-choices";
import { blockedReferralChildren } from "@/lib/wholesale-referral-rules";
import type { SubmitWholesaleReferral } from "./wholesale-business-actions";
import { WholesaleSubmitButton } from "./wholesale-ui";

// 推荐关系由上层执行并核对保存结果。失败时留在弹窗，保留原来的两项选择。
export function WholesaleReferralsDialog({ customers, profilesById, referrals, onCreateReferral, onOpenChange, open, pending }: {
  customers: WholesaleCustomer[];
  profilesById: ReadonlyMap<string, WholesaleProfile>;
  referrals: WholesaleReferral[];
  onCreateReferral: SubmitWholesaleReferral;
  onOpenChange: (open: boolean) => void;
  open: boolean;
  pending: boolean;
}) {
  const uiText = useTranslations("UiText.components_dashboard_wholesale_wholesale_referrals_section");
  const t = useTranslations("WholesaleBusiness.referralsUi");
  const [referrer, setReferrer] = useState("");
  const [child, setChild] = useState("");
  const [error, setError] = useState("");
  // 仅限制新关系的候选人，原有关系全部参与防循环和已有上级检查。
  const customerOptions = getCustomerChoices(customers, profilesById).map((customer) => ({
    label: customer.unique_name,
    value: customer.id,
  }));
  const blocked = blockedReferralChildren(referrer, referrals);
  const eligible = customerOptions.filter(({ value }) => !blocked.has(value));
  const hasReferrer = customerOptions.some(({ value }) => value === referrer);
  const hasChild = eligible.some(({ value }) => value === child);
  const selectionChanged = (referrer && !hasReferrer) || (child && !hasChild);

  function changeOpen(next: boolean) {
    if (!next) {
      setReferrer("");
      setChild("");
      setError("");
    }
    onOpenChange(next);
  }

  return (
    <DashboardDialog
      description={uiText("attribute009")}
      onOpenChange={(next) => { if (!pending) changeOpen(next); }}
      open={open}
      title={uiText("attribute010")}
    >
      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          if (pending || !hasReferrer || !hasChild) return;
          setError("");
          const succeeded = await onCreateReferral(new FormData(event.currentTarget), setError);
          // 保存失败时弹窗保持打开，两位客户的选择也继续保留。
          if (!succeeded) return;
          changeOpen(false);
        }}
      >
        <DashboardFilterField label={uiText("attribute011")}>
          <Select
            aria-label={uiText("attribute011")}
            disabled={pending}
            name="referrer_customer_id"
            value={hasReferrer ? referrer : ""}
            onValueChange={(next) => {
              setReferrer(next);
              setChild("");
              setError("");
            }}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_referrals_section.text002" />
                ),
                value: "",
              },
              ...customerOptions,
            ]}
            required
          />
        </DashboardFilterField>
        <DashboardFilterField label={uiText("attribute012")}>
          <Select
            aria-label={uiText("attribute012")}
            disabled={pending || !hasReferrer || !eligible.length}
            name="referred_customer_id"
            value={hasChild ? child : ""}
            onValueChange={(next) => {
              setChild(next);
              setError("");
            }}
            options={[
              {
                label: (
                  <UiMessage id="components_dashboard_wholesale_wholesale_referrals_section.text003" />
                ),
                value: "",
              },
              ...eligible,
            ]}
            required
          />
        </DashboardFilterField>
        {(error || selectionChanged || (hasReferrer && !eligible.length)) && (
          <p className="text-sm text-status-danger md:col-span-2" role="alert">
            {error || (selectionChanged ? t("changed") : t("noEligible"))}
          </p>
        )}
        <div className="flex justify-end md:col-span-2">
          <WholesaleSubmitButton disabled={!hasReferrer || !hasChild} pending={pending}>
            <UiMessage id="components_dashboard_wholesale_wholesale_referrals_section.text004" />
          </WholesaleSubmitButton>
        </div>
      </form>
    </DashboardDialog>
  );
}
