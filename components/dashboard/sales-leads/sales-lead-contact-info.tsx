import { useTranslations } from "next-intl";

import { MetaGrid, MetaItem } from "@/components/ui/data-display";
import type { SalesLead, SalesLeadChannel } from "@/lib/sales-leads-types";

import { SalesLeadValue } from "./sales-lead-value";

export function leadChannelLabels(lead: SalesLead, t: ReturnType<typeof useTranslations<"SalesLeads">>) {
  const entry = lead.source_kind === "discord" && lead.discord_info?.entry_kind;
  return {
    email: t("fields.email"),
    phone: t("fields.phone"),
    whatsapp: t("fields.whatsapp"),
    website_url: t("fields.website"),
    public_contact: t(lead.source_kind === "legacy" ? "fields.customerAccount" : "fields.publicContact"),
    community_url: entry && lead.contacts_visible ? t(`discord.${entry}`) : t("fields.community"),
    source_url: t("fields.sourceUrl"),
  } satisfies Record<SalesLeadChannel, string>;
}

// 摘要、卡片、展开资料和详情共用同一套展示权限，未授权的行只读取固定渠道名。
export function SalesLeadContactInfo({ lead, compact = false }: { lead: SalesLead; compact?: boolean }) {
  const t = useTranslations("SalesLeads");
  const labels = leadChannelLabels(lead, t);
  const channels = Object.keys(labels) as SalesLeadChannel[];
  if (!lead.contacts_visible) {
    const available = channels.filter((key) => lead.contact_channels?.includes(key));
    if (!available.length)
      return <span className="text-sm text-content-muted">{t("detail.noContactDetails")}</span>;
    return (
      <div className="min-w-0 text-sm">
        <ul className="flex flex-wrap gap-x-3 gap-y-1 break-words font-medium [overflow-wrap:anywhere]">
          {available.map((key) => (
            <li key={key}>{labels[key]}</li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-content-muted">{t("detail.claimForContacts")}</p>
      </div>
    );
  }
  const summary = channels.filter((key) => key !== "source_url" && lead[key]?.trim());
  if (!summary.length && lead.source_kind === "legacy") {
    return <span className="text-sm text-content-muted">{t("detail.noContactDetails")}</span>;
  }
  function value(key: SalesLeadChannel) {
    if (key === "public_contact" && lead.source_kind === "legacy") {
      return (
        <span className="break-words whitespace-pre-wrap [overflow-wrap:anywhere]">{lead[key]}</span>
      );
    }
    const kind = key === "email" || key === "phone" || key === "whatsapp" ? key : "web";
    return <SalesLeadValue kind={kind} value={lead[key]} />;
  }
  if (compact) {
    return summary.length ? (
      <dl className="space-y-2">
        {summary.map((key) => (
          <div className="min-w-0" key={key}>
            <dt className="text-xs text-content-muted">{labels[key]}</dt>
            <dd className="line-clamp-2 min-w-0">{value(key)}</dd>
          </div>
        ))}
      </dl>
    ) : (
      <span>{t("detail.notProvided")}</span>
    );
  }
  return (
    <MetaGrid className="grid-cols-1 md:grid-cols-2 xl:grid-cols-2">
      {channels
        .filter(
          (key) => key !== "source_url" && (lead.source_kind === "partner" || summary.includes(key)),
        )
        .map((key) => (
          <MetaItem key={key} label={labels[key]}>
            {value(key)}
          </MetaItem>
        ))}
      {!summary.length && lead.source_kind !== "partner" ? <span>{t("detail.notProvided")}</span> : null}
    </MetaGrid>
  );
}
