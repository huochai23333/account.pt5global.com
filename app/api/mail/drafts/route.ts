import { NextResponse } from "next/server";

import {
  deleteMailDraft,
  getMailDraft,
  listMailDrafts,
  MailDraftError,
  saveMailDraft,
} from "@/lib/mail/mail-drafts";
import { requireMailIdentity } from "@/lib/mail/mail-identity";
import { readLimitedJsonBody } from "@/lib/server-request-body";

import { mailApiError } from "../_shared";

const headers = { "Cache-Control": "private, no-store" };

function draftError(error: unknown) {
  if (error instanceof MailDraftError) {
    const status = error.code === "draft_conflict" ? 409 : error.code === "draft_unavailable" ? 404 : 422;
    return NextResponse.json({ code: error.code, error: error.message }, { status, headers });
  }
  const response = mailApiError(error, "草稿操作未能完成，请稍后重试。");
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}

export async function GET(request: Request) {
  try {
    const identity = await requireMailIdentity();
    const params = new URL(request.url).searchParams;
    const id = params.get("id");
    const result = id === null
      ? await listMailDrafts(identity, Number(params.get("page") ?? "1"))
      : { draft: await getMailDraft(identity, id) };
    return NextResponse.json(result, { headers });
  } catch (error) {
    return draftError(error);
  }
}

export async function POST(request: Request) {
  try {
    const identity = await requireMailIdentity();
    const body = await readLimitedJsonBody(request, 256 * 1024);
    const draft = await saveMailDraft(identity, body);
    return NextResponse.json({ draft }, { headers });
  } catch (error) {
    return draftError(error);
  }
}

export async function DELETE(request: Request) {
  try {
    const identity = await requireMailIdentity();
    const body = await readLimitedJsonBody(request, 4 * 1024);
    return NextResponse.json(await deleteMailDraft(identity, body), { headers });
  } catch (error) {
    return draftError(error);
  }
}
