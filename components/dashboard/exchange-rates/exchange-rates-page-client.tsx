"use client";

import { ArrowLeftRight, Settings } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DashboardSectionHeader } from "@/components/dashboard/dashboard-section-header";
import { DashboardSegmentedTabs } from "@/components/dashboard/dashboard-segmented-tabs";
import { SalesLeadLimitSettings } from "@/components/dashboard/sales-leads/sales-lead-limit-settings";
import {
  DashboardAccessState,
  DashboardPageShell,
} from "@/components/dashboard/dashboard-page-shell";
import type { ExchangeRatesWorkspacePageData } from "@/lib/exchange-rates-page";

import { ExchangeRatesClient } from "./exchange-rates-client";

export function ExchangeRatesPageClient({
  homeHref,
  initialData,
}: {
  homeHref: string;
  initialData: ExchangeRatesWorkspacePageData;
}) {
  const t = useTranslations("SystemSettings");
  const isManageMode = initialData.mode === "manage";

  const [tab, setTab] = useState<"rates" | "limits">("rates");
  const showLimits = isManageMode && tab === "limits";
  const Icon = isManageMode ? Settings : ArrowLeftRight;

  return (
    <DashboardPageShell
      header={
        <DashboardSectionHeader
          badge={t(isManageMode ? "header.adminBadge" : "header.badge")}
          badgeIcon={<Icon className="size-3.5" />}
          contentClassName="max-w-3xl"
          description={t(
            isManageMode
              ? "header.manageDescription"
              : "header.readonlyDescription",
          )}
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
            <DashboardSegmentedTabs<"rates" | "limits">
              compact
              onChange={setTab}
              options={[
                { key: "rates", label: t("tabs.exchangeRates.title") },
                { key: "limits", label: t("leadLimits.title") },
              ]}
              value={tab}
            />
          )}
          {/* 切换设置时保留汇率查询条件和正在进行的同步。 */}
          <div hidden={showLimits}>
            <ExchangeRatesClient
              embedded
              homeHref={homeHref}
              initialData={initialData.exchangeRates}
              mode={initialData.mode}
            />
          </div>
          {showLimits && <SalesLeadLimitSettings />}
        </>
      )}
    </DashboardPageShell>
  );
}
