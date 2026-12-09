import { NextResponse } from "next/server";

import {
  getBusinessVipErrorCode,
  manageWholesaleVipMembership,
  type BusinessVipMembershipAction,
} from "@/lib/business-vip-management";
import { getServerSupabaseClient } from "@/lib/supabase-server";

const STATUS_BY_ERROR_CODE = {
  businessUnavailable: 503,
  forbidden: 403,
  invalidInput: 400,
  notFound: 404,
  processed: 409,
  serviceUnavailable: 503,
  unknown: 500,
} as const;

export async function POST(request: Request) {
  try {
    const payload: unknown = await request.json();
    if (!isRecord(payload) || payload.business !== "wholesale" || payload.operation !== "manageWholesale") {
      throw new Error("business_vip_invalid_input");
    }
    const action = normalizeMembershipAction(payload.action);
    const targetId = normalizeString(payload.targetId);
    await manageWholesaleVipMembership(await getServerSupabaseClient(), {
      action,
      targetId,
      note: typeof payload.note === "string" ? payload.note : null,
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    const code = getBusinessVipErrorCode(error);
    return NextResponse.json({ error: code }, { status: STATUS_BY_ERROR_CODE[code] });
  }
}

function normalizeMembershipAction(
  value: unknown,
): BusinessVipMembershipAction {
  if (value === "open" || value === "renew") {
    return value;
  }

  throw new Error("business_vip_invalid_input");
}

function normalizeString(value: unknown) {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }

  throw new Error("business_vip_invalid_input");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
