/** 线索大厅：组合或展示本模块已准备的数据；交互回调沿上层状态与服务处理，不在展示中重新实现业务规则。 */
"use client";

import { useLocale, useTranslations } from "next-intl";

import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import type { SalesLead, SalesLeadDetail } from "@/lib/sales-leads-types";

import { canSuggestLeadReturn, formatLeadDate } from "./sales-leads-display";
import { SalesLeadPublicInfo } from "./sales-lead-public-info";
import { SalesLeadProgressSection } from "./sales-lead-progress-section";
import { SalesLeadHistorySection } from "./sales-lead-history-section";
import type { LeadAction } from "./use-sales-lead-actions";

export function SalesLeadDetailDialog({
  canManage,
  now,
  detail,
  onAction,
  onConvert,
  onOpenChange,
}: {
  canManage: boolean;
  now: number;
  detail: SalesLeadDetail | null;
  onAction: (action: LeadAction) => void;
  onConvert: (lead: SalesLead) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useTranslations("SalesLeads");
  const locale = useLocale();
  if (!detail) return null;
  const { lead } = detail;

  return (
    <DashboardDialog
      actions={
        lead.status === "pending" && canManage && lead.review ? (
          <>
            <Button onClick={() => onAction("keep")} wrap>{t("actions.keep")}</Button>
            <Button onClick={() => onAction("delete")} variant="outline" wrap>{t("actions.delete")}</Button>
          </>
        ) : (lead.status === "claimed" && lead.contacts_visible) || lead.status === "hall" ? (
          <>
            {lead.status === "claimed" ? (
              <Button onClick={() => onAction("contact")} wrap>
                {t("actions.addContact")}
              </Button>
            ) : null}
            {lead.status === "claimed" ? (
              <Button onClick={() => onAction("return")} variant="outline" wrap>
                {t("actions.return")}
              </Button>
            ) : null}
            {lead.status === "claimed" ? (
              <Button
                disabled={!lead.expires_at || new Date(lead.expires_at).getTime() <= now}
                onClick={() => onConvert(lead)}
                variant="outline"
                wrap
              >
                {t("actions.addCustomer")}
              </Button>
            ) : null}
            {canSuggestLeadReturn(lead, now) ? (
              <Button onClick={() => onAction("suggest")} variant="outline" wrap>{t("actions.suggest")}</Button>
            ) : null}
            {canManage ? (
              <Button onClick={() => onAction("assign")} variant="outline" wrap>
                {t("actions.assign")}
              </Button>
            ) : null}
          </>
        ) : undefined
      }
      description={t("detail.description")}
      onOpenChange={onOpenChange}
      open
      title={lead.name}
    >
      <div className="space-y-6">
        {canManage && lead.review ? (
          <section className="space-y-2 rounded-record-card bg-surface-inset p-4 [overflow-wrap:anywhere]">
            <h4 className="font-bold">{t(`reasons.${lead.review.reason}`)}</h4>
            <p className="text-sm text-content-muted">{t("reviewBy", {
              name: lead.review.submitted_by, time: formatLeadDate(lead.review.submitted_at, locale),
            })}</p>
            {lead.review.note ? <p className="whitespace-pre-wrap">{lead.review.note}</p> : null}
          </section>
        ) : null}
        <SalesLeadPublicInfo lead={lead} />
        <SalesLeadProgressSection detail={detail} />
        {lead.contacts_visible ? <SalesLeadHistorySection detail={detail} /> : null}
      </div>
    </DashboardDialog>
  );
}
