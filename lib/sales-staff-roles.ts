import type { AppRole } from "./auth-routing";

// 业务组长保留独立登录身份，个人业务、可分配岗位和提成范围与业务员一致。
// 地推仍是销售岗位，但不能因岗位分类取得批发权限。
export const WHOLESALE_SALES_ROLES = ["salesman", "manager"] as const satisfies readonly AppRole[];
export type WholesaleSalesRole = (typeof WHOLESALE_SALES_ROLES)[number];

export function isWholesaleSalesRole(role: unknown): role is WholesaleSalesRole {
  return WHOLESALE_SALES_ROLES.some((candidate) => candidate === role);
}

export const SALES_STAFF_ROLES = [
  ...WHOLESALE_SALES_ROLES,
  "promoter",
] as const satisfies readonly AppRole[];

export type SalesStaffRole = (typeof SALES_STAFF_ROLES)[number];

export function isSalesStaffRole(role: unknown): role is SalesStaffRole {
  return isWholesaleSalesRole(role) || role === "promoter";
}
