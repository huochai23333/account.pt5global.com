"use client";

import { useId, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Button, InteractiveButton } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import type { SalesLead } from "@/lib/sales-leads-types";
import { canSuggestLeadReturn, formatLeadCountdown, formatLeadDate } from "./sales-leads-display";
import { SalesLeadPublicInfo } from "./sales-lead-public-info";
import { SalesLeadContactInfo } from "./sales-lead-contact-info";
import { SalesLeadSourceSummary } from "./sales-lead-source";
import { SalesLeadValue } from "./sales-lead-value";

export type SalesLeadPresentationProps = {
  canManage: boolean;
  now: number;
  pending: string | null;
  onClaim: (id: string) => void;
  onOpen: (lead: SalesLead, suggest?: boolean) => void;
  onConvert: (lead: SalesLead) => void;
};

type LeadRowProps = SalesLeadPresentationProps & { lead: SalesLead };

// 只展示本次认领的发件凭证。没有收到明确结果时，不能把未知状态标为待发。
export function SalesLeadClaimSummary({ lead }: { lead: SalesLead }) {
  const t = useTranslations("SalesLeads");
  const locale = useLocale();
  if (lead.status !== "claimed" || !lead.contacts_visible) return null;
  return (
    <div
      className="mt-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5"
      data-testid={`sales-lead-claim-${lead.id}`}
    >
      {typeof lead.has_sent_email === "boolean" ? (
        <StatusBadge tone={lead.has_sent_email ? "success" : "warning"}>
          {t(lead.has_sent_email ? "outcomes.mail_sent" : "list.noSentEmail")}
        </StatusBadge>
      ) : null}
      {lead.claimed_at ? (
        <span className="text-xs leading-5 text-content-muted">
          {t("fields.claimedAt")}{" "}
          <time className="inline-block tabular-nums text-content-strong" dateTime={lead.claimed_at}>
            {formatLeadDate(lead.claimed_at, locale)}
          </time>
        </span>
      ) : null}
    </div>
  );
}

// 同一条线索只有一个详情入口。待审核时用明确的审核按钮，其余状态由名称打开详情。
export function SalesLeadName({
  lead,
  pending,
  onOpen,
}: Pick<LeadRowProps, "lead" | "pending" | "onOpen">) {
  const t = useTranslations("SalesLeads");
  if (lead.status === "pending") return lead.name || t("detail.notProvided");
  return (
    <InteractiveButton
      aria-haspopup="dialog"
      className="min-h-11 max-w-full rounded-control-default text-left font-bold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary [overflow-wrap:anywhere] xl:min-h-8"
      disabled={pending === lead.id}
      focusableWhenDisabled
      onClick={() => onOpen(lead)}
      title={t("actions.details")}
      type="button"
    >
      {lead.name?.trim() || t("actions.details")}
    </InteractiveButton>
  );
}

// 卡片与表格共享当前状态允许的操作；行内展开仅属于表格。
export function SalesLeadActions({
  lead,
  canManage,
  now,
  pending,
  onClaim,
  onOpen,
  onConvert,
}: LeadRowProps) {
  const t = useTranslations("SalesLeads");
  return (
    <>
      {lead.status === "claimed" && lead.contacts_visible ? (
        <Button
          data-testid={`convert-lead-${lead.id}`}
          disabled={
            pending === lead.id ||
            !lead.expires_at ||
            new Date(lead.expires_at).getTime() <= now
          }
          onClick={() => onConvert(lead)}
          size="compact"
          wrap
        >
          {t("actions.addCustomer")}
        </Button>
      ) : null}
      {lead.status === "hall" ? (
        <Button
          data-testid={`claim-lead-${lead.id}`}
          disabled={pending === lead.id}
          loading={pending === lead.id}
          onClick={() => onClaim(lead.id)}
          size="compact"
          wrap
        >
          {t(canManage ? "actions.claimForMe" : "actions.claim")}
        </Button>
      ) : null}
      {canSuggestLeadReturn(lead, now) ? (
        <Button
          data-testid={`suggest-lead-${lead.id}`}
          disabled={pending !== null}
          focusableWhenDisabled
          onClick={() => onOpen(lead, true)}
          size="compact"
          variant="outline"
          wrap
        >
          {t("actions.suggest")}
        </Button>
      ) : null}
      {lead.status === "pending" ? (
        <Button
          aria-haspopup="dialog"
          disabled={pending === lead.id}
          focusableWhenDisabled
          onClick={() => onOpen(lead)}
          size="compact"
          wrap
        >
          {t("actions.review")}
        </Button>
      ) : null}
    </>
  );
}

