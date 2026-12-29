/** 草稿只保留可编辑字段。发件身份和签名在实际提交邮件时重新取得。 */
export type MailDraftContent = {
  mode: "new" | "reply";
  to: string;
  bcc: string;
  subject: string;
  body: string;
  attachmentIds: string[];
  attachments: Array<{ id: string; name: string }>;
};

/** 每次成功保存都会产生新的发送标识，发送时再加上 draft: 前缀。 */
export type MailDraftRef = {
  id: string;
  revision: number;
  sendKey: string;
};

export type MailDraftSummary = MailDraftRef & {
  threadId: string | null;
  updatedAt: string;
  to: string;
  subject: string;
  preview: string;
  attachmentCount: number;
  sendStatus: string | null;
};

export type MailDraftDetail = MailDraftSummary & {
  composer: MailDraftContent;
  unavailableAttachmentIds: string[];
};
