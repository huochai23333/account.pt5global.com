import type { WholesaleProfile } from "./wholesale-types";
import { isWholesaleSalesRole } from "./sales-staff-roles.ts";

type Profile = Pick<WholesaleProfile, "user_id" | "role" | "status" | "name" | "email">;

// 与 has_salesman_business_access(..., 'wholesale') 的账号状态、角色条件一致。
// 创建、编辑和筛选共用候选范围，历史订单、搜索和操作记录保留原资料。
export function inventorySalesSelection(
  profiles: readonly Profile[],
  preferred: string | null,
  picked?: string,
) {
  const options = profiles
    .filter((profile) => isWholesaleSalesRole(profile.role) && profile.status === "active")
    .map((profile) => ({
      label: profile.name?.trim() || profile.email?.trim() || profile.user_id,
      value: profile.user_id,
    }));
  const requested = picked ?? preferred;
  return {
    options,
    value: options.find((option) => option.value === requested)?.value ?? null,
    preferredAvailable: options.some((option) => option.value === preferred),
  };
}
