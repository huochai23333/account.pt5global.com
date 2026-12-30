import type {
  WholesaleCommission, WholesaleCustomer, WholesaleOrder, WholesaleOrderSettlement,
} from "./wholesale-types";
import type { WholesaleSettlementRelease } from "./wholesale-settlement-releases";

export type OrderCandidate = Pick<WholesaleOrder,
  | "customer_id" | "customer_payment_currency" | "customer_payment_amount" | "small_order_count"
  | "product_purchase_amount" | "international_shipping_fee" | "other_fee" | "referral_commission_fee"
> & { id?: string };
export type CheckOrder = OrderCandidate & Pick<WholesaleOrder,
  "id" | "order_number" | "order_month" | "status" | "packing_fee" | "sales_user_id"
>;
export type CheckCustomer = Pick<WholesaleCustomer, "id" | "unique_name" | "other_names">;
export type CheckSettlement = Pick<WholesaleOrderSettlement,
  "id" | "settled_on" | "settlement_amount" | "source_settlement_release_id" | "order_id"
>;
export type ReleaseCandidate = Pick<WholesaleSettlementRelease,
  "customer_id" | "customer_name" | "release_amount" | "release_currency"
>;
export type CheckRelease = ReleaseCandidate & Pick<WholesaleSettlementRelease,
  "id" | "received_on" | "status" | "allocation_customer_id"
>;
export type CheckCommission = Pick<WholesaleCommission,
  "id" | "order_id" | "status" | "commission_amount_rmb" | "beneficiary_user_id" |
  "commission_basis_amount_rmb" | "commission_rate" | "commission_basis" | "calculated_at"
>;
export type DuplicateData = {
  orders: CheckOrder[];
  customers: CheckCustomer[];
  orderSettlements: CheckSettlement[];
  releases: CheckRelease[];
  commissions?: CheckCommission[];
};
export type DuplicateOrderGroup = { items: CheckOrder[] };
type Direct = { order: CheckOrder; direct: CheckSettlement };
export type ReceiptMatch = Direct & { release: CheckRelease; allocatedOrders: CheckOrder[] };
export type DuplicateCommissionGroup = {
  items: { order: CheckOrder; commission: CheckCommission }[];
};
export type DuplicateReport = {
  orders: DuplicateOrderGroup[];
  receipts: ReceiptMatch[];
  commissions: DuplicateCommissionGroup[];
};

// 原币与人民币各自精确到分。避免用折算后的金额、浮点容差或缺失成本代替原始输入。
function cents(value: number) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return null;
  const amount = Number(match[1] + (match[2] ?? "").padEnd(2, "0"));
  return Number.isSafeInteger(amount) ? amount : null;
}

function paymentKey(customerId: string | null, currency: string, amount: number) {
  const code = currency?.trim().toUpperCase();
  const minor = cents(amount);
  return customerId && code && minor ? JSON.stringify([customerId, code, minor]) : null;
}

// 不按月份、业务员、结汇日或毛利切组。补单可能改月份和归属，结汇汇率也可能不同。
function orderKey(order: OrderCandidate, packingFee: number) {
  const payment = paymentKey(order.customer_id, order.customer_payment_currency, order.customer_payment_amount);
  const count = order.small_order_count;
  if (!payment || !Number.isSafeInteger(count) || count < 0) return null;
  const costs = [
    order.product_purchase_amount, packingFee, order.international_shipping_fee,
    order.other_fee, order.referral_commission_fee,
  ].map(cents);
  return costs.includes(null) ? null : JSON.stringify([payment, count, ...costs]);
}

export function findOrderMatches(data: DuplicateData, draft: OrderCandidate): CheckOrder[] {
  // 表单不提交打包费，数据库生成列为每件 3 元。
  const key = orderKey(draft, draft.small_order_count * 3);
  if (!key) return [];
  return data.orders.filter((order) =>
    order.id !== draft.id && orderKey(order, order.packing_fee) === key);
}

export function indexCustomerNames(customers: CheckCustomer[]) {
  const names = new Map<string, string | null>();
  for (const customer of customers) {
    for (const value of [customer.unique_name, ...(customer.other_names ?? [])]) {
      const name = value.trim().toLowerCase();
      if (!name) continue;
      // 同一客户的重复别名不造成歧义，跨客户重名则永不按名称归属。
      const previous = names.get(name);
      names.set(name, previous === undefined || previous === customer.id ? customer.id : null);
    }
  }
  return names;
}

