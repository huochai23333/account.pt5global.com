import { getSupabaseServiceRoleClient as database } from "@/lib/supabase-admin-server";
import { processInboundEventBatch } from "./mail-inbound-worker";
import {
  cleanupExpiredMailUploads,
  recoverInterruptedMailTasks,
  renewMailWatchIfNeeded,
} from "./mail-maintenance";
import { processMailNotificationBatch } from "./mail-notification-worker";
import { processOutboundJobBatch } from "./mail-outbound-worker";
import { activeMailbox, backfill, checkGoogle, reconcile } from "./mail-recovery";
import { GoogleAuthorizationError } from "./mail-google-credentials";

const jobs = {
  async renew() {
    const box = await activeMailbox();
    if (!box) return;
    await renewMailWatchIfNeeded();
    const watch = await database()
      .from("mail_shared_mailbox_watches")
      .select("expiration,renewal_error")
      .eq("mailbox_id", box.id)
      .single();
    if (
      watch.error ||
      watch.data?.renewal_error ||
      !(Date.parse(watch.data?.expiration) > Date.now())
    )
      throw Error("renew");
  },
  reconcile,
  backfill,
  async check() {
    const box = await activeMailbox();
    if (box) await checkGoogle(box.id);
  },
  async queues() {
    await recoverInterruptedMailTasks();
    const results = await Promise.allSettled([
      processInboundEventBatch(),
      processOutboundJobBatch(),
      processMailNotificationBatch(),
      cleanupExpiredMailUploads(),
    ]);
    if (results.some((r) => r.status === "rejected")) throw Error("queues");
  },
};

async function run(task: keyof typeof jobs, force: boolean) {
  const db = database();
  const { data: lease, error } = await db.rpc("claim_mail_task", {
    p_task: task,
    p_force: force,
  });
  if (error) throw error;
  if (!lease) return "skipped";
  let fault: string | null = null;
  try {
    await jobs[task]();
  } catch (e) {
    fault = e instanceof GoogleAuthorizationError ? "authorization" : task;
    if (fault === "authorization") {
      const { data: saved, error: saveError } = await db
        .from("mail_shared_mailboxes")
        .update({
          status: "reauthorization_required",
          last_error: "Google 授权已失效",
        })
        .eq("status", "active")
        .select("id");
      if (saveError || saved?.length !== 1 || !saved[0].id) fault = "check";
    }
  }
  const { data: finished, error: finishError } = await db.rpc("finish_mail_task", {
    p_task: task,
    p_lease: lease,
    p_fault: fault,
  });
  if (finishError || finished !== true) throw Error("lease");
  return fault ? "failed" : "ok";
}

export async function processMailQueues(
  action: "manual" | "tick" | "check" | "recover" | "resume" = "tick",
) {
  const force = action === "recover";
  if (action === "check") return { check: await run("check", true) };
  if (action === "resume") return { backfill: await run("backfill", true) };
  if (force) {
    const { data: reset, error } = await database()
      .from("mail_inbound_events")
      .update({ attempt_count: 0, available_at: new Date().toISOString() })
      .eq("status", "failed")
      .gte("attempt_count", 6)
      .select("id,attempt_count");
    if (error || !reset || reset.some((row) => !row.id || row.attempt_count !== 0))
      throw Error("reset");
  }
  const [renew, reconciliation, check] = await Promise.all([
    run("renew", force),
    run("reconcile", force),
    run("check", force),
  ]);
  const [queues, history] = await Promise.all([
    run("queues", force || action === "manual"),
    run("backfill", force),
  ]);
  return { renew, reconciliation, check, queues, history };
}
