import type { WholesaleProfile } from "./wholesale-types";
import { isWholesaleSalesRole } from "./sales-staff-roles.ts";

type Profile = Pick<WholesaleProfile, "user_id" | "role" | "status" | "name" | "email">;

// 与 has_salesman_business_access(..., 'wholesale') 的账号状态、角色条件一致。
// 只筛选创建和编辑的选项，历史订单、操作记录和筛选仍可读取原资料。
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
