import "server-only";
import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";
import { requireMailAdministrator } from "./mail-identity";
import type { MailIdentity } from "./mail-types";

export async function readMailHealth(identity: MailIdentity) {
  requireMailAdministrator(identity);
  const db = getSupabaseServiceRoleClient();
  const [box, watch, tasks, gap, sent, failed] = await Promise.all([
    db.from("mail_shared_mailboxes").select("status,last_synced_at,last_error").maybeSingle(),
    db.from("mail_shared_mailbox_watches").select("expiration,renewal_error").maybeSingle(),
    db.from("mail_worker_state").select("task,last_ok,fault,failures,next_at"),
    db
      .from("mail_recovery")
      .select("since_at,until_at,completed_at,added,ignored,duplicates,rejected,quarantined")
      .maybeSingle(),
    db
      .from("mail_outbound_jobs")
      .select("status,updated_at")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("mail_inbound_events")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed"),
  ]);
  for (const item of [box, watch, tasks, gap, sent, failed]) if (item.error) throw item.error;
  const task = (key: string) => tasks.data?.find((row) => row.task === key);
  const recent = (value: string | null, minutes: number) =>
    !!value && Date.parse(value) >= Date.now() - minutes * 60000;
  const checked = task("check")?.last_ok ?? null;
  const synced = box.data?.last_synced_at ?? null;
  const expires = watch.data?.expiration ?? null;
  const connected = box.data?.status === "active";
  const authorized = connected && !task("check")?.fault && recent(checked, 12);
  const subscribed = !!expires && Date.parse(expires) > Date.now() && !watch.data?.renewal_error;
  const receiving =
    authorized &&
    subscribed &&
    recent(synced, 30) &&
    !box.data?.last_error &&
    !failed.count &&
    recent(task("queues")?.last_ok, 5);
  const errors = (tasks.data ?? [])
    .filter((row) => row.fault)
    .map((row) => ({
      name: row.task,
      count: row.failures,
      stopped: !row.next_at,
    }));
  const outbound = sent.data?.status ?? "unknown";
  return {
    authorized,
    connected,
    status: box.data?.status ?? "disconnected",
    receiving,
    subscribed,
    checked,
    synced,
    expires,
    outbound,
    sentAt: sent.data?.updated_at ?? null,
    failed: failed.count ?? 0,
    errors,
    gap: gap.data,
    attention:
      !receiving ||
      !!errors.length ||
      !!(gap.data && !gap.data.completed_at) ||
      ["failed", "partial_failed", "retrying"].includes(outbound),
  };
}
export type MailHealth = Awaited<ReturnType<typeof readMailHealth>>;
