import type { SupabaseClient } from "@supabase/supabase-js";

import {
  normalizeNote,
  normalizeRequiredId,
} from "./business-vip-management.normalizers";
import type { BusinessVipMembershipInput } from "./business-vip-management.types";
import { withRequestTimeout } from "./request-timeout";
import { requireMutationId } from "./mutation-receipts";

export async function manageWholesaleVipMembership(
  supabase: SupabaseClient,
  input: BusinessVipMembershipInput,
) {
  const targetId = normalizeRequiredId(input.targetId);

  const { data, error } = await withRequestTimeout(
    supabase.rpc("manage_wholesale_vip_membership", {
      p_action: input.action,
      p_customer_id: targetId,
      p_note: normalizeNote(input.note),
    }),
  );

  if (error) throw error;
  return requireMutationId(data, "VIP 开通结果没有确认，请刷新后重试。");
}
