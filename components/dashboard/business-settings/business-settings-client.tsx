"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { DashboardAccessState } from "@/components/dashboard/dashboard-page-shell";
import { DashboardListHeader } from "@/components/dashboard/dashboard-section-panel";
import { getBusinessSettingsPageData, type BusinessSettingsPageData } from "@/lib/business-settings";
import { getSupabaseClient } from "@/lib/supabase";
import { getWorkspaceBusinessSettingsModule } from "@/lib/workspace-business-modules";

import { BusinessSettingsPanel } from "./business-settings-panel";

export function BusinessSettingsClient() {
  const t = useTranslations("SystemSettings");
  const settingsModule = getWorkspaceBusinessSettingsModule("wholesale");
  const [data, setData] = useState<BusinessSettingsPageData | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  // 仅打开业务标签时读取完整版本历史。再次进入时重新核对当前参数。
  useEffect(() => {
    let active = true;
    getBusinessSettingsPageData(getSupabaseClient(), "wholesale").then((result) => {
      if (active) setData(result);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, [retry]);

  if (failed || !data?.hasPermission || !settingsModule) {
    const denied = !settingsModule || (data && !data.hasPermission);
    return (
      <DashboardAccessState
        actionLabel={failed ? t("businessHeader.retry") : undefined}
        description={t(denied ? "businessHeader.noPermission"
          : failed ? "businessHeader.loadError" : "businessHeader.loading")}
        kind={denied ? "permission" : failed ? "error" : "loading"}
        onAction={() => { setFailed(false); setRetry(retry + 1); }}
        title={t("businessHeader.title")}
      />
    );
  }

  return (
    <>
      <DashboardListHeader
        title={t(settingsModule.titleKey)}
        description={t(settingsModule.descriptionKey)}
      />
      <BusinessSettingsPanel
        canManageCommissionSettings={data.canManageCommissionSettings}
        businessParameterSettings={data.businessParameterSettings}
        onBusinessParameterRowsChange={(rows) => setData({ ...data, businessParameterSettings: rows })}
        settingsModule={settingsModule}
      />
    </>
  );
}
