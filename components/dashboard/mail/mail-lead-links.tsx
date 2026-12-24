"use client";

import { ChevronDown, ChevronUp, Link2, RefreshCw } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { DashboardPaginationFooter } from "@/components/dashboard/dashboard-collection-section";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import { ChoiceField, Input } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import { Surface } from "@/components/ui/surface";
import { paginateDashboardItems } from "@/lib/dashboard-pagination";
import {
  MAIL_LEAD_BATCH_LIMIT,
  type MailLeadBatchAction,
  type MailLeadLinkItem,
} from "@/lib/mail/lead-link-types";

import { LeadLinkRow } from "./mail-lead-link-row";
import { useMailLeadLinks } from "./use-mail-lead-links";

type Category = "active" | MailLeadLinkItem["status"];
type RecipientType = "all" | MailLeadLinkItem["recipientKind"];

const categories: Category[] = ["active", "unmatched", "ambiguous", "ignored", "duplicate"];
const recipientTypes: RecipientType[] = ["all", "to", "cc", "bcc"];
const batchActions: Partial<Record<Category, MailLeadBatchAction>> = {
  unmatched: "ignore",
  ignored: "restore",
};

function isActive(item: MailLeadLinkItem) {
  return item.status === "unmatched" || item.status === "ambiguous";
}

export function MailLeadLinks({ isAdmin, sending }: { isAdmin: boolean; sending: boolean }) {
  // 管理员没有个人关联队列。不要挂载读取组件，以免后台仍然请求发件记录。
  if (isAdmin) return null;
  return <MyMailLeadLinks sending={sending} />;
}

