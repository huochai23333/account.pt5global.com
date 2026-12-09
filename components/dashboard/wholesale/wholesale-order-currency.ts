import {
  findTodayCnyExchangeRate,
  normalizeCurrencyCode,
  sortExchangeRateRows,
  type ExchangeRateRow,
  type ExchangeRateSyncPairRow,
} from "@/lib/exchange-rates";

import { normalizeOptionalString } from "@/lib/value-normalizers";
import { companyExchangeRate, multiplyRoundedDecimal } from "@/lib/company-exchange-rate";

export type OrderCurrencyOption = {
  currency: string;
  dailyExchangeRate: string;
  transactionRate: string;
};

export function buildOrderCurrencyOptions(
  orderCurrencyRates: ExchangeRateRow[],
  syncPairs: ExchangeRateSyncPairRow[] = [],
): OrderCurrencyOption[] {
  const rateByCurrency = new Map<string, ExchangeRateRow>();

  for (const row of sortExchangeRateRows(orderCurrencyRates)) {
    const currency = normalizeCurrencyCode(row.original_currency);

    if (
      !currency ||
      normalizeCurrencyCode(row.target_currency) !== "CNY" ||
      rateByCurrency.has(currency) ||
      !formatEditableNumericValue(row.daily_exchange_rate)
    ) {
      continue;
    }

    rateByCurrency.set(currency, row);
  }

  const orderedCurrencies = getOrderedCurrencyCodes(rateByCurrency, syncPairs);
  // 人民币无需供应商报价，币种选项和金额计算必须共同保留固定汇率 1。
  if (!orderedCurrencies.includes("CNY")) {
    const cny = findTodayCnyExchangeRate([], "CNY");
    if (cny) rateByCurrency.set("CNY", cny);
    orderedCurrencies.push("CNY");
  }

  return orderedCurrencies.map((currency) => {
    const dailyExchangeRate = formatEditableNumericValue(
      rateByCurrency.get(currency)?.daily_exchange_rate,
    );

    return {
      currency,
      dailyExchangeRate,
      transactionRate: deriveTransactionRateValue(dailyExchangeRate, currency),
    };
  });
}

export function deriveTransactionRateValue(
  value: number | string | null | undefined,
  currency: string,
) {
  const parsed = parseNumericValue(value);

  if (parsed === null) {
    return "";
  }

  // 输入始终是买入价；人民币自身保持 1，其他币种只在这里扣一次 1%。
  const derived = companyExchangeRate(currency, value)?.toFixed(6) ?? "";
  return derived.replace(/\.?0+$/, "");
}

/** 金额入口只接受已计算的成交价，调用方不能再传买入价或重复扣减 1%。 */
export function deriveRmbAmountValue(
  amount: number | string | null | undefined,
  transactionRate: number | string | null | undefined,
) {
  const parsedAmount = parseNumericValue(amount);
  const parsedRate = parseNumericValue(transactionRate);

  if (parsedAmount === null || parsedRate === null) {
    return "";
  }

  return multiplyRoundedDecimal(String(amount), String(transactionRate), 2).replace(/\.?0+$/, "");
}

function getOrderedCurrencyCodes(
  rateByCurrency: Map<string, ExchangeRateRow>,
  syncPairs: ExchangeRateSyncPairRow[],
) {
  const configuredCurrencies = syncPairs
    .map((pair) => normalizeCurrencyCode(pair.base_currency))
    .filter((currency) => currency && rateByCurrency.has(currency));
  const latestRateCurrencies = Array.from(rateByCurrency.keys());

  return Array.from(new Set([...configuredCurrencies, ...latestRateCurrencies]));
}

export function formatEditableNumericValue(
  value: number | string | null | undefined,
) {
  if (typeof value === "number") {
    return String(value);
  }

  return normalizeOptionalString(value) ?? "";
}

function parseNumericValue(value: number | string | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value !== "string") {
    return null;
  }

  const normalized = value.trim();

  if (!normalized) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
