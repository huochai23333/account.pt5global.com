export type SalesLeadBoard = "hall" | "mine" | "converted" | "all_claimed" | "pending";
export type SalesLeadStatus = "hall" | "claimed" | "converted" | "pending" | "deleted";

export type SalesLead = {
  id: string;
  updated_at: string;
  can_suggest?: boolean;
  review?: { id: string; submitted_at: string; submitted_by: string; reason: string; note: string | null } | null;
  primary_source_lead_id: string;
  latest_source_date: string;
  name: string;
  category: string;
  country: string;
  region_timezone: string | null;
  priority: "A" | "B" | "C";
  contact_today: boolean;
  target_customer: string | null;
  customer_profile: string | null;
  public_pricing: string | null;
  recommended_approach: string | null;
  contact_talking_points: string | null;
  public_contact: string | null;
  website_url: string | null;
  phone: string | null;
  email: string | null;
  whatsapp: string | null;
  community_url: string | null;
  source_url: string;
  source_notes: string | null;
  status: SalesLeadStatus;
  current_assignee_user_id: string | null;
  current_assignment_id: string | null;
  claimed_at: string | null;
  first_contact_at: string | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  expires_at: string | null;
  hard_deadline_at: string | null;
  converted_at: string | null;
  customer_id: string | null;
  converted_by_user_id: string | null;
  assignee_name?: string | null;
  contact_count?: number;
};

export type SalesLeadContact = {
  id: string;
  author_name: string;
  contacted_at: string;
  contact_channel: string;
  contact_outcome: string;
  note: string;
  next_follow_up_at: string | null;
};

export type SalesLeadAssignment = {
  id: string;
  assignee_name: string;
  claimed_at: string;
  first_contact_at: string | null;
  last_contact_at: string | null;
  ended_at: string | null;
  ended_reason: string | null;
  end_note: string | null;
  reopened_at: string | null;
  reopen_note: string | null;
};

export type SalesLeadDetail = {
  lead: SalesLead;
  assignments: SalesLeadAssignment[];
  contacts: SalesLeadContact[];
};

export type SalesLeadPerson = { user_id: string; name: string };

export type SalesLeadPageData = {
  board: SalesLeadBoard;
  boardCounts: { hall: number; mine: number; converted: number; allClaimed: number; pending?: number };
  items: SalesLead[];
  limit: number;
  offset: number;
  totalCount: number;
  salespeople: SalesLeadPerson[];
  syncState: {
    last_attempt_at?: string | null;
    last_successful_at?: string | null;
    last_error?: string | null;
  } | null;
  recentImportRuns: Array<{
    id: string;
    source_file_path: string;
    status: "running" | "success" | "failed";
    imported_count: number;
    updated_count: number;
    conflict_count: number;
    started_at: string;
  }>;
  canManage: boolean;
  hasPermission: boolean;
};

export type SalesLeadContactInput = {
  leadId: string;
  channel: string;
  outcome: string;
  note: string;
  nextFollowUpAt: string | null;
};

/** 客户负责人与建档人由数据库确定，表单不能自行选择或伪造。 */
export type SalesLeadCustomerInput = {
  leadId: string; assignmentId: string; uniqueName: string; contactDetails: string;
  otherNames: string[]; source: string | null; notes: string | null;
};
export type SalesLeadConversionResult = {
  lead: SalesLead;
  customer: {
    id: string; unique_name: string; contact_details: string; assigned_sales_user_id: string;
    created_by_user_id: string; updated_at: string;
  };
};
