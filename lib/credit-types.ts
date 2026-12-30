import type { AppRole } from "./auth-routing";
import type { CreditInvoice } from "./credit-invoice-types";
export type { CreditInvoice } from "./credit-invoice-types";

export type CreditKind = "wholesale" | "inventory";
export const creditLines = ["starter", "stock", "earned"] as const;
export type CreditLine = (typeof creditLines)[number];
export type CreditAmounts = Record<CreditLine, number>;
export type CreditApplication = {
  id: string;
  lines: string[];
  approved: string[];
  status: "pending" | "approved" | "rejected";
  store: string | null;
  reason: string | null;
  can_manage: boolean;
  created_at: string;
  reviewed_at: string | null;
};

export type CreditDraw = {
  id: string;
  kind: CreditKind;
  order_id: string;
  order_number: string;
  total: number;
  currency: string;
  rate: number;
  status: "pending" | "approved" | "rejected" | "withdrawn";
  requested: CreditAmounts;
  approved: CreditAmounts | null;
  can_manage: boolean;
  can_withdraw?: boolean;
  reason: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type CreditCustomer = {
  id: string;
  name: string;
  role: AppRole;
  pending: number;
  unpaid: number;
};
export type CreditData = {
  customer_id: string;
  name: string;
  role: AppRole;
  lines: string[];
  can_manage: boolean;
  starter_ok: boolean;
  agreement_ready: boolean;
  starter_order?: { number: string; kind: CreditKind; usd: number } | null;
  reset_on?: string | null;
  frozen: boolean;
  overdue: boolean;
  hold: boolean;
  over_limit: boolean;
  earned?: number;
  adjustment?: number;
  missing_rates?: number;
  adjustments?: {
    action: string;
    amount: number;
    reason: string;
    created_at: string;
    actor: string;
    previous_limit: number | null;
    result_limit: number | null;
  }[];
  limits: CreditAmounts;
  available: CreditAmounts;
  reserved: CreditAmounts;
  used: CreditAmounts;
  applications: CreditApplication[];
  draws: CreditDraw[];
  invoices: CreditInvoice[];
};
export type CreditPanelProps = {
  data: CreditData;
  busy: boolean;
  error?: string | null;
  run: (action: string, payload: Record<string, unknown>) => Promise<boolean>;
};

export type CreditOrderInfo = {
  id: string;
  customer_id: string;
  status: "pending" | "approved" | null;
  previous_status?: "rejected" | "withdrawn" | null;
  amount: number;
  remaining: number;
  rate: number | null;
  eligible: boolean;
  number: string;
};
