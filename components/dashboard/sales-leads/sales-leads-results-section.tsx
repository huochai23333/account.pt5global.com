import { ArrowDownNarrowWide, UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { DashboardListSection } from "@/components/dashboard/dashboard-section-panel";
import { DashboardSegmentedTabs } from "@/components/dashboard/dashboard-segmented-tabs";
import { Button } from "@/components/ui/button";
import { ChoiceField } from "@/components/ui/form-controls";
import { DashboardPaginationFooter } from "../dashboard-collection-section";
import { getDashboardPaginationState } from "@/lib/dashboard-pagination";
import type { SalesLead } from "@/lib/sales-leads-types";
import { SalesLeadCards } from "./sales-lead-cards";
import { SalesLeadList } from "./sales-lead-list";
import { SalesLeadRules } from "./sales-lead-rules";
import { SalesLeadSourceFilters } from "./sales-lead-source";
import { SalesLeadsToolbar } from "./sales-leads-toolbar";
import type { useSalesLeadsPage } from "./use-sales-leads-page";
import type { useSalesLeadsDisplay } from "./use-sales-leads-display";

// 两种布局共用错误、空结果、筛选和分页，切换仅改变同一批数据的呈现方式。
export function SalesLeadsResultsSection({
  view,
  display,
  onConvert,
}: {
  view: ReturnType<typeof useSalesLeadsPage>;
  display: ReturnType<typeof useSalesLeadsDisplay>;
  onConvert: (lead: SalesLead) => void;
}) {
  const t = useTranslations("SalesLeads");
  const Presentation = display.mode === "card" ? SalesLeadCards : SalesLeadList;
  const claimedBoard = view.board === "mine" || view.board === "all_claimed";
  const filteredEmpty = Boolean(
    view.search.trim() || view.customerStage ||
    (view.board === "all_claimed" && view.assigneeUserId) ||
    (claimedBoard && view.pendingEmailOnly),
  );
  const firstUse =
    view.board === "mine" &&
    view.data.totalCount === 0 &&
    !filteredEmpty;
  // 线索原本按偏移量查询；显示层统一转换为每页二十条的页码和范围。
  const pagination = getDashboardPaginationState(
    view.data.totalCount,
    Math.floor(view.data.offset / 20) + 1,
  );
  return (
    <DashboardListSection
      ariaLabel={t("list.title")}
      className="p-3 sm:p-4 xl:p-5"
      actions={
        <>
          <SalesLeadsToolbar
            search={view.search}
            limitedSearch={!view.data.canManage && view.board === "hall"}
            onSearch={view.setSearch}
            showAssignee={view.data.canManage && view.board === "all_claimed"}
            assignee={view.assigneeUserId}
            onAssignee={view.setAssigneeUserId}
            people={view.data.salespeople}
            mode={display.mode}
            onMode={display.setMode}
          />
          <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <SalesLeadSourceFilters
              source={view.sourceKind}
              onSource={view.setSource}
              stage={view.customerStage}
              onStage={view.setStage}
            />
            <SalesLeadRules limits={view.data.dailyLimits} />
          </div>
          <DashboardSegmentedTabs
            compact
            className="sm:grid-cols-3"
            onChange={view.setBoard}
            options={display.boardOptions}
            pendingValue={view.loading ? view.board : null}
            value={view.board}
          />
          {claimedBoard ? (
            <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-2">
              <p className="flex min-w-0 flex-1 items-center gap-1.5 text-xs text-content-muted">
                <ArrowDownNarrowWide className="size-4 shrink-0" aria-hidden="true" />
                {t("list.claimOrder")}
              </p>
              <ChoiceField
                checked={view.pendingEmailOnly}
                data-testid="sales-lead-pending-email-only"
                label={t("filters.pendingEmailOnly")}
                onChange={(event) => view.setPendingEmailOnly(event.target.checked)}
                rootClassName="min-h-11 gap-2 rounded-control-default px-3 py-2.5 has-checked:border-primary has-checked:bg-surface-brand-soft"
              />
            </div>
          ) : null}
        </>
      }
    >
      {view.error && !view.action ? (
        <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-record-card border border-status-danger-border bg-status-danger-soft px-4 py-3 text-sm text-status-danger">
          {t(t.has(`errors.${view.error}`) ? `errors.${view.error}` : "errors.unknown")}
          {view.loadError ? (
            <Button type="button" size="compact" variant="outline" onClick={() => void view.refresh()}>
              {t("states.retry")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="min-w-0" data-testid="sales-lead-list">
        {view.data.items.length ? (
          <Presentation
            canManage={view.data.canManage}
            items={view.data.items}
            now={display.now}
            onClaim={(id) => void view.claim(id)}
            onConvert={onConvert}
            onOpen={(lead, suggest) => void view.openDetail(lead, suggest)}
            pending={view.actionPending}
          />
        ) : view.loading ? (
          <p className="py-6 text-center text-sm text-content-muted" role="status">{t("states.loading")}</p>
        ) : !view.error ? (
          <div className="flex min-h-48 flex-col items-center justify-center text-center">
            <UsersRound className="size-8 text-content-subtle" />
            <p className="mt-3 font-semibold text-content-strong">
              {t(firstUse ? "states.firstUseTitle" : "states.emptyTitle")}
            </p>
            <p className="mt-1 text-sm text-content-muted">
              {t(firstUse ? "states.firstUseDescription" : "states.emptyDescription")}
            </p>
            {firstUse ? (
              <Button className="mt-4" onClick={() => view.setBoard("hall")} type="button">
                {t("states.openHall")}
              </Button>
            ) : filteredEmpty ? (
              <Button
                className="mt-4"
                onClick={view.clearFilters}
                type="button"
                variant="outline"
              >
                {t("states.clearSearch")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <DashboardPaginationFooter
        {...pagination}
        pending={view.loading || view.actionPending !== null || view.syncing}
        onPreviousPage={() => void view.refresh(Math.max(0, view.data.offset - 20))}
        onNextPage={() => void view.refresh(view.data.offset + 20)}
      />
    </DashboardListSection>
  );
}
