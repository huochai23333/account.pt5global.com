"use client";

import { ChevronDown, ChevronUp, Link2, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { DashboardPaginationFooter } from "@/components/dashboard/dashboard-collection-section";
import { useDashboardConfirm } from "@/components/dashboard/dashboard-confirm-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import { Surface } from "@/components/ui/surface";
import { paginateDashboardItems } from "@/lib/dashboard-pagination";
import type { MailLeadLinkAction, MailLeadLinkItem } from "@/lib/mail/lead-link-types";

import { useMailLeadLinks } from "./use-mail-lead-links";

function LeadLinkRow({
  item,
  isAdmin,
  formatter,
  busy,
  saving,
  save,
}: {
  item: MailLeadLinkItem;
  isAdmin: boolean;
  formatter: Intl.DateTimeFormat;
  busy: boolean;
  saving?: MailLeadLinkAction;
  save: ReturnType<typeof useMailLeadLinks>["save"];
}) {
  const t = useTranslations("MailWorkspace.leadLinks");
  const confirm = useDashboardConfirm();
  const [choice, setChoice] = useState<string | null>(null);
  const [needle, setNeedle] = useState("");
  const pending = item.status === "pending";
  const sentAt = formatter.format(new Date(item.sentAt));
  const filter = item.candidates.length > 8 ? needle.trim().toLowerCase() : "";
  const options = item.candidates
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
  const selected = pending ? requested : options.find((option) => option.value === choice);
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
    <article className="grid min-w-0 gap-3 border-t border-border-subtle py-3 lg:grid-cols-2">
      <div className="min-w-0 space-y-1 text-sm [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={pending ? "info" : "warning"}>{t(item.status)}</StatusBadge>
          <time className="text-xs text-content-muted" dateTime={item.sentAt}>
            {sentAt}
          </time>
        </div>
        <h3 className="font-semibold text-content-strong">{item.subject || t("untitled")}</h3>
        <p className="text-content-muted">
          {item.sender} → {item.recipientKind !== "to" && <StatusBadge>{t(item.recipientKind)}</StatusBadge>}{" "}
          {item.recipient}
        </p>
        {item.refCode && (
          <p className="text-xs text-content-muted">{t("reference", { code: item.refCode })}</p>
        )}
      </div>
      <div className="min-w-0 space-y-2">
        {pending ? (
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
              onValueChange={setChoice}
              options={options}
              placeholder={options.length ? t("choose", { count: options.length }) : t("noLead")}
              value={selected?.value ?? null}
            />
            {selected && (
              <p className="text-xs text-content-muted [overflow-wrap:anywhere]">{selected.label}</p>
            )}
          </>
        )}
        {(isAdmin || !pending) && (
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

export function MailLeadLinks({ isAdmin, sending }: { isAdmin: boolean; sending: boolean }) {
  const locale = useLocale();
  const t = useTranslations("MailWorkspace.leadLinks");
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { items, loading, failed, saving, outcome, refresh, save } = useMailLeadLinks(isAdmin, sending);
  if (!items.length && !expanded && !failed && !outcome) return null;
  const pending = items.filter((item) => item.status === "pending").length;
  const busy = Boolean(saving) || loading;
  const term = query.trim().toLowerCase();
  const filtered = term
    ? items.filter((item) =>
        [item.recipient, item.subject, item.sender, item.refCode].some((text) =>
          text?.toLowerCase().includes(term),
        ),
      )
    : items;
  const results = paginateDashboardItems(filtered, page, 5);
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return (
    <Surface className="space-y-3" data-testid="mail-lead-links" padding="compact">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-content-strong">
          <Link2 aria-hidden="true" className="size-4" />
          {failed ? t("title") : t("summary", { count: items.length })}
        </h2>
        {pending > 0 && <StatusBadge tone="info">{t("reviewCount", { count: pending })}</StatusBadge>}
        <div className="ml-auto flex items-center gap-2">
          <Button
            aria-label={t("refresh")}
            disabled={busy}
            loading={loading}
            onClick={() => void refresh()}
            size="icon-compact"
            title={t("refresh")}
            type="button"
            variant="ghost"
          >
            <RefreshCw aria-hidden="true" />
          </Button>
          <Button
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            size="compact"
            type="button"
            variant="outline"
          >
            {expanded ? <ChevronUp aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
            {t(expanded ? "collapse" : "expand")}
          </Button>
        </div>
      </div>
      {outcome && (
        <p className="text-sm text-content-strong" role="status">
          {t(`outcome.${outcome}`)}
        </p>
      )}
      {failed && (
        <p className="text-sm text-status-danger" role="alert">
          {t("failed")}
        </p>
      )}
      {expanded && !failed && (
        <>
          <p className="text-sm text-content-muted">{t(isAdmin ? "adminHint" : "senderHint")}</p>
          <Input
            aria-label={t("search")}
            controlSize="compact"
            onChange={(event) => {
              setPage(1);
              setQuery(event.target.value);
            }}
            placeholder={t("search")}
            type="search"
            value={query}
          />
          {results.items.map((item) => (
            <LeadLinkRow
              busy={busy}
              formatter={formatter}
              isAdmin={isAdmin}
              item={item}
              key={item.receiptId + "-" + item.revision}
              save={save}
              saving={saving?.receiptId === item.receiptId ? saving.action : undefined}
            />
          ))}
          {!results.totalItems && (
            <p className="text-sm text-content-muted">{t(term ? "noResults" : "empty")}</p>
          )}
          {results.pageCount > 1 && (
            <DashboardPaginationFooter
              {...results}
              onNextPage={() => setPage(results.page + 1)}
              onPreviousPage={() => setPage(results.page - 1)}
              pending={busy}
            />
          )}
        </>
      )}
    </Surface>
  );
}