function MyMailLeadLinks({ sending }: { sending: boolean }) {
  const locale = useLocale();
  const t = useTranslations("MailWorkspace.leadLinks");
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("active");
  const [kind, setKind] = useState<RecipientType>("all");
  const [page, setPage] = useState(1);
  // 勾选绑定本次读取的记录对象。刷新后即使编号相同，也不能沿用上次的选择。
  const [selection, setSelection] = useState(() => new Set<MailLeadLinkItem>());
  const [dialog, setDialog] = useState<{ action: MailLeadBatchAction; items: MailLeadLinkItem[] } | null>(null);
  const { items, loading, failed, saving, outcome, refresh, save, batchSaving, saveBatch, batchResult } =
    useMailLeadLinks(sending);
  if (!items.length && !expanded && !failed && !outcome && !batchResult) return null;

  const busy = Boolean(saving) || loading || batchSaving;
  const confirmation = dialog?.items === items ? dialog.action : null;
  const active = items.filter(isActive).length;
  const term = query.trim().toLowerCase();
  const matching = items.filter((item) =>
    (kind === "all" || item.recipientKind === kind) &&
    (!term || [item.recipient, item.subject, item.sender, item.refCode].some((text) =>
      text?.toLowerCase().includes(term),
    )),
  );
  const matchesCategory = (item: MailLeadLinkItem, key: Category) =>
    key === "active" ? isActive(item) : item.status === key;
  const filtered = matching.filter((item) => matchesCategory(item, category));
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

  const action = batchActions[category];
  // 全选按搜索、收件类型与分类取交集，再限制条数，不能只选屏幕上的这一页。
  const selected = action ? filtered.filter((item) => selection.has(item)) : [];
  const selectable = filtered.slice(0, MAIL_LEAD_BATCH_LIMIT);
  const allChecked = selected.length > 0 && selectable.every((item) => selection.has(item));
  const exceedsLimit = filtered.length > MAIL_LEAD_BATCH_LIMIT;
  const canApply = !busy && selected.length > 0 && selected.length <= MAIL_LEAD_BATCH_LIMIT;

  const resetSelection = () => {
    setSelection(new Set());
    setDialog(null);
  };
  const resetFiltersPage = () => {
    resetSelection();
    setPage(1);
  };
  const toggle = (item: MailLeadLinkItem) => {
    const next = new Set(selected);
    if (next.has(item)) next.delete(item);
    else if (next.size < MAIL_LEAD_BATCH_LIMIT) next.add(item);
    setSelection(next);
  };
  const apply = () => {
    if (!confirmation || confirmation !== action || !canApply) return;
    resetSelection();
    void saveBatch(confirmation, selected);
  };

  return (
    <Surface className="min-w-0 space-y-3" data-testid="mail-lead-links" padding="compact">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-content-strong">
          <Link2 aria-hidden="true" className="size-4" />
          {failed ? t("title") : t("summary", { count: active })}
        </h2>
        <div className="ml-auto flex items-center gap-2">
          <Button
            aria-label={t("refresh")}
            disabled={busy}
            loading={loading}
            onClick={() => {
              resetSelection();
              void refresh();
            }}
            size="icon-compact"
            title={t("refresh")}
            type="button"
            variant="ghost"
          >
            <RefreshCw aria-hidden="true" />
          </Button>
          <Button
            aria-expanded={expanded}
            onClick={() => {
              resetSelection();
              setExpanded(!expanded);
            }}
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
      {batchSaving && <p className="text-sm text-content-muted" role="status">{t("batch.saving")}</p>}
      {batchResult && (
        <p className="text-sm text-content-strong" data-testid="mail-link-batch-result" role="status">
          {t("batch.result", {
            action: t(`batch.${batchResult.action}`),
            applied: batchResult.applied,
            skipped: batchResult.skipped,
          })}
        </p>
      )}
      {failed && (
        <p className="text-sm text-status-danger" role="alert">
          {t("failed")}
        </p>
      )}
      {expanded && !failed && (
        <>
          <p className="text-sm text-content-muted">{t("senderHint")}</p>
          <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_12rem]">
            <Input
              aria-label={t("search")}
              controlSize="compact"
              disabled={busy}
              onChange={(event) => {
                resetFiltersPage();
                setQuery(event.target.value);
              }}
              placeholder={t("search")}
              type="search"
              value={query}
            />
            <Select<RecipientType>
              aria-label={t("recipientType")}
              controlSize="compact"
              disabled={busy}
              onValueChange={(value) => {
                resetFiltersPage();
                setKind(value);
              }}
              options={recipientTypes.map((value) => ({ value, label: t(value) }))}
              value={kind}
            />
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("categories.label")}>
            {categories.map((key) => (
              <Button
                aria-pressed={category === key}
                data-testid={`mail-link-status-${key}`}
                disabled={busy}
                key={key}
                onClick={() => {
                  resetFiltersPage();
                  setCategory(key);
                }}
                size="compact"
                type="button"
                variant={category === key ? "primary" : "outline"}
                wrap
              >
                {t(`categories.${key}`)}
                <span className="tabular-nums">{matching.filter((item) => matchesCategory(item, key)).length}</span>
              </Button>
            ))}
          </div>
          {action && filtered.length > 0 && (
            <div className="space-y-2 rounded-control-default bg-surface-inset p-2">
              <div className="flex flex-wrap items-center gap-2">
                <ChoiceField
                  checked={allChecked}
                  data-testid="mail-link-select-all"
                  disabled={busy}
                  label={exceedsLimit
                    ? t("batch.selectFirst", { limit: MAIL_LEAD_BATCH_LIMIT })
                    : t("batch.selectAll")}
                  onChange={() => setSelection(new Set(allChecked ? [] : selectable))}
                  rootClassName="min-h-11 items-center gap-2 rounded-control-default px-3 py-2"
                />
                <span className="text-sm text-content-muted" data-testid="mail-link-selected-count" role="status">
                  {t("batch.selected", { count: selected.length, total: filtered.length })}
                </span>
                {selected.length > 0 && (
                  <Button disabled={busy} onClick={resetSelection} size="compact" type="button" variant="ghost">
                    {t("batch.clear")}
                  </Button>
                )}
                <Button
                  className="sm:ml-auto"
                  data-testid={`mail-link-batch-${action}`}
                  disabled={!canApply}
                  onClick={() => setDialog({ action, items })}
                  size="compact"
                  type="button"
                >
                  {t(`batch.${action}`)}
                </Button>
              </div>
              {exceedsLimit && (
                <p className="text-xs text-content-muted">{t("batch.limit", { limit: MAIL_LEAD_BATCH_LIMIT })}</p>
              )}
            </div>
          )}
          {results.items.map((item) => (
            <LeadLinkRow
              busy={busy}
              checked={selection.has(item)}
              canSelect={selection.has(item) || selected.length < MAIL_LEAD_BATCH_LIMIT}
              formatter={formatter}
              item={item}
              key={[item.receiptId, item.revision, category, kind, term].join("-")}
              save={save}
              saving={saving?.receiptId === item.receiptId ? saving.action : undefined}
              toggle={action ? () => toggle(item) : undefined}
            />
          ))}
          {!results.totalItems && (
            <p className="text-sm text-content-muted">
              {t(term || kind !== "all" || category !== "active" ? "noResults" : "empty")}
            </p>
          )}
          {results.pageCount > 1 && (
            <DashboardPaginationFooter
              {...results}
              onNextPage={() => setPage(results.page + 1)}
              onPreviousPage={() => setPage(results.page - 1)}
              pending={busy}
            />
          )}
          {confirmation && confirmation === action && canApply && (
            <DashboardDialog
              actions={
                <>
                  <Button onClick={() => setDialog(null)} type="button" variant="outline">
                    {t("batch.cancel")}
                  </Button>
                  <Button
                    onClick={apply}
                    type="button"
                    variant={confirmation === "ignore" ? "danger" : "primary"}
                  >
                    {t(`confirm.${confirmation}`)}
                  </Button>
                </>
              }
              description={t(`effect.${confirmation}`)}
              onOpenChange={(open) => { if (!open) setDialog(null); }}
              open
              title={t("batch.title", { action: t(`batch.${confirmation}`), count: selected.length })}
            >
              <p className="text-sm font-semibold [overflow-wrap:anywhere]">
                {[t(`categories.${category}`), t(kind), query.trim()].filter(Boolean).join(" · ")}
              </p>
              <ul className="mt-3 divide-y divide-border-subtle text-sm [overflow-wrap:anywhere]">
                {selected.map((item) => (
                  <li className="py-2" key={item.receiptId}>
                    <p>{item.subject || t("untitled")} · {formatter.format(new Date(item.sentAt))}</p>
                    <p className="text-content-muted">
                      {item.sender} → {t(item.recipientKind)} · {item.recipient}
                    </p>
                  </li>
                ))}
              </ul>
            </DashboardDialog>
          )}
        </>
      )}
    </Surface>
  );
}
