import type { CompanyExpenseRow } from "@/lib/company-expenses";

export type CompanyExpenseSummary = {
  regular: number;
  reimbursed: number;
  unreimbursed: number;
  amount: number;
  count: number;
  currencyCode: string;
};

export function getCompanyExpenseSummaries(
  rows: readonly CompanyExpenseRow[],
): CompanyExpenseSummary[] {
  const summaryByCurrency = new Map<string, CompanyExpenseSummary>();

  rows.forEach((row) => {
    const currencyCode = row.currency_code;
    const current = summaryByCurrency.get(currencyCode) ?? {
      regular: 0,
      reimbursed: 0,
      unreimbursed: 0,
      amount: 0,
      count: 0,
      currencyCode,
    };

    const key = row.claim?.status ?? "regular";
    current[key] += Math.round(row.amount * 100);
    current.amount = current.regular + current.reimbursed;
    current.count++;
    summaryByCurrency.set(currencyCode, current);
  });

  return Array.from(summaryByCurrency.values(), (s) => ({
    ...s,
    amount: s.amount / 100,
    regular: s.regular / 100,
    reimbursed: s.reimbursed / 100,
    unreimbursed: s.unreimbursed / 100,
  })).sort((left, right) =>
    left.currencyCode.localeCompare(right.currencyCode),
  );
}

export function getCompanyExpenseMonthValue(row: CompanyExpenseRow) {
  return row.expense_month.slice(0, 7);
}

export function formatCompanyExpenseAmount(
  amount: number,
  currencyCode: string,
  locale: string,
) {
  try {
    return new Intl.NumberFormat(locale, {
      currency: currencyCode,
      style: "currency",
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toFixed(2)}`;
  }
}

export function formatCompanyExpenseMonth(value: string, locale: string) {
  if (!value) {
    return "";
  }

  return new Intl.DateTimeFormat(locale, {
    month: "long",
    timeZone: "Asia/Shanghai",
    year: "numeric",
  }).format(new Date(`${value.slice(0, 7)}-01T00:00:00+08:00`));
}

export function formatCompanyExpenseDate(value: string | null, locale: string) {
  if (!value) {
    return "-";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "Asia/Shanghai",
  }).format(new Date(`${value}T00:00:00+08:00`));
}

// 付款日是日历日期。更新和报销确认是带时区的时间戳，须先转换到北京时间再展示。
export function formatCompanyExpenseTimestamp(value: string, locale: string) {
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return "-";

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  }).format(instant);
}
