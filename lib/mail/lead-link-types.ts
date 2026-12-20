export type MailLeadLinkAction = "submit" | "approve" | "reject";

export type MailLeadLinkItem = {
  receiptId: string;
  revision: string;
  refCode: string | null;
  sentAt: string;
  recipient: string;
  recipientKind: "to" | "cc" | "bcc";
  subject: string;
  sender: string;
  status: "unmatched" | "ambiguous" | "pending" | "rejected";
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
