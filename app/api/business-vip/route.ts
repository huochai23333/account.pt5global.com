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
    const receipt = readReceipt(payload);
    const rechargeId = await manageWholesaleVipMembership(await getServerSupabaseClient(), {
      action,
      targetId,
      note: typeof payload.note === "string" ? payload.note : null,
      receipt,
    });
    return NextResponse.json(receipt ? { ok: true, rechargeId, requestId: receipt.requestId } : { ok: true });
  } catch (error) {
    const code = getBusinessVipErrorCode(error);
    return NextResponse.json({ error: code }, { status: STATUS_BY_ERROR_CODE[code] });
  }
}

function readReceipt(payload: Record<string, unknown>) {
  // 只允许已打开的旧版页面省略整对字段。格式错误的请求不能退回旧接口。
  if (!("requestId" in payload) && !("expectedExpiresAt" in payload)) return undefined;
  const { requestId, expectedExpiresAt } = payload;
  if (
    typeof requestId !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(requestId) ||
    (expectedExpiresAt !== null && (
      typeof expectedExpiresAt !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(expectedExpiresAt) ||
      !Number.isFinite(Date.parse(expectedExpiresAt))
    ))
  ) {
    throw new Error("business_vip_invalid_input");
  }
  // 保留来自 Postgres 的微秒值，以便在锁内与原始到期时间精确核对。
  return { requestId, expectedExpiresAt };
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
