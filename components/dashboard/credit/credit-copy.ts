import type { CreditData } from "@/lib/credit-types";

const copy = {
  title: ["授信额度", "Credit facility"],
  refresh: ["刷新", "Refresh"],
  loading: ["正在读取授信记录…", "Loading credit records…"],
  empty: ["未找到已绑定的客户档案", "No linked customer found"],
  customer: ["客户", "Customer"],
  directory: ["客户授信列表", "Customer credit directory"],
  noCustomers: ["没有符合条件的客户", "No matching customers"],
  allCustomers: ["全部客户", "All customers"],
  applied: ["已申请授信", "Applied for credit"],
  notApplied: ["未申请", "Not applied"],
  back: ["返回客户列表", "Back to customers"],
  category: ["客户类别", "Customer type"],
  registered_account: ["已注册账号", "Registered Account"],
  sales_created: ["业务员登记", "Added by Sales"],
  registeredOnly: ["仅注册账号可授信", "Only registered accounts are eligible for credit."],
  stockCap: ["每单最高 50%", "Up to 50% per order"],
  usedOrders: ["已用信订单", "Orders using credit"],
  usedOrdersEmpty: ["暂无已用信订单", "No orders using credit yet"],
  restricted: ["已暂停", "Paused"],
  search: ["搜索客户名称或档案编号", "Search by name or customer ID"],
  pending: ["待审", "Pending"],
  outstanding: ["未结账单", "Open invoices"],
  starter: ["起步授信", "Starter credit"],
  earned: ["累计授信", "Cumulative credit"],
  stock: ["库存授信", "Inventory credit"],
  open: ["已开通", "Active"],
  inactive: ["尚未开通", "Inactive"],
  available: ["可用", "Available"],
  limit: ["总额", "Limit"],
  used: ["已用", "Used"],
  perOrder: ["按库存订单核算", "Calculated per order"],
  inventory: ["库存订单已付清", "Paid inventory order"],
  wholesale: ["普通批发订单已结汇", "Settled wholesale order"],
  qualifies: ["起步授信达标依据", "Qualifying starter order"],
  reset: ["上次因连续 12 个月未下单清零", "Last reset after 12 months without orders"],
  rejected: ["用信申请已拒绝", "Credit request declined"],
  withdrawn: ["用信申请已撤回", "Credit request withdrawn"],
  stockRule: [
    "使用库存授信时，各类用信合计最多覆盖订单总额的 50%。",
    "With inventory credit, all credit combined can cover up to 50% of the order.",
  ],
  applyHint: ["选择订单，申请使用已开通的额度。", "Choose an order to use active credit."],
  orders: ["普通批发订单", "Wholesale orders"],
  inventoryOrders: ["库存订单", "Inventory orders"],
  applications: ["申请与资料", "Open facility"],
  draws: ["订单用信", "Order credit"],
  invoices: ["账单与还款", "Invoices"],
  manage: ["额度管理", "Manage"],
  frozen: ["授信已冻结，暂停新增用信。", "New credit is frozen."],
  overdue: ["存在逾期欠款，暂停新增用信。", "New credit is paused while invoices are overdue."],
  hold: [
    "账单已过原到期日，延期申请待审。暂停计费和新增用信。",
    "An extension is pending past the original due date. Charges on that invoice and new credit are paused.",
  ],
  over: ["已超出授信额度，暂停新增用信。超出金额", "New credit is paused. Amount over limit"],
  manual: ["人工调整净额", "Net adjustments"],
  automatic: ["订单自动累计", "From eligible orders"],
  missing: [
    "部分历史订单缺少汇率，暂未计入累计额度。订单数",
    "Orders excluded because exchange rates are missing",
  ],
  current: ["当前累计额度", "Current cumulative limit"],
  target: ["调整后的累计额度（USD）", "New cumulative limit (USD)"],
  difference: ["本次调整", "Change"],
  reason: ["变更原因（仅内部可见）", "Reason (internal only)"],
  adjust: ["调整额度", "Adjust limit"],
  freeze: ["冻结新增用信", "Freeze new credit"],
  unfreeze: ["解除冻结", "Unfreeze"],
  warning: ["冻结期间仍正常累计额度和登记还款。", "Accruals and repayments continue during a freeze."],
  history: ["管理记录", "Account history"],
  apply: ["申请使用额度", "Apply credit"],
  request: ["提交申请", "Submit request"],
  reserved: ["待审预留", "Reserved"],
  approved: ["已用授信", "Credit applied"],
  repaid: ["本金已还清", "Principal repaid"],
  self: ["客户自付", "Self-pay"],
  estimate: ["预计自付", "Estimated self-pay"],
  total: ["订单总额", "Order total"],
  combined: ["申请合计", "Requested"],
  rate: ["本单折算汇率", "Order exchange rate"],
  usd: ["申请金额（USD）", "Requested credit (USD)"],
  max: ["上限", "Maximum"],
  cancel: ["取消", "Cancel"],
  activate: ["前往授信额度申请开通", "Open your credit facility"],
  unavailable: ["暂无适用于本单的额度。", "No credit is available for this order."],
  saved: ["已保存", "Saved"],
  failed: [
    "暂时无法读取授信记录，请刷新重试。",
    "Credit records are unavailable. Please refresh and retry.",
  ],
  uncertain: [
    "未能确认结果，请先刷新查看最新记录。",
    "Unable to confirm the result. Refresh to check the latest records.",
  ],
  credit_amount: ["请核对金额，最多保留两位小数。", "Check the amount and use up to two decimals."],
  credit_forbidden: ["当前账号没有此操作权限。", "Your account cannot perform this action."],
  credit_conflict: ["记录已变更，请刷新后核对。", "The record changed. Refresh and review it."],
  credit_limit: [
    "申请金额超过可用额度或本单上限。",
    "Requested credit exceeds the available balance or order cap.",
  ],
  credit_payment_date: ["请核对实际还款日期。", "Check the repayment date."],
  credit_extension: ["请核对账单到期日及延期天数。", "Check the due date and extension period."],
  credit_oldest: ["请先处理最早的未清账单。", "Settle the oldest open invoice first."],
  credit_blocked: ["当前已暂停新增用信。", "New credit is currently paused."],
  credit_order: [
    "本单当前不能使用授信，请核对订单状态及汇率。",
    "Check the order status and exchange rate before applying.",
  ],
  credit_starter: [
    "开通起步授信需满足订单条件并核实接入店铺。",
    "Starter credit requires an eligible order and a verified store.",
  ],
  credit_reason: ["请填写变更原因。", "Enter a reason for this change."],
  credit_consent: [
    "请重新阅读并确认最新协议和个人担保。",
    "Read and accept the current agreement and guarantee.",
  ],
  credit_agreement_pending: ["授信协议正在更新，暂未开放签署。", "The credit agreement is being updated. Signing is temporarily unavailable."],
  credit_evidence: ["请核对申请人资料及附件。", "Check the applicant details and attachments."],
  credit_frequency: [
    "该类授信在过去 12 个月内已申请两次。",
    "This line has already been requested twice in 12 months.",
  ],
} as const;

export function creditText(locale: string) {
  const index = locale.startsWith("zh") ? 0 : 1;
  const t = (key: keyof typeof copy): string => copy[key][index];
  const money = (value: number, currency = "USD") =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency === "RMB" ? "CNY" : currency,
      currencyDisplay: "code",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  function problem(code: string) {
    return Object.hasOwn(copy, code) ? t(code as keyof typeof copy) : t("uncertain");
  }
  function restrictions(data: CreditData) {
    const excess =
      Math.max(0, data.used.starter - data.limits.starter) +
      Math.max(0, data.used.earned - data.limits.earned);
    return [
      data.frozen && t("frozen"),
      data.overdue && t("overdue"),
      data.hold && t("hold"),
      data.over_limit && [t("over"), money(excess)].join(" "),
    ]
      .filter(Boolean)
      .join(" ");
  }
  return { t, money, problem, restrictions };
}
