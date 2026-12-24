/** 线索大厅：组合或展示本模块已准备的数据；交互回调沿上层状态与服务处理，不在展示中重新实现业务规则。 */
"use client";

import { Clock3, MapPin, UserRound } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

import { MetaGrid, MetaItem, RecordCard } from "@/components/ui/data-display";
import { StatusBadge } from "@/components/ui/status-badge";
import type { SalesLead } from "@/lib/sales-leads-types";

import { formatLeadCountdown, formatLeadDate } from "./sales-leads-display";
import {
  SalesLeadActions,
  SalesLeadClaimSummary,
  SalesLeadName,
  type SalesLeadPresentationProps,
} from "./sales-lead-list-row";

import { SalesLeadContactInfo } from "./sales-lead-contact-info";
import { SalesLeadSourceSummary } from "./sales-lead-source";
import { SalesLeadValue } from "./sales-lead-value";

export function SalesLeadCards({
  items,
  ...actions
}: SalesLeadPresentationProps & { items: SalesLead[] }) {
  const t = useTranslations("SalesLeads");
  const locale = useLocale();
  const { now, onOpen, pending } = actions;

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2" data-testid="sales-lead-cards">
      {items.map((lead) => (
        <RecordCard className="min-w-0" key={lead.id}>
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <StatusBadge
                  tone={lead.priority === "A" ? "danger" : lead.priority === "B" ? "warning" : "neutral"}
                >
                  {t("priority", { priority: lead.priority })}
                </StatusBadge>
                <StatusBadge
                  tone={
                    lead.status === "converted"
                      ? "success"
                      : lead.status === "claimed"
                        ? "info"
                        : "neutral"
                  }
                >
                  {t(`status.${lead.status}`)}
                </StatusBadge>
              </div>
              <h3 className="mt-3 break-words text-lg font-bold text-content-strong [overflow-wrap:anywhere]">
                <SalesLeadName lead={lead} pending={pending} onOpen={onOpen} />
              </h3>
              <SalesLeadClaimSummary lead={lead} />
              <SalesLeadSourceSummary lead={lead} />
              {lead.source_kind !== "legacy" ? (
                <p className="mt-1 break-words text-sm text-content-muted [overflow-wrap:anywhere]">
                  {lead.category}
                </p>
              ) : null}
            </div>
            <div className="flex w-full shrink-0 flex-wrap gap-2 empty:hidden sm:w-auto sm:max-w-[52%] sm:justify-end">
              <SalesLeadActions lead={lead} {...actions} />
            </div>
          </div>

          <MetaGrid className="mt-5 grid-cols-1 md:grid-cols-2 xl:grid-cols-2">
            <MetaItem label={t("fields.country")}>
              <MapPin className="size-4 shrink-0" />
              {lead.country}
            </MetaItem>
            {lead.region_timezone?.trim() && (
              <MetaItem label={t("fields.regionTimezone")}>
                <SalesLeadValue value={lead.region_timezone} />
              </MetaItem>
            )}
            <MetaItem label={t("fields.contactToday")}>
              {t(lead.contact_today ? "detail.recommendedToday" : "detail.normalSchedule")}
            </MetaItem>
            {lead.contacts_visible && lead.source_kind === "partner" && lead.public_pricing?.trim() ? (
              <MetaItem label={t("fields.publicPricing")}>
                <SalesLeadValue value={lead.public_pricing} />
              </MetaItem>
            ) : null}
            {lead.status === "claimed" ? (
              <MetaItem label={t("fields.timeRemaining")}>
                <Clock3 className="size-4 shrink-0" />
                {formatLeadCountdown(lead, now, {
                  expired: t("countdown.expired"),
                  daysHours: (days, hours) => t("countdown.daysHours", { days, hours }),
                  hoursMinutes: (hours, minutes) => t("countdown.hoursMinutes", { hours, minutes }),
                })}
              </MetaItem>
            ) : null}
            {lead.assignee_name ? (
              <MetaItem label={t("fields.assignee")}>
                <UserRound className="size-4 shrink-0" />
                {lead.assignee_name}
              </MetaItem>
            ) : null}
            {lead.next_follow_up_at ? (
              <MetaItem label={t("fields.nextFollowUp")}>
                {formatLeadDate(lead.next_follow_up_at, locale)}
              </MetaItem>
            ) : null}
            <MetaItem label={t("fields.sourceDate")}>{lead.latest_source_date}</MetaItem>
          </MetaGrid>
          <div className="mt-4 border-t border-border-subtle pt-4">
            <SalesLeadContactInfo lead={lead} />
          </div>
          {lead.contacts_visible &&
          (lead.customer_profile?.trim() ||
            lead.target_customer?.trim() ||
            lead.recommended_approach?.trim()) ? (
            <MetaGrid className="mt-4 grid-cols-1 md:grid-cols-1 xl:grid-cols-1">
              {lead.customer_profile?.trim() && (
                <MetaItem label={t("fields.customerProfile")}>
                  <SalesLeadValue value={lead.customer_profile} />
                </MetaItem>
              )}
              {lead.target_customer?.trim() && (
                <MetaItem label={t("fields.targetCustomer")}>
                  <SalesLeadValue value={lead.target_customer} />
                </MetaItem>
              )}
              {lead.recommended_approach?.trim() && (
                <MetaItem label={t("fields.recommendedApproach")}>
                  <SalesLeadValue value={lead.recommended_approach} />
                </MetaItem>
              )}
            </MetaGrid>
          ) : null}
        </RecordCard>
      ))}
    </div>
  );
}
