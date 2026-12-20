import { usableLeadEmail } from "../../../lib/sales-lead-email.ts";
import type { SalesLead } from "@/lib/sales-leads-types";

/** 保留各渠道原文，避免将误抓的资源地址作为邮箱带入客户档案。 */
export function createSalesLeadCustomerDraft(lead: SalesLead, labels: Record<string, string>) {
  const contacts = (["email", "phone", "whatsapp", "website_url", "public_contact", "community_url"] as const)
    .filter((key) => key === "email" ? usableLeadEmail(lead.email) : lead[key]?.trim())
    .map((key) => `${labels[key]}: ${lead[key]!.trim()}`);
  return {
    uniqueName: lead.name, contactDetails: contacts.join("\n"), otherNames: "", notes: "",
    source: `${labels.source}: ${lead.primary_source_lead_id}\n${lead.source_url}`,
  };
}

export function splitSalesLeadCustomerNames(value: string) {
  return Array.from(new Set(value.split(/\r?\n/).map((name) => name.trim()).filter(Boolean)));
}
