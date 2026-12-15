import "server-only";
import { getSupabaseServiceRoleClient as database } from "@/lib/supabase-admin-server";
import { gmailJson } from "./mail-google-api";
import { getSharedAccessToken } from "./mail-google-credentials";
import { processInboundMessage } from "./mail-inbound-worker";

export async function activeMailbox() {
  const { data, error } = await database()
    .from("mail_shared_mailboxes")
    .select("id,email_hash,status")
    .maybeSingle();
  if (error) throw error;
  return data?.status === "active" ? data : null;
}
export async function checkGoogle(mailboxId: string) {
  const token = await getSharedAccessToken(mailboxId);
  const profile = await gmailJson<{ historyId: string }>(token, "/profile?fields=historyId");
  if (!/^\d+$/.test(profile.historyId)) throw Error("invalid_history");
  return profile.historyId;
}

export async function reconcile() {
  const db = database(),
    box = await activeMailbox();
  if (!box) return;
  const { data: gap, error } = await db
    .from("mail_recovery")
    .select("since_at,until_at")
    .eq("mailbox_id", box.id)
    .maybeSingle();
  if (error) throw error;
  const cursor = await checkGoogle(box.id);
  if (gap && !gap.until_at) {
    const reply = await db.rpc("begin_mail_recovery", {
      p_box: box.id,
      p_cursor: cursor,
      p_since: gap.since_at,
    });
    if (reply.error || !reply.data) throw Error("bootstrap");
  }
  const pending = await db
    .from("mail_inbound_events")
    .select("id")
    .eq("mailbox_id", box.id)
    .in("status", ["pending", "processing"])
    .limit(1);
  if (pending.error) throw pending.error;
  if (pending.data.length) return;
  const { data: saved, error: saveError } = await db
    .from("mail_inbound_events")
    .insert({
      mailbox_id: box.id,
      notified_email_hash: box.email_hash,
      target_history_id: cursor,
      pubsub_message_id: "poll-" + crypto.randomUUID(),
      published_at: new Date().toISOString(),
      status: "pending",
    })
    .select("id")
    .single();
  if (saveError || !saved?.id) throw Error("poll");
}

type Progress = {
  mailbox_id: string;
  since_at: string;
  until_at: string;
  page_token: string | null;
  remaining: string[];
  final_page: boolean;
  completed_at: string | null;
  added: number;
  duplicates: number;
  quarantined: number;
  ignored: number;
  rejected: number;
  revision: number;
};

export async function replayPage(
  state: Progress,
  token: string,
  save: (state: Progress) => Promise<void>,
) {
  const deadline = Date.now() + 22000;
  if (!state.remaining.length && !state.final_page) {
    const after = Math.floor(Date.parse(state.since_at) / 1000) - 1;
    const before = Math.floor(Date.parse(state.until_at) / 1000) + 1;
    const query = new URLSearchParams({
      q: "after:" + after + " before:" + before,
      maxResults: "10",
      labelIds: "INBOX",
      fields: "messages(id),nextPageToken",
    });
    if (state.page_token) query.set("pageToken", state.page_token);
    const page = await gmailJson<{
      messages?: { id: string }[];
      nextPageToken?: string;
    }>(token, "/messages?" + query);
    if (page.nextPageToken && page.nextPageToken === state.page_token) throw Error("pagination");
    state.remaining = (page.messages ?? []).map((x) => x.id);
    state.final_page = !page.nextPageToken;
    state.page_token = page.nextPageToken ?? null;
    await save(state);
  }
  while (state.remaining.length && Date.now() < deadline) {
    const result = await processInboundMessage(state.mailbox_id, token, state.remaining[0], true);
    state[result]++;
    state.remaining.shift();
    await save(state);
  }
  if (state.final_page && !state.remaining.length) {
    state.completed_at = new Date().toISOString();
    await save(state);
  }
}

export async function backfill() {
  const db = database();
  const { data, error } = await db
    .from("mail_recovery")
    .select(
      "mailbox_id,since_at,until_at,remaining,page_token,final_page,completed_at,added,duplicates,quarantined,ignored,rejected,revision",
    )
    .is("completed_at", null)
    .maybeSingle<Progress>();
  if (error) throw error;
  if (!data?.until_at) return;
  const box = await activeMailbox();
  if (box?.id !== data.mailbox_id) return;
  await replayPage(data, await getSharedAccessToken(data.mailbox_id), async (state) => {
    const { mailbox_id, revision, ...patch } = state;
    const { data: saved, error: saveError } = await db
      .from("mail_recovery")
      .update({ ...patch, revision: revision + 1 })
      .eq("mailbox_id", mailbox_id)
      .eq("revision", revision)
      .select("revision")
      .single();
    if (saveError || saved?.revision !== revision + 1) throw Error("checkpoint");
    state.revision++;
  });
}
