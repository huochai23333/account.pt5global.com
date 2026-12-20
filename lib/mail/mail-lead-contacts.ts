import { getSupabaseServiceRoleClient } from "@/lib/supabase-admin-server";
import { getMailEnv } from "./mail-env";
import { createBlindIndex } from "./mail-security";

type Candidate = { lead_id: string; email: string; updated_at: string };
type ContactBatch = { recipients: string[]; leads: Candidate[] };

/** 只处理已确认发送的收件人。邮箱索引密钥留在 Web 服务端，不向数据库传明文邮箱。 */
export async function syncMailLeadContacts() {
  const db = getSupabaseServiceRoleClient();
  const { data, error } = await db.rpc("mail_lead_contact_batch");
  const batch = data as ContactBatch | null;
  if (error || !Array.isArray(batch?.recipients) || !Array.isArray(batch?.leads))
    throw new Error("线索联系凭证暂时无法读取。");
  if (batch.recipients.length === 0) return;

  const { emailHashSecret } = getMailEnv();
  const indices = batch.leads.map(({ lead_id, email, updated_at }) => ({
    lead_id,
    updated_at,
    email_hash: createBlindIndex(email, emailHashSecret),
  }));
  const receipt = await db.rpc("apply_mail_lead_contacts", {
    p_recipients: batch.recipients,
    p_indices: indices,
  });
  if (receipt.error || receipt.data?.processed !== batch.recipients.length)
    throw new Error("部分线索联系凭证需要在下一轮重新核对。");
}
