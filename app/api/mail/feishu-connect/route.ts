import { NextResponse, type NextRequest } from "next/server";

import { requireMailIdentity } from "@/lib/mail/mail-identity";
import { createFeishuConnectSession } from "@/lib/mail/mail-oauth-provider-urls";
import { getMailReturnPath } from "@/lib/mail/mail-return-url";
import { getRequestPublicOrigin } from "@/lib/public-site-origin";

import { mailApiError } from "../_shared";

export async function POST(request: NextRequest) {
  try {
    const identity = await requireMailIdentity();
    // 成功状态从绑定记录读取，连接网址只负责把用户送回本人的邮件页。
    const returnUrl = new URL(getMailReturnPath("feishu", identity.role), getRequestPublicOrigin(request)).toString();
    return NextResponse.json(await createFeishuConnectSession(returnUrl), { status: 201 });
  } catch (error) { return mailApiError(error, "暂时无法绑定飞书。"); }
}
