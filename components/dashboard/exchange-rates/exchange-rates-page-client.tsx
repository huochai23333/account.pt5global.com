"use client";

import { ArrowLeftRight, Settings } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";

import { DashboardSectionHeader } from "@/components/dashboard/dashboard-section-header";
import { DashboardSegmentedTabs } from "@/components/dashboard/dashboard-segmented-tabs";
import { SalesLeadLimitSettings } from "@/components/dashboard/sales-leads/sales-lead-limit-settings";
import {
  DashboardAccessState,
  DashboardPageShell,
} from "@/components/dashboard/dashboard-page-shell";
import type { ExchangeRatesWorkspacePageData } from "@/lib/exchange-rates-page";

import { ExchangeRatesClient } from "./exchange-rates-client";

type SettingsTab = "rates" | "limits" | "business";

const BusinessSettingsClient = dynamic(() =>
  import("@/components/dashboard/business-settings/business-settings-client").then(
    (mod) => mod.BusinessSettingsClient,
  ),
);

export function ExchangeRatesPageClient({
  canManageBusiness,
  homeHref,
  initialData,
}: {
  canManageBusiness: boolean;
  homeHref: string;
  initialData: ExchangeRatesWorkspacePageData;
}) {
  const t = useTranslations("SystemSettings");
  const isManageMode = initialData.mode === "manage";

  const requestedTab = useSearchParams().get("tab");
  const tab: SettingsTab = isManageMode && (
    requestedTab === "limits" || (requestedTab === "business" && canManageBusiness)
  ) ? requestedTab : "rates";
  const Icon = isManageMode ? Settings : ArrowLeftRight;

  // 刷新、前进和后退都保留标签，切换时无需重新请求整页汇率。
  function selectTab(next: SettingsTab) {
    if (next === tab) return;
    const url = new URL(window.location.href);
    if (next === "rates") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.pushState(null, "", url);
  }

  return (
    <DashboardPageShell
      header={
        <DashboardSectionHeader
          badge={t(isManageMode ? "header.adminBadge" : "header.badge")}
          badgeIcon={<Icon className="size-3.5" />}
          contentClassName="max-w-3xl"
          description={t(!isManageMode ? "header.readonlyDescription"
            : canManageBusiness ? "header.manageDescription" : "header.ratesAndLimitsDescription")}
          presentation="overview"
          title={t(isManageMode ? "metadata.adminTitle" : "header.title")}
        />
      }
    >
      {!initialData.exchangeRates.hasPermission ? (
        <DashboardAccessState
          description={t("states.noPermissionDescription")}
          kind="permission"
          title={t("states.noPermissionTitle")}
        />
      ) : (
        <>
          {isManageMode && (
            <DashboardSegmentedTabs<SettingsTab>
              className={canManageBusiness ? "grid-cols-3" : undefined}
              compact
              onChange={selectTab}
              options={[
                { key: "rates", label: t("tabs.exchangeRates.title") },
                { key: "limits", label: t("leadLimits.title") },
                ...(canManageBusiness
                  ? [{ key: "business" as const, label: t("businessHeader.title") }]
                  : []),
              ]}
              value={tab}
            />
          )}
          {/* 切换设置时保留汇率查询条件和正在进行的同步。 */}
          <div hidden={tab !== "rates"}>
            <ExchangeRatesClient
              embedded
              homeHref={homeHref}
              initialData={initialData.exchangeRates}
              mode={initialData.mode}
            />
          </div>
          {tab === "limits" && <SalesLeadLimitSettings />}
          {tab === "business" && <BusinessSettingsClient />}
        </>
      )}
    </DashboardPageShell>
  );
}
