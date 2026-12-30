import { approvalCopy } from "./approval-copy";

export function invoiceCopy(locale: string) {
  const zh = locale.startsWith("zh");
  return {
    ...approvalCopy(locale),
    statusLabels: {
      pending: zh ? "延期审批中" : "Extension pending",
      overdue: zh ? "已逾期" : "Overdue",
      active: zh ? "待还款" : "Open",
      extended: zh ? "已延期" : "Extended",
      paid: zh ? "已还清" : "Paid",
    },
    empty: zh ? "暂无授信账单" : "No credit invoices yet",
    emptyHint: zh
      ? "订单用信获批后，可在此查看各类授信的应还金额和到期日。"
      : "Approved credit appears here with the balance and due date for each line.",
    details: zh ? "账单详情" : "Invoice details",
    reference: zh ? "账单编号" : "Invoice reference",
    issued: zh ? "用信日期" : "Issued",
    due: zh ? "还款到期日" : "Due date",
    originalDue: zh ? "原到期日" : "Original due date",
    newDue: zh ? "延期后到期日" : "Revised due date",
    outstanding: zh ? "剩余应还" : "Total due",
    principal: zh ? "用信本金" : "Original principal",
    paidPrincipal: zh ? "已还本金" : "Principal repaid",
    remaining: zh ? "未还本金" : "Principal due",
    extensionFee: zh ? "延期管理费" : "Extension fee",
    overdueFee: zh ? "逾期管理费" : "Overdue fee",
    lateDays: (days: number) =>
      zh ? "逾期 " + days + " 天" : days + (days === 1 ? " day overdue" : " days overdue"),
    reviewRecovery: zh
      ? "逾期已超过 3 个月，请评估是否暂停合作并追偿。"
      : "Overdue for more than three months. Review whether to suspend the partnership and pursue recovery.",
    extensionPeriod: zh ? "延期管理费计费期间" : "Extension fee period",
    overduePeriod: zh ? "逾期管理费计费期间" : "Overdue fee period",
    period: ({ first, last, count }: { first: string; last: string; count: number }) => {
      const dates = first === last ? first : [first, last].join(zh ? " 至 " : " – ");
      const units = zh
        ? "按 " + count + " 个月计"
        : count + (count === 1 ? " month charged" : " months charged");
      return [dates, units].join(" · ");
    },
    projected: zh ? "确认后剩余应还" : "Balance after confirmation",
    requestedDate: zh ? "延期申请日" : "Requested on",
    decisionDate: zh ? "延期审批日" : "Reviewed on",
    result: zh ? "延期审批结果" : "Extension decision",
    requestedDays: zh ? "申请延期天数" : "Days requested",
    approvedDays: zh ? "批准延期天数" : "Days approved",
    extend: zh ? "申请延期" : "Request extension",
    once: zh
      ? "每张账单只能在原到期日前申请一次延期。"
      : "You can request one extension per invoice before the original due date.",
    send: zh ? "提交申请" : "Submit request",
    review: zh ? "审批延期" : "Review extension",
    approve: zh ? "批准延期" : "Approve extension",
    reject: zh ? "拒绝延期" : "Decline extension",
    activePause: zh
      ? "原到期日已过。审批期间暂停计费和新增用信，审批后按结果补算费用。"
      : "The original due date has passed. Fees and new credit use are on hold. Fees will be calculated once the decision is made.",
    charges: zh
      ? "延期期间收取延期管理费。超过延期后的到期日，或未获延期且超过原到期日，改按逾期管理费计收。两项费用按各自期间的未还本金每月 0.5% 计算，不足一个月按一个月计。"
      : "An extension fee applies during the approved period. An overdue fee applies after the revised due date, or after the original due date without approval. Each fee is 0.5% of unpaid principal per month or part of a month.",
    dayRange: (max: number) =>
      zh
        ? "从原到期日算起，可延长 1 至 " + max + " 天。"
        : "Enter 1 to " + max + " days from the original due date.",
    dayError: zh ? "请填写范围内的整数天数。" : "Enter a whole number of days within the allowed range.",
    record: zh ? "确认还款" : "Confirm repayment",
    amount: zh ? "线下还款金额（美元）" : "Amount received offline (USD)",
    restore: zh ? "确认到账并恢复额度" : "Confirm and restore credit",
    restoreCompact: zh ? "恢复额度" : "Restore credit",
    restoreValue: zh ? "本次归还本金" : "Applied to principal",
    amountError: zh
      ? "请输入大于 0 且不超过剩余应还的金额，最多保留两位小数。"
      : "Enter a positive amount up to the balance due, with at most two decimals.",
    allocationHelp: zh
      ? "还款依次抵扣延期管理费、逾期管理费和本金。确认到账后，占用额度立即更新。"
      : "Repayment covers extension fees, overdue fees, then principal. Credit in use updates immediately upon confirmation.",
    oldestFirst: zh
      ? "请先确认最早一笔未还清账单的还款。"
      : "Apply repayments to the oldest open invoice first.",
    oldest: zh ? "最早待还" : "Oldest open invoice",
    history: zh ? "还款记录" : "Repayment history",
    repaid: zh ? "还款金额" : "Amount received",
    principalPart: zh ? "归还本金" : "Principal repaid",
    today: zh ? "截至" : "As of",
  };
}
