import { getShanghaiDatePickerValue } from "@/components/ui/date-picker-values";
import { getSupabaseClient } from "@/lib/supabase";
import {
  creditAgreement,
  creditAgreementVersion,
} from "@/lib/credit-agreement";
import {
  creditLines,
  type CreditApplication,
  type CreditPanelProps,
} from "@/lib/credit-types";
import type { ApplicationText } from "./application-copy";

export const fields = [
  "customer_name",
  "business_address",
  "full_name",
  "id_number",
  "birth_date",
  "relationship",
  "ownership",
  "phone",
  "email",
  "address",
  "proof_date",
] as const;
export const fileTypes = ["identity", "address", "signature"] as const;
export type EvidenceFile = (typeof fileTypes)[number];
export type Evidence = {
  details: Record<(typeof fields)[number], string>;
  files: Record<EvidenceFile, string>;
  agreement: string;
  version: string;
  accept_terms: boolean;
  accept_guarantee: boolean;
  created_at: string;
};

export function lineList(lines: string[], t: ApplicationText) {
  return creditLines
    .filter((line) => lines.includes(line))
    .map(t)
    .join(" / ");
}

// 使用和数据库相同的“日历月”边界，月末减去三个月时夹到目标月最后一天。
export function dateBounds() {
  const today = getShanghaiDatePickerValue("date");
  const [year, month, day] = today.split("-").map(Number);
  function before(months: number) {
    const date = new Date(Date.UTC(year, month - months, 0));
    date.setUTCDate(Math.min(day, date.getUTCDate()));
    return date.toISOString().slice(0, 10);
  }
  return { today, maxBirth: before(18 * 12), minProof: before(3) };
}

const extensions: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
};
export const acceptedTypes = Object.keys(extensions).join(",");
async function validProof(file: File) {
  if (
    !Object.hasOwn(extensions, file.type) ||
    file.size === 0 ||
    file.size > 10 * 1024 * 1024
  )
    return false;
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const bytes = String.fromCharCode(...head);
  switch (file.type) {
    case "image/jpeg":
      return bytes.startsWith("\xff\xd8\xff");
    case "image/png":
      return bytes.startsWith("\x89PNG\r\n\x1a\n");
    case "image/webp":
      return bytes.startsWith("RIFF") && bytes.endsWith("WEBP");
    case "application/pdf":
      return bytes.startsWith("%PDF-");
    default:
      return false;
  }
}

const storage = () => getSupabaseClient().storage.from("credit-evidence");

export async function applyForCredit(
  run: CreditPanelProps["run"],
  form: FormData,
  identity: File | undefined,
  address: File | undefined,
  signature: Blob | null,
  t: ApplicationText,
) {
  const lines = creditLines.filter((line) =>
    form.getAll("lines").includes(line),
  );
  const details = Object.fromEntries(
    fields.map((key) => [key, String(form.get(key) ?? "").trim()]),
  );
  if (
    !lines.length ||
    !form.has("terms") ||
    !form.has("guarantee") ||
    !signature ||
    Object.values(details).some((value) => !value)
  )
    return t("invalid");
  if (
    !identity ||
    !address ||
    !(await validProof(identity)) ||
    !(await validProof(address))
  )
    return t("invalidFiles");

  const {
    data: { user },
    error,
  } = await getSupabaseClient().auth.getUser();
  if (error || !user) return t("submitError");
  const id = crypto.randomUUID();
  const files = {} as Evidence["files"];
  const blobs = { identity, address, signature };
  const uploaded: string[] = [];
  try {
    for (const key of fileTypes) {
      const file = blobs[key];
      const path = [user.id, id, key + "." + extensions[file.type]].join("/");
      const result = await storage().upload(path, file, {
        contentType: file.type,
        upsert: false,
        cacheControl: "0",
      });
      if (result.error) throw result.error;
      files[key] = path;
      uploaded.push(path);
    }
  } catch {
    // 只撤回本次尚未发起申请的上传。提交结果未知时，不能误删已归档的文件。
    if (uploaded.length) await storage().remove(uploaded);
    return t("submitError");
  }
  const saved = await run("apply", {
    id,
    lines,
    details,
    files,
    version: creditAgreementVersion,
    agreement: creditAgreement,
    accept_terms: true,
    accept_guarantee: true,
  });
  return saved ? null : t("submitError");
}

// 查看和每次下载都重新校验权限并记审计记录，不缓存访问链接。
export async function readEvidence(id: string, event: "view" | "download") {
  const { data, error } = await getSupabaseClient().rpc("credit_documents", {
    p_id: id,
    p_event: event,
  });
  if (error || !data?.files || !data?.details || !data?.agreement)
    throw new Error("credit_documents");
  return data as Evidence;
}

export function evidenceFields(
  doc: Evidence,
  app: CreditApplication,
  t: ApplicationText,
): [string, string][] {
  return [
    [t("record"), app.id],
    [t("account"), doc.files.identity.split("/")[0]],
    [t("signedAt"), doc.created_at ?? app.created_at],
    [t("lines"), lineList(app.lines, t)],
    ...fields.map((key): [string, string] => {
      const value = doc.details[key];
      return [
        t(key),
        key === "relationship" && (value === "owner" || value === "founder")
          ? t(value)
          : value,
      ];
    }),
    [t("terms"), t(doc.accept_terms ? "signed" : "unsigned")],
    [t("guarantee"), t(doc.accept_guarantee ? "signed" : "unsigned")],
  ];
}

export async function evidenceBlob(doc: Evidence, key: EvidenceFile) {
  const { data, error } = await storage().download(doc.files[key]);
  if (error || !data) throw new Error("credit_file");
  return data;
}

export async function downloadEvidence(
  app: CreditApplication,
  key: EvidenceFile | "agreement",
  t: ApplicationText,
) {
  const doc = await readEvidence(app.id, "download");
  const blob =
    key === "agreement"
      ? await (
          await import("@/lib/credit-agreement-pdf")
        ).signedAgreementPdf(
          doc.agreement,
          evidenceFields(doc, app, t),
          await evidenceBlob(doc, "signature"),
        )
      : await evidenceBlob(doc, key);
  const extension =
    key === "agreement" ? "pdf" : doc.files[key].split(".").pop();
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = ["PT5", app.id, key].join("-") + "." + extension;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
