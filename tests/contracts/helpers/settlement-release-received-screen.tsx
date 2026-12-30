import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { NextIntlClientProvider } from "next-intl";
import { createRoot } from "react-dom/client";
import { WholesaleSettlementReleaseClient } from "@/components/dashboard/wholesale/wholesale-settlement-release-client";
import type { WholesaleSettlementRelease } from "@/lib/wholesale-settlement-releases";
import type { WholesaleCustomer, WholesaleOrder, WholesaleProfile } from "@/lib/wholesale-types";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";

const created = "2026-01-05T08:00:00Z";
function profile(user_id: string, name: string, role: WholesaleProfile["role"] = "salesman"): WholesaleProfile {
  return { user_id, name, role, status: "active", city: null, phone: null, email: null };
}

function customer(id: string, unique_name: string, assigned_sales_user_id: string, other_names: string[]): WholesaleCustomer {
  return {
    id, unique_name, assigned_sales_user_id, other_names, customer_kind: "sales_created", registered_user_id: null,
    contact_details: null, source: null, notes: null, created_at: created, created_by_user_id: null,
    updated_at: created, edit_revision: 1, salesman_commission_cohort: "existing",
  };
}

const profiles = [
  profile("finance", "Rose Field", "finance"), profile("accounting", "Mia Lane", "finance"),
  profile("zhao", "赵瑜"), profile("emily", "Emily Hunt"), profile("former", "Jacob Ross"),
];
const customers = [
  customer("iris", "Iris", "zhao", ["Twin"]),
  customer("orchid", "Orchid", "zhao", []),
  customer("berry", "Blueberry", "emily", ["Bluebird", "Twin"]),
  customer("no-profile", "Invisible", "missing-profile", []),
];

const host = document.getElementById("screen")!;
const publication = host.dataset.scenario === "publication";
if (publication) {
  profiles.push(
    profile("buyer", "Buyer Account", "client"), profile("lead", "Team Lead", "manager"),
    profile("unknown", "Unknown Role", null), profile("staff-only", "Back Office", "operator"),
  );
  // 注册账号决定档案是否属于客户。创建人或负责人是员工，不应使手工建立的客户被过滤。
  customers.push(
    { ...customer("manual", "Manual Studio", "zhao", []), created_by_user_id: "emily" },
    { ...customer("lost-account", "Lost Account", "zhao", []), customer_kind: "registered_account" },
  );
  for (const account of ["buyer", "finance", "lead", "emily", "unknown", "absent"]) {
    customers.push({
      ...customer("record-" + account, "Account " + account, "zhao", []),
      customer_kind: "registered_account", registered_user_id: account,
    });
  }
}

// 订单归属 Jacob，分配由 Emily 代办；当前客户负责人是赵瑜。
const order: WholesaleOrder = {
  id: "order", order_number: "ORD-8861", customer_id: "orchid", sales_user_id: "former",
  customer_payment_currency: "USD", customer_payment_amount: 100, customer_payment_rmb_amount: 700,
  small_order_count: 1, product_purchase_amount: 500, packing_fee: 3, service_fee: 0, cn_tax_fee: 0,
  payment_processing_fee: 0, international_shipping_fee: 0, other_fee: 0, referral_commission_fee: 0,
  courier_company: null, payment_platform: null, settlement_exchange_rate: 7, gross_profit: 197, gross_margin: null,
  commission_calculation_snapshot: {}, commission_basis: "gross_profit", commission_basis_amount_rmb: 197,
  commission_rate: 0, salesman_commission_parameter_version_id: "sales", referral_amount_parameter_version_id: "referral",
  notes: null, order_month: "2025-12-01", status: "settled", ordered_at: "2025-12-27T09:00:00Z",
  settled_at: created, created_by_user_id: "former", created_at: created, updated_at: created,
};