function Cell({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <td className="block min-w-0 px-3 py-2 align-top xl:table-cell xl:py-4">
      {label ? (
        <span className="mb-1 block text-xs text-content-muted xl:sr-only">{label}</span>
      ) : null}
      {children}
    </td>
  );
}

// 行内展开只使用已读取的公开字段，不请求联系历史；认领和详情复用页面回调。
export function SalesLeadListRow(props: LeadRowProps) {
  const { lead, now, pending, onOpen } = props;
  const t = useTranslations("SalesLeads");
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const id = useId();
  return (
    <>
      <tr
        className="grid min-w-0 grid-cols-1 border-t border-border-subtle py-3 first:border-t-0 md:grid-cols-2 xl:table-row xl:py-0"
        data-testid={`sales-lead-row-${lead.id}`}
      >
        <Cell>
          <h3 className="break-words font-bold text-content-strong [overflow-wrap:anywhere]">
            <SalesLeadName lead={lead} pending={pending} onOpen={onOpen} />
          </h3>
          <SalesLeadClaimSummary lead={lead} />
          <SalesLeadSourceSummary lead={lead} />
          {lead.source_kind !== "legacy" ? (
            <p className="mt-1 break-words text-sm text-content-muted [overflow-wrap:anywhere]">
              {lead.category}
            </p>
          ) : null}
          {lead.contacts_visible && lead.customer_profile?.trim() ? (
            <>
              <p className="mt-2 text-xs text-content-muted">{t("fields.customerProfile")}</p>
              <p
                className="line-clamp-2 break-words text-sm leading-6 [overflow-wrap:anywhere]"
                data-testid="profile-summary"
              >
                {lead.customer_profile.trim()}
              </p>
            </>
          ) : null}
        </Cell>
        <Cell label={t("list.location")}>
          <p className="break-words [overflow-wrap:anywhere]">{lead.country}</p>
          {lead.region_timezone?.trim() && (
            <div className="text-xs text-content-muted">
              <SalesLeadValue value={lead.region_timezone} />
            </div>
          )}
        </Cell>
        <Cell label={t("list.priorityStatus")}>
          <div className="flex flex-wrap gap-2">
            <StatusBadge
              tone={
                lead.priority === "A" ? "danger" : lead.priority === "B" ? "warning" : "neutral"
              }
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
        </Cell>
        <Cell label={t("list.contacts")}>
          <SalesLeadContactInfo lead={lead} compact />
        </Cell>
        <Cell label={t("list.followUp")}>
          <dl className="space-y-2 break-words [overflow-wrap:anywhere]">
            {lead.assignee_name ? (
              <div>
                <dt className="text-xs text-content-muted">{t("fields.assignee")}</dt>
                <dd>{lead.assignee_name}</dd>
              </div>
            ) : null}
            {lead.status === "claimed" ? (
              <div>
                <dt className="text-xs text-content-muted">{t("fields.timeRemaining")}</dt>
                <dd>
                  {formatLeadCountdown(lead, now, {
                    expired: t("countdown.expired"),
                    daysHours: (days, hours) => t("countdown.daysHours", { days, hours }),
                    hoursMinutes: (hours, minutes) =>
                      t("countdown.hoursMinutes", { hours, minutes }),
                  })}
                </dd>
              </div>
            ) : null}
            {lead.next_follow_up_at ? (
              <div>
                <dt className="text-xs text-content-muted">{t("fields.nextFollowUp")}</dt>
                <dd>{formatLeadDate(lead.next_follow_up_at, locale)}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs text-content-muted">{t("fields.sourceDate")}</dt>
              <dd>{lead.latest_source_date}</dd>
            </div>
          </dl>
        </Cell>
        <Cell label={t("list.actions")}>
          <div className="flex min-w-0 flex-wrap gap-2 xl:flex-col xl:items-stretch">
            <SalesLeadActions {...props} />
            <Button
              aria-controls={`${id}-public`}
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
              size="compact"
              variant="ghost"
              wrap
            >
              {expanded ? (
                <ChevronUp className="size-4 shrink-0" />
              ) : (
                <ChevronDown className="size-4 shrink-0" />
              )}
              {t(expanded ? "view.collapse" : "view.expand")}
            </Button>
          </div>
        </Cell>
      </tr>
      <tr className={expanded ? "block xl:table-row" : "hidden"}>
        <td className="block min-w-0 p-3 xl:table-cell" colSpan={6}>
          <div
            className="min-w-0 space-y-6 rounded-record-card border border-border-subtle bg-surface-inset p-4"
            id={`${id}-public`}
          >
            {expanded ? <SalesLeadPublicInfo lead={lead} /> : null}
          </div>
        </td>
      </tr>
    </>
  );
}
