import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import type { DailyLimits } from "@/lib/sales-leads-types";

// 所有屏幕都常显额度和期限，展开后才占用整行展示完整规则。
export function SalesLeadRules({ limits }: { limits: DailyLimits | null }) {
  const t = useTranslations("SalesLeads.rules");
  return (
    <details
      className="group/rules min-w-0 text-sm leading-6 open:basis-full"
      data-testid="sales-lead-rules"
    >
      <summary
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-control-default text-xs text-content-muted focus-visible:ring-4 focus-visible:ring-ring"
      >
        <span>
          <strong className="text-primary">{t("title")}</strong> · {limits ? t("summary", limits) : t("unavailable")}
        </span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/rules:rotate-180" />
      </summary>
      <dl>
        <dt className="font-semibold text-content-strong">{t("claimPeriod.title")}</dt>
        <dd className="text-content-muted">{t("claimPeriod.description")}</dd>
      </dl>
      <p className="my-2 text-content-muted">
        {limits && t("daily", limits)} {t("shared")}
      </p>
    </details>
  );
}
