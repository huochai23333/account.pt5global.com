import { getServerSupabaseClient } from "@/lib/supabase-server";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";
import { getCurrentSessionContext } from "@/lib/current-session-context";
import { isWholesaleSalesRole } from "@/lib/sales-staff-roles";
import { createBlindIndex } from "@/lib/mail/mail-security";
import {
  matchPendingReplies,
  pendingForAssignment,
  type FollowupSource,
  type FollowupBoard,
} from "@/lib/sales-lead-followup";

async function waitingReplies(rows: FollowupSource["active"], userId: string, admin: boolean) {
  const replies = new Set<string>();
  if (!rows.some((row) => row.email)) return { replies, stale: false };
  const secret = process.env.MAIL_EMAIL_HASH_SECRET?.trim() ?? "";
  const match = matchPendingReplies(rows, (email) => createBlindIndex(email, secret));
  const db = getSupabaseServiceRoleClient(),
    keys = [...match.keys()];
  const signal = AbortSignal.timeout(6000);
  const box = await db
    .from("mail_shared_mailboxes")
    .select("status,last_error,last_synced_at")
    .abortSignal(signal)
    .maybeSingle();
  const stale = Boolean(
    box.error ||
    box.data?.status !== "active" ||
    box.data?.last_error ||
    !(Date.parse(box.data?.last_synced_at ?? "") >= Date.now() - 30 * 60000),
  );
  // Limit URL size and read all pages even when one address has multiple conversations.
  for (let i = 0; i < keys.length; i += 60) {
    for (let offset = 0; ; offset += 250) {
      let query = db
        .from("mail_threads")
        .select("customer_email_hash,last_inbound_at")
        .is("deleted_at", null)
        .eq("intake_status", "active")
        .eq("state", "waiting_pt5")
        .in("customer_email_hash", keys.slice(i, i + 60))
        .order("id")
        .range(offset, offset + 249)
        .abortSignal(signal);
      if (!admin) query = query.eq("assigned_user_id", userId);
      const { data, error } = await query;
      if (error || !data) throw Error("mail_unavailable");
      for (const thread of data) {
        const row = match.get(thread.customer_email_hash);
        if (row && thread.last_inbound_at && pendingForAssignment(row, thread.last_inbound_at))
          replies.add(row.assignment);
      }
      if (data.length < 250) break;
    }
  }
  return { replies, stale };
}
export async function GET() {
  try {
    const db = await getServerSupabaseClient();
    const { user, role, status } = await getCurrentSessionContext(db);
    if (!user || status !== "active" || (role !== "administrator" && !isWholesaleSalesRole(role)))
      return new Response(null, { status: 403 });
    const { data, error } = await db.rpc("get_sales_lead_followup");
    if (error || !data) throw Error("followup_unavailable");
    const source = data as FollowupSource;
    const mail = await waitingReplies(source.active, user.id, role === "administrator").catch(
      () => null,
    );
    const result: FollowupBoard = {
      asOf: source.asOf,
      cohorts: source.cohorts,
      mailUnavailable: !mail,
      mailStale: mail?.stale ?? false,
      active: source.active.map((row) => {
        const {
          id,
          name,
          owner,
          person,
          assignment,
          claimed,
          first,
          last,
          next,
          expires,
          manualReply,
        } = row;
        return {
          id,
          name,
          owner,
          person,
          assignment,
          claimed,
          first,
          last,
          next,
          expires,
          manualReply,
          mailReply: mail?.replies.has(assignment) ?? false,
        };
      }),
    };
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
