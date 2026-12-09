import type { SupabaseClient } from "@supabase/supabase-js";

import {
  listBusinessParameterSettings,
  type BusinessParameterSetting,
} from "./commission-settings";
import { getCurrentSessionContext } from "./current-session-context";
import type { WorkspaceBusinessKey } from "./workspace-business-modules";
import { parseEnabledWorkspaceBusinessKey } from "./workspace-business-availability";

export type BusinessSettingsPageData = {
  business: WorkspaceBusinessKey;
  canManageCommissionSettings: boolean;
  businessParameterSettings: BusinessParameterSetting[];
  hasPermission: boolean;
};

export async function getBusinessSettingsPageData(
  supabase: SupabaseClient,
  business: WorkspaceBusinessKey,
): Promise<BusinessSettingsPageData> {
  const enabledBusiness = parseEnabledWorkspaceBusinessKey(business);
  const { user, role, status } = await getCurrentSessionContext(supabase);

  if (!user || role !== "administrator" || status !== "active") {
    return createEmptyBusinessSettingsPageData(enabledBusiness);
  }

  return {
    business: enabledBusiness,
    canManageCommissionSettings: true,
    businessParameterSettings: await listBusinessParameterSettings(supabase),
    hasPermission: true,
  };
}

function createEmptyBusinessSettingsPageData(
  business: WorkspaceBusinessKey,
): BusinessSettingsPageData {
  return {
    business,
    canManageCommissionSettings: false,
    businessParameterSettings: [],
    hasPermission: false,
  };
}
