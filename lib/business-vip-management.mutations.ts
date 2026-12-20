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
  const args = {
    p_action: input.action,
    p_customer_id: normalizeRequiredId(input.targetId),
    p_note: normalizeNote(input.note),
  };
  const { data, error } = await withRequestTimeout(
    input.receipt
      ? supabase.rpc("manage_wholesale_vip_once", {
          ...args,
          p_request_id: input.receipt.requestId,
          p_expected_expires_at: input.receipt.expectedExpiresAt,
        })
      : supabase.rpc("manage_wholesale_vip_membership", args),
  );

  if (error) throw error;
  return requireMutationId(data, "VIP 开通结果没有确认，请刷新后重试。");
}
