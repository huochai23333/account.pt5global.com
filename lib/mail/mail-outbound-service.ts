import { getLocale } from "next-intl/server";

import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";

import { outboundAttachmentStatus } from "./mail-attachment-policy";
import { getMailEnv } from "./mail-env";
import { MailConfirmedRejection } from "./mail-confirmed-rejection";
import { decryptMailValue, encryptMailValue } from "./mail-security";
import { assertThreadAccess, databaseError } from "./mail-thread-access";
import type { MailIdentity, OutboundJobReceipt, OutboundMessageInput } from "./mail-types";

/** 发信请求与状态查询共用同一发送标识，避免页面重试建立第二个任务。 */

function normalizeAddressList(values: string[]) {
  const result = [...new Set(values.map((value) => value.trim().toLowerCase()).filter(Boolean))];
  if (result.some((value) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))) {
    throw new MailConfirmedRejection("请检查收件人邮箱地址。");
  }
  return result;
}

export async function createOutboundMessage(identity: MailIdentity, message: OutboundMessageInput) {
  const to = normalizeAddressList(message.to);
  const bcc = normalizeAddressList(message.bcc);
  if (to.length === 0) throw new MailConfirmedRejection("请至少填写一个收件人。");
  if (message.attachmentIds.length > 10)
    throw new MailConfirmedRejection("每封邮件最多添加 10 个附件。");
  if (!message.idempotencyKey.trim()) throw new MailConfirmedRejection("发送标识不能为空。");
  if (message.threadId) await assertThreadAccess(identity, message.threadId);

  const supabase = getSupabaseServiceRoleClient();
  const [mailboxResult, profileResult, existingResult] = await Promise.all([
    supabase.from("mail_shared_mailboxes").select("id,status").eq("status", "active").maybeSingle(),
    supabase
      .from("mail_agent_profiles")
      .select("user_id,signature_html_enc,version")
      .eq("user_id", identity.userId)
      .eq("enabled", true)
      .maybeSingle(),
    supabase
      .from("mail_outbound_jobs")
      .select("id,status")
      .eq("actor_user_id", identity.userId)
      .eq("idempotency_key", message.idempotencyKey)
      .maybeSingle(),
  ]);
  if (mailboxResult.error || profileResult.error || existingResult.error)
    databaseError(
      "发信条件暂时无法确认。",
      mailboxResult.error ?? profileResult.error ?? existingResult.error,
    );
  if (!mailboxResult.data) throw new Error("公司邮箱尚未连接或当前不可用。");
  if (!profileResult.data) throw new Error("请先让管理员完善你的发件资料。");
  if (existingResult.data)
    return {
      jobId: existingResult.data.id as string,
      status: existingResult.data.status as string,
      created: false,
    };

  // 旧任务继续按原标识核对。旧页面新提交的抄送必须明确拒绝，不能静默漏发。
  if (message.cc !== undefined && (!Array.isArray(message.cc) || message.cc.length !== 0)) {
    throw new MailConfirmedRejection(
      (await getLocale()) === "en"
        ? "Cc is no longer available. Refresh the page and check the recipients before sending."
        : "抄送功能已停用，请刷新页面，核对收件人后再发送。",
    );
  }
  if (message.signatureVersion !== undefined &&
      message.signatureVersion !== Number(profileResult.data.version)) {
    throw new MailConfirmedRejection("发件设置已更新，请刷新页面，核对签名后再发送。");
  }
  let totalBytes = 0;
  if (message.attachmentIds.length > 0) {
    const { data: uploads, error } = await supabase
      .from("mail_uploads")
      .select("id,byte_size,scan_status,scan_error,consumed_at,expires_at")
      .eq("user_id", identity.userId)
      .in("id", message.attachmentIds);
    if (error) databaseError("附件状态暂时无法确认。", error);
    if ((uploads ?? []).length !== message.attachmentIds.length)
      throw new MailConfirmedRejection("部分附件不存在，请重新上传。");
    if (
      (uploads ?? []).some(
        (upload) =>
          !outboundAttachmentStatus(upload) ||
          upload.consumed_at ||
          new Date(upload.expires_at as string) <= new Date(),
      )
    ) {
      throw new MailConfirmedRejection("部分附件不可用或已经过期，请移除后重新上传。");
    }
    totalBytes = (uploads ?? []).reduce((sum, upload) => sum + Number(upload.byte_size), 0);
    if (totalBytes > 20 * 1024 * 1024)
      throw new MailConfirmedRejection("附件合计不能超过 20 MiB。");
  }

  // 只使用当前登录人的已保存值，覆盖请求中可能夹带的同名字段。
  // 签名和正文一起加密入队，随后修改设置不会改变待发、重试或归档的邮件。
  const signatureSnapshot = decryptMailValue(String(profileResult.data.signature_html_enc), getMailEnv().contentKey);
  const payload = { ...message, to, cc: [], bcc, signatureSnapshot };
  const { data, error } = await supabase
    .from("mail_outbound_jobs")
    .insert({
      mailbox_id: mailboxResult.data.id,
      actor_user_id: identity.userId,
      thread_id: message.threadId ?? null,
      idempotency_key: message.idempotencyKey,
      payload_enc: encryptMailValue(JSON.stringify(payload), getMailEnv().contentKey),
    })
    .select("id,status")
    .single();
  if (error || !data) {
    const duplicate = await supabase
      .from("mail_outbound_jobs")
      .select("id,status")
      .eq("actor_user_id", identity.userId)
      .eq("idempotency_key", message.idempotencyKey)
      .maybeSingle();
    if (duplicate.data)
      return {
        jobId: duplicate.data.id as string,
        status: duplicate.data.status as string,
        created: false,
      };
    if (!duplicate.error && error?.message === "mail_draft_unavailable") {
      throw new MailConfirmedRejection("草稿已变更或不可用，请从草稿箱重新打开。");
    }
    databaseError("邮件发送任务没有确认创建。", error);
  }
  return { jobId: data.id as string, status: data.status as string, created: true };
}

export async function getOutboundStatus(
  identity: MailIdentity,
  jobId: string,
): Promise<OutboundJobReceipt> {
  let query = getSupabaseServiceRoleClient()
    .from("mail_outbound_jobs")
    .select("id,status,provider_message_id,provider_thread_id,last_error")
    .eq("id", jobId);
  if (identity.role !== "administrator") query = query.eq("actor_user_id", identity.userId);
  const { data, error } = await query.maybeSingle();
  if (error) databaseError("发送状态暂时无法读取。", error);
  if (!data) throw new Error("没有找到这个发送任务。");
  return {
    jobId: data.id as string,
    status: data.status as OutboundJobReceipt["status"],
    providerMessageId: data.provider_message_id as string | null,
    providerThreadId: data.provider_thread_id as string | null,
    lastError: data.last_error as string | null,
  };
}

/** 页面丢失创建任务的响应时，按当前用户与发送标识找回原任务，不会再次入队。 */
export async function findOutboundJobByKey(identity: MailIdentity, key: string) {
  if (!key || key.length > 100) throw new Error("发送标识无效。");
  const { data, error } = await getSupabaseServiceRoleClient()
    .from("mail_outbound_jobs")
    .select("id")
    .eq("actor_user_id", identity.userId)
    .eq("idempotency_key", key)
    .maybeSingle();
  if (error) databaseError("发送状态暂时无法读取。", error);
  return { jobId: (data?.id as string | undefined) ?? null };
}
