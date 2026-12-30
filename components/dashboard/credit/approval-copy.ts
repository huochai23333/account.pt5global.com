import { creditText } from "./credit-copy";

export function approvalCopy(locale: string) {
  const zh = locale.startsWith("zh");
  const { t, money } = creditText(locale);
  const date = new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return {
    money,
    usedOrdersEmpty: t("usedOrdersEmpty"),
    date: (iso: string) => date.format(new Date(iso)),
    search: zh ? "搜索订单号" : "Search by order number",
    status: zh ? "筛选状态" : "Filter by status",
    all: zh ? "全部状态" : "All statuses",
    reset: zh ? "清除筛选" : "Clear filters",
    noMatches: zh ? "没有符合筛选条件的订单" : "No matching orders",
    close: zh ? "关闭" : "Close",
    cancel: t("cancel"),
    failure: t("uncertain"),
    kind: {
      inventory: zh ? "库存订单" : "Inventory order",
      wholesale: zh ? "普通批发订单" : "Wholesale order",
    },
    line: {
      starter: t("starter"),
      earned: t("earned"),
      stock: t("stock"),
    },
    drawStatus: {
      pending: zh ? "待审批" : "Pending",
      approved: zh ? "已批准" : "Approved",
      rejected: zh ? "已拒绝" : "Declined",
      withdrawn: zh ? "已撤回" : "Withdrawn",
    },
    partial: zh ? "部分批准" : "Partially approved",
    empty: zh ? "暂无用信申请" : "No credit requests yet",
    emptyHint: zh
      ? "客户可在订单列表中选择订单申请使用授信额度。"
      : "Credit can be requested from an eligible order in the order list.",
    orderTotal: t("total"),
    requested: zh ? "申请用信" : "Requested",
    reserved: zh ? "已预留" : "Reserved",
    orderReserved: zh ? "本单预留" : "Reserved for this order",
    allReserved: zh ? "全部预留（含本单）" : "Total reserved",
    freeBalance: zh ? "预留后剩余可用" : "Available after reserves",
    stockRoom: zh ? "本单 50% 上限剩余" : "Room under 50% cap",
    approved: zh ? "批准用信" : "Approved credit",
    selfPay: t("self"),
    review: zh ? "审批用信" : "Review request",
    submitted: zh ? "申请日期" : "Submitted",
    reviewed: zh ? "处理日期" : "Decision date",
    approve: zh ? "确认批准" : "Approve",
    approvePartial: zh ? "确认部分批准" : "Approve partial amount",
    reject: zh ? "拒绝申请" : "Decline request",
    withdraw: zh ? "撤回申请" : "Withdraw request",
    withdrawal: zh
      ? "撤回后，本次申请预留的额度将立即释放。"
      : "Withdrawing releases the credit reserved for this order.",
    reason: zh ? "审批备注（仅内部可见）" : "Review note (internal only)",
    decisionHelp: zh
      ? "按项填写批准金额（美元），不批准的项填 0。"
      : "Enter amounts in USD. Use 0 to decline a line.",
    cap: t("stockRule"),
    noApproval: zh ? "如全部不予批准，请选择拒绝申请。" : "To decline every line, choose Decline request.",
    invalid: zh
      ? "金额不得超过申请额，最多保留两位小数。"
      : "Use up to two decimals and stay within the requested amount.",
    confirmDecline: zh ? "确认拒绝" : "Confirm decline",
    declineHelp: zh
      ? "拒绝后将释放这笔申请预留的全部额度。"
      : "Declining releases all credit reserved for this request.",
    paused: zh ? "此客户已暂停新增用信，暂时无法批准。" : "New credit use is on hold for this customer.",
    allocation: (line: string, request: string, approved?: string) =>
      approved ? [line, request, "→", approved].join(" ") : [line, request].join(" "),
  };
}
