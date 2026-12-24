"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { useDashboardConfirm } from "@/components/dashboard/dashboard-confirm-provider";
import { Button } from "@/components/ui/button";
import { ChoiceField, Input } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import type { MailLeadLinkAction, MailLeadLinkItem } from "@/lib/mail/lead-link-types";

import type { useMailLeadLinks } from "./use-mail-lead-links";

export function LeadLinkRow({
  item,
  isAdmin,
  formatter,
  busy,
  checked,
  canSelect,
  toggle,
  saving,
  save,
}: {
  item: MailLeadLinkItem;
  isAdmin: boolean;
  formatter: Intl.DateTimeFormat;
  busy: boolean;
  checked: boolean;
  canSelect: boolean;
  toggle?: () => void;
  saving?: MailLeadLinkAction;
  save: ReturnType<typeof useMailLeadLinks>["save"];
}) {
  const t = useTranslations("MailWorkspace.leadLinks");
  const confirm = useDashboardConfirm();
  const [choice, setChoice] = useState<{ item: MailLeadLinkItem; id: string } | null>(null);
  const [needle, setNeedle] = useState("");
  const pending = item.status === "pending";
  const archived = item.status === "duplicate" || item.status === "ignored";
  const sentAt = formatter.format(new Date(item.sentAt));
  const filter = item.candidates.length > 8 ? needle.trim().toLowerCase() : "";
  const options = (archived ? [] : item.candidates)
    .filter(
      (candidate) =>
        !filter || [candidate.name, candidate.email].some((text) => text?.toLowerCase().includes(filter)),
    )
    .map((candidate) => ({
      value: candidate.assignmentId,
      label: [
        candidate.name,
        candidate.email || t("missingEmail"),
        formatter.format(new Date(candidate.claimedAt)) +
          " – " +
          (candidate.endedAt ? formatter.format(new Date(candidate.endedAt)) : t("ongoing")),
      ].join(" · "),
    }));
  // 审核只能针对提交的认领。即使只有一条候选，也需要用户主动选择后再关联。
  const requested = options.find((option) => option.value === item.selectedAssignmentId);
  const selected = pending
    ? requested
    : options.find((option) => choice?.item === item && option.value === choice.id);
  const decide = async (action: MailLeadLinkAction) => {
    const assignmentId = action === "reject" && pending ? item.selectedAssignmentId : selected?.value;
    if (!assignmentId || busy) return;
    if (
      action !== "submit" &&
      !(await confirm({
        title: t(action === "approve" ? "confirmApprove" : "confirmReject"),
        description: t(action === "approve" ? "reviewApproval" : "reviewRejection", {
          recipient: item.recipient,
          sentAt,
          lead: selected?.label ?? t("expired"),
          sender: item.sender,
        }),
        confirmLabel: t(action),
        tone: action === "reject" ? "danger" : "warning",
      }))
    )
      return;
    await save({
      receiptId: item.receiptId,
      revision: item.revision,
      assignmentId,
      action,
    });
  };

  return (
    <article
      className="grid min-w-0 gap-3 border-t border-border-subtle py-3 lg:grid-cols-2"
      data-testid={`mail-link-row-${item.receiptId}`}
    >
      <div className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2">
          {toggle && (
            <ChoiceField
              aria-label={t("selectRecipient", { recipient: item.recipient })}
              checked={checked}
              data-testid={`mail-link-select-${item.receiptId}`}
              disabled={busy || !canSelect}
              label={t("select")}
              onChange={toggle}
              rootClassName="min-h-11 items-center gap-2 rounded-control-default px-2 py-1 sm:min-h-9"
            />
          )}
          <StatusBadge tone={archived ? "neutral" : pending ? "info" : "warning"}>
            {t(item.status)}
          </StatusBadge>
          <time className="text-xs text-content-muted" dateTime={item.sentAt}>
            {sentAt}
          </time>
        </div>
        <h3 className="font-semibold text-content-strong">{item.subject || t("untitled")}</h3>
        <p className="text-content-muted">
          {item.sender} → <StatusBadge>{t(item.recipientKind)}</StatusBadge>{" "}
          {item.recipient}
        </p>
        {item.refCode && (
          <p className="text-xs text-content-muted">{t("reference", { code: item.refCode })}</p>
        )}
      </div>
      <div className="min-w-0 space-y-2">
        {archived ? (
          <p className="text-sm text-content-muted">
            {t(item.status === "duplicate" ? "duplicateHint" : "ignoredHint")}
          </p>
        ) : pending ? (
          <p className="text-sm [overflow-wrap:anywhere]">{requested?.label ?? t("unavailable")}</p>
        ) : (
          <>
            {item.candidates.length > 8 && (
              <Input
                aria-label={t("findLead")}
                controlSize="compact"
                disabled={busy}
                onChange={(event) => {
                  setChoice(null);
                  setNeedle(event.target.value);
                }}
                placeholder={t("findLead")}
                type="search"
                value={needle}
              />
            )}
            <Select
              aria-label={t("chooseFor", { recipient: item.recipient })}
              controlSize="compact"
              disabled={busy}
              onValueChange={(id) => setChoice({ item, id })}
              options={options}
              placeholder={options.length ? t("choose", { count: options.length }) : t("noLead")}
              value={selected?.value ?? null}
            />
            {selected && (
              <p className="text-xs text-content-muted [overflow-wrap:anywhere]">{selected.label}</p>
            )}
          </>
        )}
        {!archived && (isAdmin || !pending) && (
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy || !selected}
              loading={saving === "approve" || saving === "submit"}
              onClick={() => void decide(isAdmin ? "approve" : "submit")}
              size="compact"
              type="button"
            >
              {t(isAdmin ? (pending ? "approve" : "direct") : "submit")}
            </Button>
            {isAdmin && pending && (
              <Button
                disabled={busy || !item.selectedAssignmentId}
                loading={saving === "reject"}
                onClick={() => void decide("reject")}
                size="compact"
                type="button"
                variant="danger"
              >
                {t("reject")}
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