function releaseKey(release: ReleaseCandidate, names: Map<string, string | null>) {
  const customer = release.customer_id ?? names.get(release.customer_name.trim().toLowerCase()) ?? null;
  return paymentKey(customer, release.release_currency, release.release_amount);
}

/** 按名称无法唯一确认客户的旧收款不作推断，也不计入已完成核对。 */
export function unlinkedReleaseCount(data: DuplicateData) {
  const names = indexCustomerNames(data.customers);
  return data.releases.filter((r) => r.status !== "cancelled" &&
    !r.allocation_customer_id && !r.customer_id &&
    !names.get(r.customer_name.trim().toLowerCase())).length;
}

// 只比较发布总额。拆分后某一分配行的金额相同，不能推断整笔收款重复。
function publishedByPayment(data: DuplicateData) {
  const names = indexCustomerNames(data.customers);
  const published = new Map<string, CheckRelease[]>();
  for (const release of data.releases) {
    if (release.status === "cancelled") continue;
    const customer_id = release.allocation_customer_id ?? release.customer_id;
    const key = releaseKey({ ...release, customer_id }, names);
    if (key) append(published, key, release);
  }
  return published;
}

function append<T>(groups: Map<string, T[]>, key: string, entry: T) {
  const group = groups.get(key);
  if (group) group.push(entry);
  else groups.set(key, [entry]);
}

export function findReleaseMatches(data: DuplicateData, orderId: string, amount: number): CheckRelease[] {
  const order = data.orders.find((item) => item.id === orderId);
  if (!order) return [];
  const key = paymentKey(order.customer_id, order.customer_payment_currency, amount);
  return key ? publishedByPayment(data).get(key) ?? [] : [];
}

function settlementIndex(data: DuplicateData) {
  const orders = new Map(data.orders.map((order) => [order.id, order]));
  const allocated = new Map<string, CheckOrder[]>();
  const directByPayment = new Map<string, Direct[]>();
  for (const row of data.orderSettlements) {
    const order = orders.get(row.order_id);
    if (!order) continue;
    // 冲销会删除对应结汇记录。只读取仍在的结汇行，不从已作废分配历史反推。
    if (row.source_settlement_release_id !== null) {
      append(allocated, row.source_settlement_release_id, order);
      continue;
    }
    const key = paymentKey(order.customer_id, order.customer_payment_currency, row.settlement_amount);
    if (key) append(directByPayment, key, { order, direct: row });
  }
  return { allocated, directByPayment };
}

export function findDirectMatches(data: DuplicateData, draft: ReleaseCandidate): Direct[] {
  const key = releaseKey(draft, indexCustomerNames(data.customers));
  return key ? settlementIndex(data).directByPayment.get(key) ?? [] : [];
}

function receiptMatches(data: DuplicateData) {
  const { allocated, directByPayment } = settlementIndex(data);
  const matches: ReceiptMatch[] = [];
  for (const [key, releases] of publishedByPayment(data)) {
    const payments = directByPayment.get(key);
    if (!payments) continue;
    for (const release of releases) {
      const allocatedOrders = allocated.get(release.id) ?? [];
      for (const payment of payments) matches.push({ ...payment, release, allocatedOrders });
    }
  }
  // 先列已分配的款项，未分配的只作为待核对线索。
  return matches.sort((a, b) => Number(!!b.allocatedOrders.length) - Number(!!a.allocatedOrders.length));
}

/** 输入须为当前角色的完整可见数据。只读生成疑点，不合并订单或改写应付金额。 */
export function checkDuplicates(data: DuplicateData): DuplicateReport {
  const grouped = new Map<string, CheckOrder[]>();
  const seen = new Set<string>();
  for (const order of data.orders) {
    const key = orderKey(order, order.packing_fee);
    if (!key || seen.has(order.id)) continue;
    seen.add(order.id);
    append(grouped, key, order);
  }
  const orders: DuplicateOrderGroup[] = [];
  const commissions: DuplicateCommissionGroup[] = [];
  const byOrder = new Map(data.commissions?.map((row) => [row.order_id, row]));
  for (const items of grouped.values()) {
    if (items.length < 2) continue;
    orders.push({ items });
    // 已支付仍是比对依据。两次计提的受益人、结汇牌价和实际提成可以不同。
    const accrued: DuplicateCommissionGroup["items"] = [];
    for (const order of items) {
      const commission = byOrder.get(order.id);
      if (order.status === "settled" && commission && commission.status !== "cancelled" &&
        cents(commission.commission_amount_rmb)) accrued.push({ order, commission });
    }
    if (accrued.length > 1) commissions.push({ items: accrued });
  }
  return { orders, receipts: receiptMatches(data), commissions };
}
