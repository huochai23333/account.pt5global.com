import { NextRequest, NextResponse } from "next/server";
import { requireAuthUserReceipt } from "@/lib/auth-operation-receipts";
import { emailCodeLength } from "@/lib/email-code-settings";
import { getRequestPublicOrigin } from "@/lib/public-site-origin";
import { setRecoveryProofCookie } from "@/lib/recovery-proof-cookie";
import {
  readLimitedJsonBody,
  RequestBodyTooLargeError,
} from "@/lib/server-request-body";
import { getServerSupabaseClient } from "@/lib/supabase-server";

export async function POST(request: NextRequest) {
  const origin = getRequestPublicOrigin(request);
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    request.headers.get("origin") !== origin
  ) {
    return new NextResponse(null, { status: 403 });
  }
  let body: unknown;
  try {
    body = await readLimitedJsonBody(request, 2048);
  } catch (error) {
    return new NextResponse(null, {
      status: error instanceof RequestBodyTooLargeError ? 413 : 400,
    });
  }
  if (!body || typeof body !== "object")
    return new NextResponse(null, { status: 400 });
  const { email, token, type } = body as Record<string, unknown>;
  if (
    typeof email !== "string" ||
    email.length > 254 ||
    typeof token !== "string" ||
    token.length !== emailCodeLength ||
    !/^\d+$/.test(token) ||
    (type !== "signup" && type !== "recovery")
  ) {
    return new NextResponse(null, { status: 400 });
  }
  const supabase = await getServerSupabaseClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token, type });
  if (error)
    return new NextResponse(null, {
      status:
        error.status === 429
          ? 429
          : error.status && error.status >= 500
            ? 503
            : 400,
    });
  try {
    requireAuthUserReceipt(data, {
      expectedEmail: email,
      errorMessage: "verification_receipt_invalid",
    });
    if (!data.session) throw new Error("verification_session_missing");
  } catch {
    return new NextResponse(null, { status: 503 });
  }
  const response = new NextResponse(null, { status: 204 });
  if (
    type === "recovery" &&
    !(await setRecoveryProofCookie(response, data.session, origin))
  ) {
    return new NextResponse(null, { status: 503 });
  }
  return response;
}
