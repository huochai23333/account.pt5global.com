import type { SupabaseClient } from "@supabase/supabase-js";
import { getCommissionRuleSettings } from "./commission-settings";
import { getWholesaleProfiles } from "./wholesale-profiles";
import { getWholesaleReferralCommissionRows } from "./wholesale-referral-commissions";
import {
  getAllWholesaleOrders,
  getWholesaleCustomers,
  queryWholesaleRows,
} from "./wholesale-row-queries";
import type { WholesaleCommission, WholesalePageData } from "./wholesale-types";
import type { WholesaleCommissionBoard } from "./wholesale-commission-boards";

/** 两个标签共用客户查询；客户分支不读取内部订单、员工资料或业务员提成。 */
export async function getWholesaleCommissionPageRows(
  supabase: SupabaseClient,
  boards: WholesaleCommissionBoard[],
) {
  if (!boards.length) throw new Error("当前账号无法查看提成与佣金。");
  const commissionBoardErrors: WholesalePageData["commissionBoardErrors"] = {};
  // 两类账目独立处理读取失败；推荐佣金缺报价时仍允许查看已经生成的业务员提成。
  const referralRows = getWholesaleReferralCommissionRows(supabase).catch((error: unknown) => {
    commissionBoardErrors.referrals =
      error && typeof error === "object" && "code" in error && error.code === "PXR01"
        ? "missingReferralRate"
        : "referralsError";
    return [];
  });
  if (!boards.includes("salesman")) {
    const [customers, referralCommissionRows] = await Promise.all([
      getWholesaleCustomers(supabase),
      referralRows,
    ]);
    return { customers, referralCommissionRows, commissionBoardErrors };
  }
  // 推荐佣金筛选也要核对账号身份，订单或提成查询失败时仍保留可用的身份结果。
  const profilesRequest = getWholesaleProfiles(supabase, false);
  const incentives = Promise.all([
    getAllWholesaleOrders(supabase, true),
    queryWholesaleRows<WholesaleCommission>(
      supabase
        .from("wholesale_commissions")
        .select("*")
        .order("calculated_at", { ascending: false })
        .order("id", { ascending: false }),
      "批发提成",
    ),
    profilesRequest,
    getCommissionRuleSettings(supabase),
  ])
    .then(([orders, commissions, profiles, commissionRuleSettings]) => ({
      orders,
      commissions,
      profiles,
      commissionRuleSettings,
    }))
    .catch(async () => {
      commissionBoardErrors.salesman = "salesmanError";
      const profiles = await profilesRequest.catch(() => []);
      return { orders: [], commissions: [], profiles, commissionRuleSettings: [] };
    });
  const [customers, incentiveRows, referralCommissionRows] = await Promise.all([
    getWholesaleCustomers(supabase),
    incentives,
    referralRows,
  ]);
  return { customers, ...incentiveRows, referralCommissionRows, commissionBoardErrors };
}
