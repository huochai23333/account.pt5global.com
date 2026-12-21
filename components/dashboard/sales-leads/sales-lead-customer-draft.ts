import { usableLeadEmail } from "../../../lib/sales-lead-email.ts";
import type { SalesLead } from "@/lib/sales-leads-types";

/** 保留各渠道原文，避免将误抓的资源地址作为邮箱带入客户档案。 */
export function createSalesLeadCustomerDraft(lead: SalesLead, labels: Record<string, string>) {
  const sourceKind = lead.source_kind ?? "partner";
  // 旧客户的帐号只属于联系方式，不能进入客户来源或备注。
  const source = [labels.source, labels.sourceKind || sourceKind, lead.primary_source_lead_id]
    .filter(Boolean)
    .join(" · ");
  const contacts =
    lead.contacts_visible === true
      ? (["email", "phone", "whatsapp", "website_url", "public_contact", "community_url"] as const)
          .filter((key) => (key === "email" ? usableLeadEmail(lead.email) : lead[key]?.trim()))
          .map((key) => `${labels[key]}: ${lead[key]!.trim()}`)
      : [];
  return {
    uniqueName: lead.contacts_visible === true ? lead.name : "",
    contactDetails: contacts.join("\n"),
    otherNames: "",
    notes: "",
    source: [
      source,
      sourceKind !== "legacy" && lead.contacts_visible === true && lead.source_url?.trim(),
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function splitSalesLeadCustomerNames(value: string) {
  return Array.from(
    new Set(
      value
        .split(/\r?\n/)
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  );
}
