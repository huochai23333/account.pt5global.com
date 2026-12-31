import { AlarmClock, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { classifyFollowups } from "@/lib/sales-lead-followup";
import { loadTeamLead } from "@/lib/wholesale-team-client";
import type { TeamMemberData, TeamPerson } from "@/lib/wholesale-teams";

import { SalesLeadHistorySection } from "../sales-leads/sales-lead-history-section";
import { SalesLeadProgressSection } from "../sales-leads/sales-lead-progress-section";
import { SalesLeadPublicInfo } from "../sales-leads/sales-lead-public-info";
import { formatLeadDate } from "../sales-leads/sales-leads-display";
import { WholesaleDetailGrid } from "../wholesale/wholesale-detail-grid";
import { MemberRead } from "./member-read";
import { MemberRecords } from "./member-records";

type Props = { data: TeamMemberData; person: TeamPerson };

function LeadDetails({ userId, leadId }: { userId: string; leadId: string }) {
  const load = useCallback(() => loadTeamLead(userId, leadId), [userId, leadId]);
  return (
    <MemberRead key={leadId} load={load}>
      {(detail) => (
        <>
          <SalesLeadProgressSection detail={detail} />
          <SalesLeadHistorySection detail={detail} />
          <SalesLeadPublicInfo lead={detail.lead} />
        </>
      )}
    </MemberRead>
  );
}

// 复用线索大厅的上海日界和首联、到期规则。团队只统计已记录为待处理的回复，不读组员邮箱。
function memberSchedule({ data, person }: Props) {
  const rows = classifyFollowups({
    asOf: data.as_of,
    active: data.leads.flatMap((lead) =>
      lead.status === "claimed" && lead.claimed_at && lead.expires_at && lead.current_assignment_id
        ? [
            {
              id: lead.id,
              name: lead.name,
              owner: person.user_id,
              person: person.name,
              assignment: lead.current_assignment_id,
              claimed: lead.claimed_at,
              first: lead.first_contact_at,
              last: lead.last_contact_at,
              next: lead.next_follow_up_at,
              expires: lead.expires_at,
              manualReply: lead.manual_reply,
              mailReply: false,
            },
          ]
        : [],
    ),
    cohorts: [],
    mailStale: false,
    mailUnavailable: true,
  });
  // 明细和名单分开读取。计数、筛选和排序都以这次明细的时间为准，在分页前把逾期最久的排在前面。
  const schedule = new Map(rows.map((row) => [row.id, row]));
  const overdue = [];
  const remaining = [];
  for (const lead of data.leads) {
    const row = schedule.get(lead.id);
    if (row?.overdue && row.next) overdue.push({ lead, due: Date.parse(row.next) });
    else remaining.push(lead);
  }
  overdue.sort((a, b) => a.due - b.due);
  return {
    schedule,
    overdueCount: overdue.length,
    leads: [...overdue.map(({ lead }) => lead), ...remaining],
  };
}

export function MemberLeads({
  data,
  person,
  filter,
  onFilterChange,
}: Props & { filter: string; onFilterChange: (value: string) => void }) {
  const t = useTranslations("Teams.member");
  const teamText = useTranslations("Teams.ui");
  const leadText = useTranslations("SalesLeads");
  const locale = useLocale();
  const [source, setSource] = useState("");
  const { schedule, overdueCount, leads } = useMemo(
    () => memberSchedule({ data, person }),
    [data, person],
  );
  const onlyOverdue = filter === "overdue";
  const overdueLabel = teamText("overdueCount", { count: overdueCount });
  const filters = [
    { value: "", label: t("allLeads") },
    ...["claimed", "converted"].map((value) => ({
      value,
      label: `${leadText(`status.${value}`)} (${data.leads.filter((lead) => lead.status === value).length})`,
    })),
    { value: "today", label: leadText("followup.today") },
    { value: "late", label: t("late") },
    { value: "overdue", label: overdueLabel },
    { value: "expiring", label: t("expiring") },
    { value: "reply", label: t("reply") },
  ];

  return (
    <MemberRecords
      records={leads}
      placeholder={t("searchLeads")}
      fields={(lead) => [
        lead.name,
        lead.primary_source_lead_id,
        lead.email,
        lead.phone,
        lead.whatsapp,
        lead.public_contact,
        lead.country,
        lead.website_url,
        leadText(`sources.${lead.source_kind}`),
        lead.source_kind === "legacy" ? lead.customer_stage : lead.category,
      ]}
      filterKey={source + filter}
      filters={
        <>
          <div className="min-w-0 flex-1 basis-40">
            <Select
              aria-label={leadText("filters.source")}
              controlSize="compact"
              value={source}
              onValueChange={setSource}
              options={[
                { value: "", label: leadText("followup.scope") },
                ...["partner", "legacy", "discord"].map((value) => ({
                  value,
                  label: leadText(`sources.${value}`),
                })),
              ]}
            />
          </div>
          <div className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-2 sm:basis-80">
            <Select
              aria-label={t("filterFollowUp")}
              className={onlyOverdue ? "flex-1 [&_[data-slot=select]]:text-status-danger" : "flex-1 basis-48"}
              controlSize="compact"
              value={filter}
              onValueChange={onFilterChange}
              options={filters}
            />
            {(overdueCount > 0 || onlyOverdue) && (
              <Button
                aria-label={onlyOverdue ? t("clearOverdue") : undefined}
                className={onlyOverdue ? undefined : "max-sm:w-full"}
                data-testid="team-member-overdue"
                onClick={() => onFilterChange(onlyOverdue ? "" : "overdue")}
                size={onlyOverdue ? "icon-compact" : "compact"}
                title={onlyOverdue ? t("clearOverdue") : undefined}
                type="button"
                variant="outline"
              >
                {onlyOverdue ? (
                  <X aria-hidden />
                ) : (
                  <>
                    <AlarmClock aria-hidden />
                    {overdueLabel}
                  </>
                )}
              </Button>
            )}
          </div>
        </>
      }
      include={(lead) => {
        if (source && source !== lead.source_kind) return false;
        const row = schedule.get(lead.id);
        if (!filter || lead.status === filter) return true;
        if (!row) return false;
        if (onlyOverdue) return row.overdue;
        return Object.entries(row.flags).some(([key, value]) => key === filter && value);
      }}
      render={(lead) => {
        const row = schedule.get(lead.id);
        return {
          title: lead.name,
          subtitle: [
            `${leadText("fields.sourceId")} ${lead.primary_source_lead_id}`,
            lead.country,
            leadText("priority", { priority: lead.priority }),
            lead.last_contact_at &&
              t("lastContact", { time: formatLeadDate(lead.last_contact_at, locale) }),
            lead.last_outcome && leadText(`outcomes.${lead.last_outcome}`),
          ]
            .filter(Boolean)
            .join(" · "),
          badges: (
            <>
              {row?.overdue && <StatusBadge tone="danger">{t("overdue")}</StatusBadge>}
              <StatusBadge>{leadText(`sources.${lead.source_kind}`)}</StatusBadge>
              <StatusBadge tone={lead.status === "converted" ? "success" : "info"}>
                {leadText(`status.${lead.status}`)}
              </StatusBadge>
            </>
          ),
          summary: row && (
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-5">
              {row.flags.late ? (
                <StatusBadge tone="danger">{t("late")}</StatusBadge>
              ) : (
                !row.first && (
                  <span>
                    {leadText("followup.firstDue", {
                      time: formatLeadDate(new Date(row.firstDue).toISOString(), locale),
                    })}
                  </span>
                )
              )}
              {row.flags.reply && <StatusBadge tone="warning">{t("reply")}</StatusBadge>}
              {row.next && (
                <span
                  className={
                    row.overdue ? "font-semibold text-status-danger" : "text-content-strong"
                  }
                >
                  {row.overdue
                    ? t("scheduledFollowUp", { time: formatLeadDate(row.next, locale) })
                    : leadText("followup.next", { time: formatLeadDate(row.next, locale) })}
                </span>
              )}
              <span
                className={
                  row.flags.expiring ? "font-semibold text-status-warning" : "text-content-muted"
                }
              >
                {t("claimExpires", { time: formatLeadDate(row.expires, locale) })}
              </span>
            </span>
          ),
          details: <LeadDetails key={lead.updated_at} userId={person.user_id} leadId={lead.id} />,
        };
      }}
    />
  );
}

export function MemberCustomers({ data, person }: Props) {
  const t = useTranslations("Teams.member");
  const locale = useLocale();
  const directory = useTranslations("WholesaleBusiness.directoryUi");
  // 只允许展开同一成员查询返回的关联线索，不通过客户编号推断其他业务员的线索。
  const linked = new Map(
    data.leads.filter((lead) => lead.customer_id).map((lead) => [lead.customer_id, lead]),
  );
  return (
    <MemberRecords
      records={data.customers}
      placeholder={t("searchCustomers")}
      fields={(customer) => [
        customer.unique_name,
        ...customer.other_names,
        customer.source,
        customer.contact_details,
        customer.notes,
      ]}
      render={(customer) => {
        const lead = linked.get(customer.id);
        return {
          title: customer.unique_name,
          badges: <StatusBadge>{directory(`customerKinds.${customer.customer_kind}`)}</StatusBadge>,
          subtitle: [
            customer.source,
            t("created", { time: formatLeadDate(customer.created_at, locale) }),
          ]
            .filter(Boolean)
            .join(" · "),
          details: (
            <>
              <WholesaleDetailGrid
                rows={[
                  {
                    label: t("contact"),
                    value: (
                      <span className="whitespace-pre-wrap">{customer.contact_details || "—"}</span>
                    ),
                  },
                  { label: t("otherNames"), value: customer.other_names.join(" · ") || "—" },
                  { label: t("owner"), value: person.name },
                  { label: t("source"), value: customer.source || "—" },
                  { label: t("updated"), value: formatLeadDate(customer.updated_at, locale) },
                  {
                    label: t("account"),
                    value: t(customer.registered_user_id ? "linked" : "unlinked"),
                  },
                  {
                    label: t("notes"),
                    value: <span className="whitespace-pre-wrap">{customer.notes || "—"}</span>,
                  },
                ]}
              />
              {lead && (
                <>
                  <h4 className="font-bold text-content-strong">
                    {t("linkedLead", { name: lead.name })}
                  </h4>
                  <LeadDetails key={lead.updated_at} userId={person.user_id} leadId={lead.id} />
                </>
              )}
            </>
          ),
        };
      }}
    />
  );
}
