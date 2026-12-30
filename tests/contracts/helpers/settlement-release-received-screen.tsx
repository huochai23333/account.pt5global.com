import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { NextIntlClientProvider } from "next-intl";
import { createRoot } from "react-dom/client";
import { WholesaleSettlementReleaseClient } from "@/components/dashboard/wholesale/wholesale-settlement-release-client";
import type { WholesaleSettlementRelease } from "@/lib/wholesale-settlement-releases";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";

// 共 22 条，覆盖分页。所有发布日期相同，避免误用 created_at 时测试仍能通过。
function payment(id: string, receivedOn: string, customer: string, cancelled = false): WholesaleSettlementRelease {
  const created = "2026-01-05T08:00:00Z";
  return {
    id, received_on: receivedOn, customer_name: customer, customer_id: null,
    release_amount: 100, release_currency: "USD", status: cancelled ? "cancelled" : "pending",
    created_at: created, updated_at: created, cancelled_at: cancelled ? created : null,
    cancelled_by_user_id: cancelled ? "finance" : null, published_by_user_id: "finance",
    note: null, publication_request_id: null, allocation_customer_id: null, allocation_revision: 0,
  };
}

const releases = [
  payment("after", "2026-01-02", "Alpha"),
  payment("last", "2026-01-01", "Alpha"),
  payment("cancelled", "2026-01-01", "Alpha", true),
  payment("first", "2025-12-31", "Beta"),
  ...Array.from({ length: 18 }, (_, i) => payment("before-" + i, "2025-12-30", "Prior " + i)),
];
const locale = document.documentElement.lang === "zh" ? "zh" : "en";
const month = { monthStart: "2026-01-01", nextMonthStart: "2026-02-01" };
const unexpectedNavigation = () => { throw new Error("Filtering receipts should stay local"); };
const router = {
  back: unexpectedNavigation, forward: unexpectedNavigation, prefetch: unexpectedNavigation,
  push: unexpectedNavigation, replace: unexpectedNavigation, refresh: unexpectedNavigation, bfcacheId: "receipts",
};

createRoot(document.getElementById("screen")!).render(
  <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Shanghai">
    <AppRouterContext.Provider value={router}>
      <WholesaleSettlementReleaseClient initialData={{
        currentRole: "finance", currentUserId: "finance", releases,
        allocations: [], customers: [], orders: [], orderSettlements: [], profiles: [],
        monthlyAllocatedUsd: { ...month, allocationCount: 0, amountUsd: 0, missingRateCount: 0 },
        monthlyUnallocated: { ...month, amounts: [{ currency: "USD", amount: 200 }] },
      }} />
    </AppRouterContext.Provider>
  </NextIntlClientProvider>,
);
