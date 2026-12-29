import "server-only";

import { createHmac } from "node:crypto";

import { getMailEnv } from "./mail-env";

/** 仅将当前登录人的浏览器恢复密钥交给编辑器，服务端邮件密钥不离开服务器。 */
export function mailDraftRecoveryKey(userId: string): string | undefined {
  try {
    if (!userId.trim()) return undefined;
    return createHmac("sha256", Buffer.from(getMailEnv().contentKey, "hex"))
      .update("pt5:mail-draft-recovery:v1\0")
      .update(userId)
      .digest("base64");
  } catch {
    // 邮件配置不全时仍允许加载工作台。
    return undefined;
  }
}
