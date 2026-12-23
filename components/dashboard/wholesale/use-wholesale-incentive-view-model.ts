"use client";

import {
  commissionCalculationMonth,
  commissionState,
  commissionTotals,
} from "@/lib/wholesale-commission-state";
import { useMemo, useState } from "react";
import { useLocale } from "@/components/i18n/locale-provider";
import type { CommissionRuleSetting } from "@/lib/commission-settings";
import { normalizeSearchText } from "@/lib/value-normalizers";
import type {
  WholesaleCommission,
  WholesaleCustomer,
  WholesaleOrder,
  WholesaleProfile,
} from "@/lib/wholesale";
import { getCustomerName, getProfileName } from "./wholesale-display";
import { formatWholesaleOrderCommissionDescription } from "./wholesale-commission-settings";
import { useDuplicateChecks } from "./use-duplicate-checks";

const ALL = "all";
/** 筛选和金额汇总只使用已经过服务端权限裁剪的数据，标签切换时持续保留此 hook。 */
export function useWholesaleIncentiveViewModel({
  commissions,
  customersById,
  orders,
  profilesById,
  commissionRuleSettings,
}: {
  commissions: WholesaleCommission[];
  customersById: Map<string, WholesaleCustomer>;
  orders: WholesaleOrder[];
  profilesById: Map<string, WholesaleProfile>;
  commissionRuleSettings: CommissionRuleSetting[];
}) {
  const [incentiveSearch, setIncentiveSearch] = useState("");
  const [month, setMonth] = useState(ALL);
  const [incentiveStatusFilter, setIncentiveStatusFilter] = useState(ALL);
  const [incentiveSalesFilter, setIncentiveSalesFilter] = useState(ALL);
  const [duplicatesOnly, setDuplicatesOnly] = useState(false);
  const { report } = useDuplicateChecks();
  // 先按有权查看的完整提成识别，再与页面筛选取交集。另一笔在其他页或状态时仍保留提示。
  const duplicateIds = useMemo(
    () =>
      new Set(
        report.commissions.flatMap(({ items }) =>
          items.map(({ commission }) => commission.id),
        ),
      ),
    [report.commissions],
  );
  const { locale } = useLocale();
  const orderById = useMemo(
    () => new Map(orders.map((order) => [order.id, order])),
    [orders],
  );
  const { monthById, months } = useMemo(() => {
    const monthById = new Map<string, string>();
    for (const row of commissions) {
      const key = commissionCalculationMonth(row);
      if (key) monthById.set(row.id, key);
    }
    return {
      monthById,
      months: Array.from(new Set(monthById.values())).sort().reverse(),
    };
  }, [commissions]);
  const commissionDescription = useMemo(
    () =>
      formatWholesaleOrderCommissionDescription(commissionRuleSettings, locale),
    [commissionRuleSettings, locale],
  );
  const filteredCommissions = useMemo(() => {
    const searchValue = normalizeSearchText(incentiveSearch);
    return commissions.filter((commission) => {
      if (month !== ALL && monthById.get(commission.id) !== month) return false;
      if (duplicatesOnly && !duplicateIds.has(commission.id)) return false;
      const order = orderById.get(commission.order_id);
      if (
        incentiveStatusFilter !== ALL &&
        commissionState(
          commission,
          order,
          profilesById.get(commission.beneficiary_user_id ?? ""),
        ) !== incentiveStatusFilter
      ) {
        return false;
      }
      if (
        incentiveSalesFilter !== ALL &&
        (commission.beneficiary_user_id ?? "") !== incentiveSalesFilter
      ) {
        return false;
      }
      if (!searchValue) return true;
      return [
        order?.order_number ?? "",
        getCustomerName(customersById, commission.customer_id),
        getProfileName(profilesById, commission.beneficiary_user_id),
      ].some((value) => normalizeSearchText(value).includes(searchValue));
    });
  }, [
    commissions,
    customersById,
    duplicateIds,
    duplicatesOnly,
    incentiveSalesFilter,
    incentiveSearch,
    incentiveStatusFilter,
    month,
    monthById,
    orderById,
    profilesById,
  ]);
  const { paidCommission, reviewCommission, pendingCommission } =
    commissionTotals(filteredCommissions, (c) =>
      commissionState(
        c,
        orderById.get(c.order_id),
        profilesById.get(c.beneficiary_user_id ?? ""),
      ),
    );
  const salesAccounts = useMemo(() => {
    const userIds = new Set(
      commissions
        .map((commission) => commission.beneficiary_user_id)
        .filter((value): value is string => Boolean(value)),
    );
    return [...userIds].map((userId) => ({
      label: getProfileName(profilesById, userId),
      userId,
    }));
  }, [commissions, profilesById]);
  const activeCount = [
    incentiveStatusFilter !== ALL,
    incentiveSalesFilter !== ALL,
  ].filter(Boolean).length;
  return {
    hasDuplicates: duplicateIds.size > 0,
    duplicatesOnly,
    setDuplicatesOnly,
    incentiveSearch,
    setIncentiveSearch,
    month,
    months,
    setMonth,
    incentiveStatusFilter,
    setIncentiveStatusFilter,
    incentiveSalesFilter,
    setIncentiveSalesFilter,
    orderById,
    commissionDescription,
    filteredCommissions,
    paidCommission,
    reviewCommission,
    pendingCommission,
    salesAccounts,
    activeCount,
  };
}
