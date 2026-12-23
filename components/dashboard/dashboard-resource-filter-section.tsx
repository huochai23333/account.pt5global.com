"use client";

import { useId, useRef, useState, type ReactNode } from "react";

import { ChevronDown, RefreshCcw } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "../ui/button";
import {
  DashboardFilterField,
  DashboardFilterPanel,
  DashboardSearchInput,
  DashboardSectionPanel,
} from "./dashboard-section-panel";

/** 简单目录只需要一行搜索和一至两个筛选项，避免在列表里再嵌一整张筛选卡。 */
export function DashboardDirectoryFilters({
  activeCount,
  children,
  primaryFilter,
  hasOtherFilters = false,
  onReset,
  onSearch,
  placeholder,
  search,
  searchLabel,
}: {
  activeCount: number;
  children: ReactNode;
  primaryFilter?: ReactNode;
  hasOtherFilters?: boolean;
  onReset: () => void;
  onSearch: (value: string) => void;
  placeholder: string;
  search: string;
  searchLabel: string;
}) {
  const t = useTranslations("DashboardFramework.filters");
  const [expanded, setExpanded] = useState(false);
  const searchContainer = useRef<HTMLDivElement>(null);
  const id = useId();
  return (
    <div className="flex min-w-0 flex-wrap items-end gap-2.5 sm:gap-3">
      <div ref={searchContainer} className="min-w-0 basis-full lg:flex-[1.5_1_13rem]">
        <DashboardFilterField label={searchLabel}>
          <DashboardSearchInput
            onChange={onSearch}
            placeholder={placeholder}
            value={search}
          />
        </DashboardFilterField>
      </div>
      {primaryFilter && <div className="min-w-0 basis-full sm:flex-[1_1_13rem]">{primaryFilter}</div>}
      <Button
        aria-controls={id}
        aria-expanded={expanded}
        className="min-w-0 flex-1 justify-between sm:hidden"
        onClick={() => setExpanded(!expanded)}
        type="button"
        variant="outline"
      >
        {expanded ? t("collapse") : t("expand")}
        {activeCount > 0 && <span>{t("count", { count: activeCount })}</span>}
        <ChevronDown className={expanded ? "rotate-180" : ""} />
      </Button>
      <div
        className={`${expanded ? "grid" : "hidden"} order-last min-w-0 basis-full gap-2.5 sm:order-none sm:grid sm:flex-[2_1_16rem] sm:auto-cols-fr sm:grid-flow-col sm:gap-3`}
        id={id}
      >
        {children}
      </div>
      {search || activeCount > 0 || hasOtherFilters ? (
        <Button
          onClick={() => {
            onReset();
            searchContainer.current?.querySelector("input")?.focus({ preventScroll: true });
          }}
          size="compact"
          type="button"
          variant="ghost"
        >
          <RefreshCcw className="size-4" />
          {t("clear")}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * 非订单和订单页面共同使用的筛选卡底座。
 * 日期快捷项等领域功能放进 footer，不需要再复制整个筛选卡。
 */
export function DashboardResourceFilterSection({
  children,
  activeFilterCount = 0,
  activeFilterSummary,
  defaultMobileExpanded = false,
  collapseDesktop = false,
  footer,
  gridClassName,
  onReset,
  primary,
  resetDisabled = true,
  resetLabel,
  summary,
}: {
  children?: ReactNode;
  activeFilterCount?: number;
  activeFilterSummary?: ReactNode;
  defaultMobileExpanded?: boolean;
  collapseDesktop?: boolean;
  footer?: ReactNode;
  gridClassName?: string;
  onReset?: () => void;
  primary?: ReactNode;
  resetDisabled?: boolean;
  resetLabel?: ReactNode;
  summary?: ReactNode;
}) {
  const t = useTranslations("DashboardFramework.filters");
  const [mobileExpanded, setMobileExpanded] = useState(defaultMobileExpanded);
  const [desktopExpanded, setDesktopExpanded] = useState(activeFilterCount > 0);
  const showDesktopFilters = !collapseDesktop || desktopExpanded;
  const hasSecondaryFilters = Boolean(children);
  const resolvedActiveSummary =
    activeFilterSummary ??
    (activeFilterCount > 0 ? t("active", { count: activeFilterCount }) : null);
  const resolvedFooter =
    summary || footer ? (
      <div className="flex flex-col gap-2">
        {summary ? <div className="text-sm leading-6 text-content-muted">{summary}</div> : null}
        {footer}
      </div>
    ) : undefined;

  return (
    <DashboardSectionPanel className="p-3 sm:p-4">
      {primary || onReset ? (
        <div className="flex min-w-0 items-end gap-2">
          {primary ? <div className="min-w-0 flex-1">{primary}</div> : null}
          {collapseDesktop && hasSecondaryFilters ? (
            <Button
              aria-expanded={showDesktopFilters}
              className="hidden shrink-0 sm:inline-flex"
              onClick={() => setDesktopExpanded((current) => !current)}
              size="compact"
              type="button"
              variant="outline"
            >
              {showDesktopFilters ? t("collapse") : t("expand")}
              <ChevronDown
                className={`size-4 transition-transform ${showDesktopFilters ? "rotate-180" : ""}`}
              />
            </Button>
          ) : null}
          {onReset ? (
            <Button
              className="hidden shrink-0 sm:inline-flex"
              disabled={resetDisabled}
              onClick={onReset}
              type="button"
              variant="outline"
              size="compact"
              wrap
            >
              <RefreshCcw className="size-4 shrink-0" />
              {resetLabel ?? t("reset")}
            </Button>
          ) : null}
          {onReset && !hasSecondaryFilters ? (
            <Button
              aria-label={String(resetLabel ?? t("reset"))}
              className="shrink-0 sm:hidden"
              disabled={resetDisabled}
              onClick={onReset}
              size="default"
              type="button"
              variant="ghost"
            >
              <RefreshCcw className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}

      {resolvedActiveSummary ? (
        <p aria-live="polite" className="mt-1.5 text-xs leading-5 text-content-muted sm:text-sm">
          {resolvedActiveSummary}
        </p>
      ) : null}

      {hasSecondaryFilters ? (
        <div className="mt-2.5 flex items-center gap-2 sm:hidden">
          <Button
            aria-expanded={mobileExpanded}
            className="min-w-0 flex-1 justify-between"
            onClick={() => setMobileExpanded((current) => !current)}
            size="default"
            type="button"
            variant="outline"
          >
            <span className="truncate">
              {mobileExpanded ? t("collapse") : t("expand")}
              {activeFilterCount > 0 ? ` · ${t("count", { count: activeFilterCount })}` : ""}
            </span>
            <ChevronDown
              className={`size-4 shrink-0 transition-transform ${
                mobileExpanded ? "rotate-180" : "rotate-0"
              }`}
            />
          </Button>
          {onReset ? (
            <Button
              aria-label={String(resetLabel ?? t("reset"))}
              disabled={resetDisabled}
              onClick={onReset}
              size="default"
              type="button"
              variant="ghost"
            >
              <RefreshCcw className="size-4" />
            </Button>
          ) : null}
        </div>
      ) : null}

      <div
        className={
          mobileExpanded
            ? showDesktopFilters
              ? "block"
              : "block sm:hidden"
            : showDesktopFilters
              ? "hidden sm:block"
              : "hidden"
        }
        data-mobile-filter-expanded={mobileExpanded ? "true" : "false"}
      >
        {hasSecondaryFilters || resolvedFooter ? (
          <DashboardFilterPanel
            className="mt-2.5 sm:mt-3"
            footer={resolvedFooter}
            gridClassName={gridClassName}
          >
            {children}
          </DashboardFilterPanel>
        ) : null}
      </div>
    </DashboardSectionPanel>
  );
}
