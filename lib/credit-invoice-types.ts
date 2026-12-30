import type { CreditKind, CreditLine } from "./credit-types";

export type CreditRepayment = {
  paid_on: string;
  amount: number;
  principal: number;
  extension_fee: number;
  overdue_fee: number;
};

export type CreditInvoice = {
  id: string;
  customer_id: string;
  draw_id: string;
  line: CreditLine;
  order_number: string;
  order_id: string;
  kind: CreditKind;
  principal: number;
  issued_on: string;
  due_on: string;
  effective_due_on: string;
  paid_principal: number;
  remaining_principal: number;
  extension_fee: number;
  overdue_fee: number;
  outstanding: number;
  status: "active" | "extended" | "pending" | "overdue" | "paid";
  extension_status: "pending" | "approved" | "rejected" | null;
  requested_days: number | null;
  approved_days: number | null;
  requested_on: string | null;
  reviewed_on: string | null;
  business_today: string;
  oldest: boolean;
  can_extend: boolean;
  can_repay: boolean;
  can_review: boolean;
  version: number;
  repayments: CreditRepayment[];
};
