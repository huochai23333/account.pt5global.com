import type { WholesaleCustomer, WholesaleProfile } from "./wholesale-types";

/** 仅筛选可选项，历史记录和名称查找仍使用完整的可见档案。 */
export function getCustomerChoices(
  customers: readonly WholesaleCustomer[],
  profiles: readonly WholesaleProfile[] | ReadonlyMap<string, WholesaleProfile>,
  registeredOnly = false,
): WholesaleCustomer[] {
  const byId = "get" in profiles
    ? profiles
    : new Map(profiles.map((profile) => [profile.user_id, profile]));

  return customers.filter((customer) => {
    const account = customer.registered_user_id;
    // 绑定后的手建档案也要核对现职。缺少可见身份时，不能据姓名猜测角色。
    if (account === null) return !registeredOnly && customer.customer_kind === "sales_created";
    return Boolean(account) && byId.get(account)?.role === "client";
  });
}
