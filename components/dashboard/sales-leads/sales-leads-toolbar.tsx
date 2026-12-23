import { LayoutGrid, List } from "lucide-react";
import { useTranslations } from "next-intl";
import { DashboardSearchInput } from "@/components/dashboard/dashboard-section-panel";
import { InteractiveButton } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import type { SalesLeadPerson } from "@/lib/sales-leads-types";
import type { SalesLeadViewMode } from "./use-sales-leads-display";

// 搜索、人员筛选和展示切换共用可换行工具栏，窄屏不为隐藏的筛选预留空列。
export function SalesLeadsToolbar({
  search,
  limitedSearch,
  onSearch,
  showAssignee,
  assignee,
  people,
  onAssignee,
  mode,
  onMode,
}: {
  search: string;
  limitedSearch: boolean;
  onSearch: (value: string) => void;
  showAssignee: boolean;
  assignee: string | null;
  people: SalesLeadPerson[];
  onAssignee: (value: string | null) => void;
  mode: SalesLeadViewMode;
  onMode: (mode: SalesLeadViewMode) => void;
}) {
  const t = useTranslations("SalesLeads");
  return (
    <div className="flex w-full min-w-0 flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1 basis-48 sm:basis-64">
        <DashboardSearchInput
          ariaLabel={t("filters.searchLabel")}
          onChange={onSearch}
          placeholder={t(limitedSearch ? "filters.searchLimited" : "filters.searchPlaceholder")}
          value={search}
        />
      </div>
      {showAssignee ? (
        <div className="min-w-0 basis-full sm:w-52 sm:basis-auto">
          <Select
            aria-label={t("filters.assignee")}
            controlSize="compact"
            onValueChange={(value) => onAssignee(value || null)}
            options={[
              { value: "", label: t("filters.allSalespeople") },
              ...people.map((person) => ({ value: person.user_id, label: person.name })),
            ]}
            value={assignee ?? ""}
          />
        </div>
      ) : null}
      <div aria-label={t("view.label")} className="flex shrink-0" role="group">
        {(["list", "card"] as const).map((key) => {
          const Icon = key === "list" ? List : LayoutGrid;
          return (
            <InteractiveButton
              key={key}
              aria-pressed={mode === key}
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-control-default px-2 text-sm text-content-muted hover:text-primary aria-pressed:bg-surface-brand-soft aria-pressed:font-semibold aria-pressed:text-primary sm:px-3"
              onClick={() => onMode(key)}
              title={t(`view.${key}`)}
              type="button"
            >
              <Icon className="size-4" aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">{t(`view.${key}`)}</span>
            </InteractiveButton>
          );
        })}
      </div>
    </div>
  );
}
