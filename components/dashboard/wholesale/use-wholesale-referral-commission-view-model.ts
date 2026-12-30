"use client";

import { useMemo, useState } from "react";
import { normalizeSearchText } from "@/lib/value-normalizers";
import type { WholesaleCustomer } from "@/lib/wholesale";
import type { WholesaleReferralCommissionRow } from "@/lib/wholesale-referral-commissions";
import { referralMonthTotals } from "@/lib/wholesale-commission-state";
import { getCustomerName } from "./wholesale-display";

const ALL = "all";
/** 推荐佣金的筛选与汇总独立管理，两个标签的筛选条件互不覆盖。 */
export function useWholesaleReferralCommissionViewModel(
  customersById: Map<string, WholesaleCustomer>,
  referralRows: WholesaleReferralCommissionRow[],
  customerChoices: readonly WholesaleCustomer[],
) {
  const [search, setSearch] = useState("");
  const [month, setMonth] = useState(ALL);
  const [selectedCustomer, setCustomerFilter] = useState(ALL);
  const customerFilter = selectedCustomer !== ALL && customerChoices.some(({ id }) => id === selectedCustomer)
    ? selectedCustomer
    : ALL;
  const months = useMemo(
    () =>
      Array.from(new Set(referralRows.map((row) => row.monthKey)))
        .sort()
        .reverse(),
    [referralRows],
  );
  const filteredRows = useMemo(() => {
    const searchValue = normalizeSearchText(search);
    return referralRows.filter((row) => {
      if (month !== ALL && row.monthKey !== month) return false;
      if (
        customerFilter !== ALL &&
        row.referrerCustomerId !== customerFilter &&
        row.referredCustomerId !== customerFilter
      ) {
        return false;
      }
      if (!searchValue) return true;
      return [
        getCustomerName(customersById, row.referrerCustomerId),
        getCustomerName(customersById, row.referredCustomerId),
        row.orderNumbers.join(" "),
        row.monthKey,
      ].some((value) => normalizeSearchText(value).includes(searchValue));
    });
  }, [customerFilter, customersById, month, referralRows, search]);
  const totals =
    month !== ALL && filteredRows.length
      ? referralMonthTotals(filteredRows)
      : null;
  const activeCount = customerFilter === ALL ? 0 : 1;
  return {
    search,
    setSearch,
    customerFilter,
    setCustomerFilter,
    month,
    setMonth,
    months,
    filteredRows,
    totals,
    activeCount,
  };
}
