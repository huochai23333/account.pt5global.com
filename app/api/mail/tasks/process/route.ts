import { NextResponse } from "next/server";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";
import { processMailQueues } from "@/lib/mail/mail-worker";

export const maxDuration = 60;

async function authorized(request: Request) {
  const expected = process.env.MAIL_TASK_SECRET?.trim();
  if (expected && request.headers.get("authorization") === "Bearer " + expected)
    return "manual" as const;
  const ticket = request.headers.get("x-pt5-ticket");
  if (!ticket || !/^([0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12})$/i.test(ticket)) return false;
  const { data, error } = await getSupabaseServiceRoleClient().rpc("consume_mail_tick", {
    p_ticket: ticket,
  });
  return !error && data === true ? ("tick" as const) : false;
}

export async function POST(request: Request) {
  try {
    const action = await authorized(request);
    if (!action) return NextResponse.json({ error: "后台任务身份无效。" }, { status: 401 });
    return NextResponse.json(await processMailQueues(action));
  } catch {
    return NextResponse.json({ error: "邮件后台任务暂时无法完成。" }, { status: 500 });
  }
}