// 共 22 条，覆盖分页。所有发布日期相同，避免误用 created_at 时测试仍能通过。
function payment(id: string, receivedOn: string, customer: string, cancelled = false): WholesaleSettlementRelease {
  return {
    id, received_on: receivedOn, customer_name: customer, customer_id: null,
    release_amount: 100, release_currency: "USD", status: cancelled ? "cancelled" : "pending",
    created_at: created, updated_at: created, cancelled_at: cancelled ? created : null,
    cancelled_by_user_id: cancelled ? "finance" : null, published_by_user_id: "finance",
    note: null, publication_request_id: null, allocation_customer_id: null, allocation_revision: 0,
  };
}

const releases: WholesaleSettlementRelease[] = [
  payment("after", "2026-01-02", "Alpha"),
  payment("last", "2026-01-01", "Alpha"),
  payment("cancelled", "2026-01-01", "Alpha", true),
  { ...payment("first", "2025-12-31", "Beta"), customer_id: "iris", note: "memo-240" },
  // 发布名称恰好是其他客户的别名，正式分配的客户优先。未关联订单时也要支持唯一名称及别名。
  { ...payment("allocated", "2025-12-30", "Bluebird"), allocation_customer_id: "orchid", status: "allocated", allocation_revision: 1 },
  payment("by-name", "2025-12-30", "Blueberry"),
  payment("by-alias", "2025-12-30", "  bLUEbird  "),
  { ...payment("ambiguous", "2025-12-30", "Twin"), published_by_user_id: "accounting" },
  // 已有关联但客户或人员资料不可见，不能再通过同名别名推断出另一人的客户。
  { ...payment("no-customer", "2025-12-30", "Bluebird"), customer_id: "hidden" },
  { ...payment("no-profile", "2025-12-30", "Bluebird"), customer_id: "no-profile", note: "Jacob Ross" },
  ...Array.from({ length: 12 }, (_, i) => payment("before-" + (i + 6), "2025-12-30", "Prior " + (i + 6))),
];
const locale = document.documentElement.lang === "zh" ? "zh" : "en";
const month = { monthStart: "2026-01-01", nextMonthStart: "2026-02-01" };
const unexpectedNavigation = () => { throw new Error("Filtering receipts should stay local"); };
let refreshes = 0;
const router = {
  back: unexpectedNavigation, forward: unexpectedNavigation, prefetch: unexpectedNavigation,
  push: unexpectedNavigation, replace: unexpectedNavigation, bfcacheId: "receipts",
  refresh() {
    // 打开发布弹窗时会主动刷新订单。其他场景保留禁止刷新断言，所有场景均不连接服务。
    if (!publication) unexpectedNavigation();
    host.dataset.refreshes = String(++refreshes);
  },
};

createRoot(host).render(
  <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Shanghai">
    <AppRouterContext.Provider value={router}>
      <WholesaleSettlementReleaseClient initialData={{
        currentRole: "finance", currentUserId: "finance", releases,
        customers, profiles, orders: [order],
        allocations: [{
          id: "allocation", release_id: "allocated", order_id: order.id, settlement_id: "settlement",
          allocation_amount: 100, settlement_exchange_rate: 7, settled_on: "2025-12-30", status: "active",
          created_by_user_id: "emily", created_at: created, reversed_by_user_id: null, reversed_at: null,
        }],
        orderSettlements: [{
          id: "settlement", order_id: order.id, source_settlement_release_id: "allocated",
          settlement_amount: 100, settlement_exchange_rate: 7, settlement_rmb_amount: 700, settled_on: "2025-12-30",
          settled_at: created, created_by_user_id: "emily", created_at: created,
        }],
        monthlyAllocatedUsd: { ...month, allocationCount: 0, amountUsd: 0, missingRateCount: 0 },
        monthlyUnallocated: { ...month, amounts: [{ currency: "USD", amount: 200 }] },
      }} />
    </AppRouterContext.Provider>
  </NextIntlClientProvider>,
);
