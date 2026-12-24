"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import { ChoiceField, Input } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import type { MailLeadLinkAction, MailLeadLinkItem } from "@/lib/mail/lead-link-types";

import type { useMailLeadLinks } from "./use-mail-lead-links";

export function LeadLinkRow({
  item,
  formatter,
  busy,
  checked,
  canSelect,
  toggle,
  saving,
  save,
}: {
  item: MailLeadLinkItem;
  formatter: Intl.DateTimeFormat;
  busy: boolean;
  checked: boolean;
  canSelect: boolean;
  toggle?: () => void;
  saving?: MailLeadLinkAction;
  save: ReturnType<typeof useMailLeadLinks>["save"];
}) {
  const t = useTranslations("MailWorkspace.leadLinks");
  const [choice, setChoice] = useState<{ item: MailLeadLinkItem; id: string } | null>(null);
  const [confirming, setConfirming] = useState<typeof choice>(null);
  const [needle, setNeedle] = useState("");
  if (!item.isOwn) return null;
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
  // 即使只有一条候选也不预选。刷新、切换候选或失去归属后，旧确认不能继续提交。
  const selected = options.find((option) => choice?.item === item && option.value === choice.id);
  const link = () => {
    if (busy || !selected || confirming !== choice) return;
    setConfirming(null);
    void save({
      receiptId: item.receiptId,
      revision: item.revision,
      assignmentId: selected.value,
      action: "link",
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
          <StatusBadge tone={archived ? "neutral" : "warning"}>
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
            <Button
              data-testid={`mail-link-direct-${item.receiptId}`}
              disabled={busy || !selected}
              loading={saving === "link"}
              onClick={() => setConfirming(choice)}
              size="compact"
              type="button"
            >
              {t("link")}
            </Button>
            {selected && confirming === choice && !busy && (
              <DashboardDialog
                actions={
                  <>
                    <Button onClick={() => setConfirming(null)} type="button" variant="outline">
                      {t("batch.cancel")}
                    </Button>
                    <Button onClick={link} type="button">{t("link")}</Button>
                  </>
                }
                description={t("linkEffect")}
                onOpenChange={(open) => { if (!open) setConfirming(null); }}
                open
                title={t("confirmLink")}
              >
                <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
                  <div className="space-y-1">
                    <p className="font-semibold">{item.subject || t("untitled")}</p>
                    <p>{item.sender} → {t(item.recipientKind)} · {item.recipient}</p>
                    <p className="text-content-muted">
                      <time dateTime={item.sentAt}>{sentAt}</time>
                      {item.refCode && <> · {t("reference", { code: item.refCode })}</>}
                    </p>
                  </div>
                  <div className="space-y-1 border-t border-border-subtle pt-3">
                    <p className="font-semibold">{t("selectedLead")}</p>
                    <p>{selected.label}</p>
                  </div>
                </div>
              </DashboardDialog>
            )}
          </>
        )}
      </div>
    </article>
  );
}
