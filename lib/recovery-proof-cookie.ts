import type { NextResponse } from "next/server";
import type { Session } from "@supabase/supabase-js";
import {
  createPasswordRecoveryProof,
  PASSWORD_RECOVERY_PROOF_COOKIE,
} from "./password-recovery-session";
import { getServerSupabaseClient } from "./supabase-server";

export async function setRecoveryProofCookie(
  response: NextResponse,
  session: Session | null,
  publicOrigin: string,
) {
  const supabase = await getServerSupabaseClient();
  const accessToken = session?.access_token;
  const { data: claimsData, error: claimsError } = accessToken
    ? await supabase.auth.getClaims(accessToken)
    : { data: null, error: null };
  const sessionId = claimsData?.claims.session_id;
  const recoveryProof = sessionId
    ? createPasswordRecoveryProof(sessionId)
    : null;

  if (claimsError || !recoveryProof) {
    return false;
  }

  response.cookies.set(PASSWORD_RECOVERY_PROOF_COOKIE, recoveryProof, {
    httpOnly: true,
    maxAge: 15 * 60,
    path: "/forgot-password",
    sameSite: "lax",
    secure: publicOrigin.startsWith("https://"),
  });
  return true;
}
