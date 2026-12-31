import { useLocale, useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import { Button } from "@/components/ui/button";
import { loadTeamMember } from "@/lib/wholesale-team-client";
import type { TeamPerson } from "@/lib/wholesale-teams";

import { DashboardDialog } from "../dashboard-dialog";
import { formatLeadDate } from "../sales-leads/sales-leads-display";
import { MemberCustomers, MemberLeads } from "./member-leads";
import { MemberCommissions, MemberOrders } from "./member-orders";
import { MemberRead } from "./member-read";

const sections = ["leads", "customers", "orders", "commissions"] as const;
type Section = (typeof sections)[number];

export function MemberDialog({
  person,
  initialLeadFilter,
  onClose,
  start,
  end,
}: {
  person: TeamPerson;
  initialLeadFilter?: "overdue";
  onClose: () => void;
  start?: string;
  end?: string;
}) {
  const t = useTranslations("Teams.member");
  const locale = useLocale();
  const [section, setSection] = useState<Section>("leads");
  // 从逾期数字进入后，切换分类再回来时保留用户最后选择的状态筛选。
  const [leadFilter, setLeadFilter] = useState<string>(initialLeadFilter ?? "");
  const load = useCallback(
    () => loadTeamMember(person.user_id, start, end),
    [person.user_id, start, end],
  );
  const range = start || end ? t("range", { start: start || "…", end: end || "…" }) : t("allTime");
  const identity = [
    person.email,
    person.joined_at && t("joined", { time: formatLeadDate(person.joined_at, locale) }),
    t("readOnly"),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <DashboardDialog
      open
      title={t("title", { name: person.name })}
      description={identity}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      contentClassName="px-4 py-4 sm:px-8 sm:py-5"
    >
      <MemberRead key={JSON.stringify([person.user_id, start, end])} load={load} refreshOnFocus>
        {(data) => (
          <div className="min-w-0 space-y-4">
            <div
              aria-label={t("switchSection")}
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
              role="group"
            >
              {sections.map((key) => (
                <Button
                  key={key}
                  aria-pressed={section === key}
                  className="min-w-0"
                  data-testid={`team-member-${key}`}
                  onClick={() => setSection(key)}
                  size="compact"
                  type="button"
                  variant={section === key ? "primary" : "outline"}
                  wrap
                >
                  {t(key, { count: data[key].length })}
                </Button>
              ))}
            </div>
            {(section === "orders" || section === "commissions") && (
              <p className="text-sm leading-6 text-content-muted">{range}</p>
            )}
            {section === "leads" && (
              <MemberLeads data={data} person={person} filter={leadFilter} onFilterChange={setLeadFilter} />
            )}
            {section === "customers" && <MemberCustomers data={data} person={person} />}
            {section === "orders" && <MemberOrders data={data} person={person} />}
            {section === "commissions" && <MemberCommissions data={data} person={person} />}
          </div>
        )}
      </MemberRead>
    </DashboardDialog>
  );
}
