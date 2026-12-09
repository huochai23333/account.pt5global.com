"use client";

import { AdminCommissionSettingsSection } from "@/components/dashboard/commission/admin-commission-settings-section";
import type { BusinessSettingsPageData } from "@/lib/business-settings";
import type { WorkspaceBusinessSettingsModule } from "@/lib/workspace-business-modules";

export function BusinessSettingsPanel({
  canManageCommissionSettings,
  businessParameterSettings,
  onBusinessParameterRowsChange,
  settingsModule,
}: {
  canManageCommissionSettings: BusinessSettingsPageData["canManageCommissionSettings"];
  businessParameterSettings: BusinessSettingsPageData["businessParameterSettings"];
  onBusinessParameterRowsChange: (
    rows: BusinessSettingsPageData["businessParameterSettings"],
  ) => void;
  settingsModule: WorkspaceBusinessSettingsModule | undefined;
}) {
  if (!settingsModule) {
    return null;
  }

  return (
    <div className="flex flex-col gap-8">
      {settingsModule.sections.map((section) => {
        return (
          <AdminCommissionSettingsSection
            canManageSettings={canManageCommissionSettings}
            key={`${section.kind}-${section.ruleCodes.join("-")}`}
            onRowsChange={onBusinessParameterRowsChange}
            rows={businessParameterSettings}
            ruleCodes={section.ruleCodes}
          />
        );
      })}
    </div>
  );
}
