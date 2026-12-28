"use client";

import { ArrowLeftRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useLocale } from "@/components/i18n/locale-provider";
import { Surface } from "@/components/ui/surface";
import { getDefaultWorkspaceBasePath } from "@/lib/auth-routing";
import { companyExchangeRate } from "@/lib/company-exchange-rate";
import type { DashboardHomePageData } from "@/lib/dashboard-home";
import { getExchangeRatePairLabel } from "@/lib/exchange-rate-display";
import {
  formatExchangeRateDate,
  formatExchangeRateQuoteTime,
  formatExchangeRateValue,
} from "../exchange-rates/exchange-rates-utils";

export function DashboardHomeExchangeRates({ rates, role }: {
  rates: NonNullable<DashboardHomePageData["exchangeRates"]>;
  role: DashboardHomePageData["role"];
}) {
  const t = useTranslations("DashboardHome.exchangeRates");
  const { locale } = useLocale();

  return (
    <Surface
      aria-labelledby="home-rates-title"
      className="order-1 grid gap-3 lg:grid-cols-[auto_1fr_1fr] lg:items-center lg:gap-6 xl:order-2"
      padding="compact"
    >
      <div className="flex items-center justify-between gap-2 lg:flex-col lg:items-start lg:gap-0">
        <h2 className="flex items-center gap-2 text-sm font-bold text-content-strong" id="home-rates-title">
          <ArrowLeftRight aria-hidden="true" className="size-4 text-primary" />
          {t("title")}
        </h2>
        <Link
          className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-primary hover:underline"
          href={`${getDefaultWorkspaceBasePath(role)}/settings`}
        >
          {t("all")} <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </div>
      {rates.map(({ currency, quote, failed }) => (
        <article
          className="min-w-0 border-t border-border-subtle pt-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-6"
          data-testid={`home-rate-${currency}`}
          key={currency}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <h3 className="text-sm font-bold text-content-strong">{getExchangeRatePairLabel(currency, "CNY")}</h3>
            {quote && (
              <time className="text-xs text-content-muted" dateTime={quote.provider_updated_at ?? quote.rate_date ?? undefined}>
                {quote.provider_updated_at
                  ? formatExchangeRateQuoteTime(quote.provider_updated_at, locale)
                  : formatExchangeRateDate(quote.rate_date, locale)}
              </time>
            )}
          </div>
          {quote ? (
            <dl className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs text-content-muted">
              <div>
                <dt>{t("buying")}</dt>
                <dd className="text-base font-semibold text-content-strong tabular-nums">
                  {formatExchangeRateValue(quote.daily_exchange_rate, locale, "—")}
                </dd>
              </div>
              <div>
                <dt>{t("company")}</dt>
                <dd className="text-base font-bold text-primary tabular-nums">
                  {formatExchangeRateValue(companyExchangeRate(currency, quote.daily_exchange_rate), locale, "—")}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-1 text-sm text-content-muted">{t(failed ? "unavailable" : "empty")}</p>
          )}
        </article>
      ))}
    </Surface>
  );
}
