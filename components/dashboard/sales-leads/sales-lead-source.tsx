import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import type { SalesLead, SalesLeadSource, SalesLeadStage } from "@/lib/sales-leads-types";

const stages = {
  未分组: "ungrouped",
  询盘客户: "inquiry",
  样单客户: "sample",
  成交客户: "purchased",
  复购客户: "repeat",
} as const satisfies Record<SalesLeadStage, string>;

export function SalesLeadSourceFilters({
  source,
  onSource,
  stage,
  onStage,
}: {
  source: SalesLeadSource;
  onSource: (source: SalesLeadSource) => void;
  stage: SalesLeadStage | null;
  onStage: (stage: SalesLeadStage | null) => void;
}) {
  const t = useTranslations("SalesLeads");
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-3">
      <div aria-label={t("filters.source")} className="flex min-w-0 flex-wrap gap-2" role="group">
        {(["partner", "discord", "legacy"] as const).map((key) => (
          <Button
            aria-pressed={source === key}
            data-testid={`lead-source-${key}`}
            key={key}
            onClick={() => onSource(key)}
            size="compact"
            type="button"
            variant={source === key ? "primary" : "outline"}
            wrap
          >
            {t(`sources.${key}`)}
          </Button>
        ))}
      </div>
      {source === "legacy" ? (
        <div className="w-full sm:w-56">
          <Select<SalesLeadStage | "">
            aria-label={t("filters.customerStage")}
            controlSize="compact"
            onValueChange={(value) => onStage(value || null)}
            options={[
              { value: "", label: t("filters.allStages") },
              ...(Object.keys(stages) as SalesLeadStage[]).map((value) => ({
                value,
                label: t(`stages.${stages[value]}`),
              })),
            ]}
            value={stage ?? ""}
          />
        </div>
      ) : null}
    </div>
  );
}

export function SalesLeadSourceSummary({ lead }: { lead: SalesLead }) {
  const t = useTranslations("SalesLeads");
  const info = lead.source_kind === "discord" ? lead.discord_info : null;
  const stage =
    lead.customer_stage && Object.hasOwn(stages, lead.customer_stage)
      ? stages[lead.customer_stage as SalesLeadStage]
      : null;
  return (
    <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2 break-words text-xs text-content-muted [overflow-wrap:anywhere]">
      <StatusBadge tone="neutral">{t(`sources.${lead.source_kind ?? "partner"}`)}</StatusBadge>
      {lead.source_kind === "legacy" ? (
        <span>{stage ? t(`stages.${stage}`) : t("detail.notProvided")}</span>
      ) : null}
      {info?.language ? <span>{info.language}</span> : null}
      {info?.members != null ? <span>{t("discord.members", { count: info.members })}</span> : null}
      {info?.online != null ? <span>{t("discord.online", { count: info.online })}</span> : null}
    </div>
  );
}
