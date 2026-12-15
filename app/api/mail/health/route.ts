import { NextResponse } from "next/server";
import { readMailHealth } from "@/lib/mail/mail-health";
import { requireMailIdentity, requireMailAdministrator } from "@/lib/mail/mail-identity";
import { processMailQueues } from "@/lib/mail/mail-worker";
import { mailApiError, readAuthenticatedMailJson } from "../_shared";

export const maxDuration = 60;
export async function GET() {
  try {
    return NextResponse.json(await readMailHealth(await requireMailIdentity()), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (e) {
    return mailApiError(e, "邮箱运行状态暂时无法读取。");
  }
}
export async function POST(request: Request) {
  try {
    if (
      !request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.get("sec-fetch-site") !== "same-origin"
    )
      return new NextResponse(null, { status: 403 });
    const { identity, body } = await readAuthenticatedMailJson<{
      action: string;
    }>(request, 512);
    requireMailAdministrator(identity);
    const action = body?.action;
    if (action !== "recover" && action !== "check" && action !== "resume")
      return new NextResponse(null, { status: 400 });
    const result = await processMailQueues(action);
    return NextResponse.json({
      status: await readMailHealth(identity),
      busy: Object.values(result).every((value) => value === "skipped"),
    });
  } catch (e) {
    return mailApiError(e, "邮箱任务未能完成。");
  }
}
