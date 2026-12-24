export type MailLeadLinkAction = "submit" | "approve" | "reject";
export type MailLeadBatchAction = "approve" | "reject" | "ignore" | "restore";

export const MAIL_LEAD_BATCH_LIMIT = 100;

export type MailLeadBatchReceipt = {
  receiptId: string;
  revision: string;
  assignmentId: string | null;
};

export type MailLeadBatchRequest = {
  action: MailLeadBatchAction;
  items: MailLeadBatchReceipt[];
};

export type MailLeadBatchResult = { ok: true; applied: number; skipped: number };

// 批量请求可能只成功一部分。两端都核对数量，缺少回执时不能显示成功。
export function isMailLeadBatchResult(data: unknown, total: number): data is MailLeadBatchResult {
  if (!data || typeof data !== "object") return false;
  const { ok, applied, skipped } = data as Partial<MailLeadBatchResult>;
  return ok === true && typeof applied === "number" && Number.isInteger(applied) && applied >= 0 &&
    typeof skipped === "number" && Number.isInteger(skipped) && skipped >= 0 && applied + skipped === total;
}

export type MailLeadLinkItem = {
  receiptId: string;
  revision: string;
  refCode: string | null;
  sentAt: string;
  recipient: string;
  recipientKind: "to" | "cc" | "bcc";
  subject: string;
  sender: string;
  status: "unmatched" | "ambiguous" | "pending" | "rejected" | "ignored" | "duplicate";
  isOwn: boolean;
  selectedAssignmentId: string | null;
  candidates: Array<{
    assignmentId: string;
    name: string;
    email: string | null;
    claimedAt: string;
    endedAt: string | null;
  }>;
};
