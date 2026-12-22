import { useLocale, useTranslations } from "next-intl";
import type { SalesLeadPageData } from "@/lib/sales-leads-types";
import type { OperationStatus } from "@/lib/operation-runs";
import { cn } from "@/lib/utils";
import { formatLeadDate } from "./sales-leads-display";

// 只从内部错误中提取固定格式日期；原始异常文本不直接显示给业务人员。
export function SalesLeadsSyncStatus({
  data,
  syncNotice,
}: {
  data: SalesLeadPageData;
  syncNotice: OperationStatus | "confirming" | null;
}) {
  const t = useTranslations("SalesLeads");
  const locale = useLocale();
  if (!data.canManage) return null;
  // 国际站线索只通过内部批次导入，不使用每日同步任务的成功时间、错误或重试状态。
  if (data.sourceKind === "legacy") {
    const latest = data.recentImportRuns.find((run) =>
      run.source_file_path.startsWith("legacy/") && run.status === "success");
    return latest ? (
      <p className="text-sm text-content-muted">
        {t("sync.legacyImported", { time: formatLeadDate(latest.finished_at ?? latest.started_at, locale) })}
      </p>
    ) : null;
  }
  const error = data.syncState?.last_error;
  const dates = [
    ...new Set(
      Array.from(
        error?.matchAll(/source_json_missing:(\d{4}-\d{2}-\d{2})/g) ?? [],
        (match) => match[1],
      ),
    ),
  ];
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2 rounded-record-card border border-border-subtle bg-surface-inset px-4 py-3 text-sm text-content-muted">
      <span>
        {t("sync.scope")} ·{" "}
        {t("sync.lastSuccess")}:{" "}
        {formatLeadDate(data.syncState?.last_successful_at ?? null, locale)}
      </span>
      <span>
        {t("sync.recentRuns")}: {data.recentImportRuns.length}
      </span>
      {error ? (
        <span className="min-w-0 break-words text-status-danger [overflow-wrap:anywhere]">
          {dates.length ? t("sync.missingSource", { dates: dates.join(", ") }) : t("sync.failed")}
        </span>
      ) : null}
      {syncNotice ? (
        <span
          className={cn(
            "min-w-0 break-words font-medium [overflow-wrap:anywhere]",
            syncNotice === "succeeded"
              ? "text-status-success"
              : syncNotice === "queued" || syncNotice === "running" || syncNotice === "confirming"
                ? "text-brand-hover"
                : "text-status-danger",
          )}
        >
          {t(`sync.result.${syncNotice}`)}
        </span>
      ) : null}
    </div>
  );
}
