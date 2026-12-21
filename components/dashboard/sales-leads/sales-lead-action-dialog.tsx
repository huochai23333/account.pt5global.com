/** 线索大厅：组合或展示本模块已准备的数据；交互回调沿上层状态与服务处理，不在展示中重新实现业务规则。 */
"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import {
  DashboardFormField,
  DashboardFormTextarea,
  FormDialog,
} from "@/components/dashboard/dashboard-form-dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";
import type { SalesLeadPerson } from "@/lib/sales-leads-types";

import { followUpMinutes } from "./sales-leads-display";
import type { LeadAction, LeadActionInput } from "./use-sales-lead-actions";

const REASONS = ["invalid_contact", "wrong_target", "duplicate", "closed", "incorrect", "spam", "other"] as const;
const CHANNELS = ["phone", "email", "whatsapp", "social", "video", "other"] as const;
const OUTCOMES = [
  "reached",
  "no_reply",
  "reply_pending",
  "interested",
  "follow_up",
  "not_interested",
  "invalid_contact",
  "other",
] as const;

export function SalesLeadActionDialog({
  action,
  errorCode,
  expiresAt,
  now,
  leadId,
  leadName,
  onClose,
  onSubmit,
  pending,
  suspended,
  salespeople,
}: {
  action: LeadAction | null;
  errorCode: string | null;
  expiresAt: string | null;
  now: number;
  leadId: string | null;
  leadName: string;
  onClose: () => void;
  onSubmit: (input: LeadActionInput) => Promise<boolean>;
  pending: boolean;
  suspended: boolean;
  salespeople: SalesLeadPerson[];
}) {
  const t = useTranslations("SalesLeads");
  const [category, setCategory] = useState("");
  const [reason, setReason] = useState("");
  const [channel, setChannel] = useState<(typeof CHANNELS)[number]>("phone");
  const [outcome, setOutcome] = useState<(typeof OUTCOMES)[number]>("reached");
  const [nextFollowUpAt, setNextFollowUpAt] = useState("");
  const [assigneeUserId, setAssigneeUserId] = useState("");

  const firstAssignee = salespeople[0]?.user_id ?? "";
  useEffect(() => {
    setCategory("");
    setReason("");
    setChannel("phone");
    setOutcome("reached");
    setNextFollowUpAt("");
    setAssigneeUserId(firstAssignee);
  }, [action, firstAssignee, leadId]);

  const peopleOptions = useMemo(
    () => salespeople.map((person) => ({ label: person.name, value: person.user_id })),
    [salespeople],
  );
  if (!action || !leadId || suspended) return null;

  const isContact = action === "contact";
  const { min, max } = followUpMinutes(now, expiresAt);
  const title = t(`dialogs.${action}.title`);
  const suggest = action === "suggest";
  const decision = action === "keep" || action === "delete";
  const required = !suggest || category === "other";
  const noteLabel = decision ? "" : isContact ? t("fields.contactNote") : t(`dialogs.${action}.reasonLabel`);
  const canSubmit = decision || (suggest
    ? Boolean(category) && (!required || Boolean(reason.trim()))
    : reason.trim().length >= 2 && (action !== "assign" || Boolean(assigneeUserId)));

  return (
    <FormDialog
      cancelLabel={t("actions.cancel")}
      description={t(`dialogs.${action}.description`)}
      feedback={errorCode ? { message: t(t.has(`errors.${errorCode}`) ? `errors.${errorCode}` : "errors.unknown"), tone: "error" } : null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onSubmit={() =>
        void onSubmit({
          action,
          leadId,
          reason,
          category,
          assigneeUserId,
          contact: isContact
            ? {
                channel,
                outcome,
                note: reason,
                nextFollowUpAt: nextFollowUpAt ? new Date(nextFollowUpAt + "+08:00").toISOString() : null,
              }
            : undefined,
        })
      }
      open
      pending={pending}
      submitDisabled={!canSubmit}
      submitLabel={t(`dialogs.${action}.submit`)}
      submitTestId={`submit-lead-${action}`}
      title={title}
    >
      {suggest || decision ? <p className="font-semibold [overflow-wrap:anywhere]">{leadName}</p> : null}
      {suggest ? (
        <DashboardFormField label={t("fields.reviewReason")} required>
          <Select
            onValueChange={setCategory}
            options={REASONS.map((value) => ({ value, label: t(`reasons.${value}`) }))}
            placeholder={t("fields.chooseReason")}
            value={category || null}
          />
        </DashboardFormField>
      ) : null}
      {isContact ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <DashboardFormField label={t("fields.channel")} required>
            <Select
              onValueChange={setChannel}
              options={CHANNELS.map((value) => ({ value, label: t(`channels.${value}`) }))}
              value={channel}
            />
          </DashboardFormField>
          <DashboardFormField label={t("fields.outcome")} required>
            <Select
              onValueChange={setOutcome}
              options={OUTCOMES.map((value) => ({ value, label: t(`outcomes.${value}`) }))}
              value={outcome}
            />
          </DashboardFormField>
          <DashboardFormField
            className="sm:col-span-2"
            hint={max && (min <= max
              ? t("fields.followUpLimit", { time: max.replace("T", " ") })
              : t("fields.noFollowUpTime"))}
            label={t("fields.nextFollowUp")}
          >
            <DatePicker
              min={min}
              max={max}
              mode="datetime-local"
              onValueChange={setNextFollowUpAt}
              value={nextFollowUpAt}
            />
          </DashboardFormField>
        </div>
      ) : null}
      {action === "assign" ? (
        <DashboardFormField label={t("fields.assignee")} required>
          <Select
            onValueChange={setAssigneeUserId}
            options={peopleOptions}
            placeholder={t("dialogs.assign.personPlaceholder")}
            value={assigneeUserId || null}
          />
        </DashboardFormField>
      ) : null}
      {!decision ? (
        <DashboardFormField label={noteLabel} required={required}>
          <DashboardFormTextarea
            data-testid="sales-lead-action-note"
            maxLength={4000}
            minLength={suggest ? undefined : 2}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t(`dialogs.${action}.notePlaceholder`)}
            required={required}
            value={reason}
          />
        </DashboardFormField>
      ) : null}
    </FormDialog>
  );
}
