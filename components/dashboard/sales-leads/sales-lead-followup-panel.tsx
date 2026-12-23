"use client";
import { useEffect, useState, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlarmClock,
  CalendarDays,
  ChevronDown,
  Clock3,
  Inbox,
  RefreshCw,
  ChartNoAxesCombined,
} from "lucide-react";
import { Button, InteractiveButton } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Surface } from "@/components/ui/surface";
import {
  briefRate,
  classifyFollowups,
  queueNames,
  queueRows,
  type FollowupBoard,
  type QueueName,
} from "@/lib/sales-lead-followup";
import type { SalesLeadPageData } from "@/lib/sales-leads-types";
const icons = { today: CalendarDays, late: AlarmClock, expiring: Clock3, reply: Inbox };
type Panel = QueueName | "efficiency";

export function SalesLeadFollowupPanel({
  snapshot,
  open,
  busy,
}: {
  snapshot: SalesLeadPageData;
  open: (lead: { id: string; current_assignment_id: string }) => Promise<boolean>;
  busy: boolean;
}) {
  const t = useTranslations("SalesLeads.followup"),
    locale = useLocale();
  const [board, setBoard] = useState<FollowupBoard | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [month, setMonth] = useState("");
  const [owner, setOwner] = useState("");
  const [limit, setLimit] = useState(10);
  useEffect(() => {
    let current: AbortController | null = null;
    async function load() {
      current?.abort();
      const ctrl = new AbortController();
      current = ctrl;
      try {
        const res = await fetch("/api/sales-leads/followup", {
          cache: "no-store",
          signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]),
        });
        if (!res.ok) throw Error();
        const next = await res.json();
        if (
          !Array.isArray(next.active) ||
          !Array.isArray(next.cohorts) ||
          !Number.isFinite(Date.parse(next.asOf))
        )
          throw Error();
        if (!ctrl.signal.aborted) {
          setBoard(next);
          setError(false);
        }
      } catch {
        if (!ctrl.signal.aborted) setError(true);
      }
    }
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 60000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      current?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [snapshot, refresh]);
  const date = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Shanghai",
      }),
    [locale],
  );
  const months = [...new Set(board?.cohorts.map((row) => row.month) ?? [])];
  const chosenMonth = months.includes(month) ? month : months[0];
  const people = new Map(board?.active.map((row) => [row.owner, row.person]));
  const person = people.has(owner) ? owner : "";
  const rows = useMemo(
    () => (board ? classifyFollowups(board).filter((row) => !person || row.owner === person) : []),
    [board, person],
  );
  const selected = panel && panel !== "efficiency" ? queueRows(rows, panel) : [];
  const toggle = (key: Panel) => {
    setPanel(panel === key ? null : key);
    setLimit(10);
  };
  return (
    <Surface padding="compact" aria-label={t("heading")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-content-strong">{t("heading")}</h2>
          <p className="mt-1 text-xs text-content-muted">
            {t("scope")}
            {board ? ` · ${t("updated", { time: date.format(new Date(board.asOf)) })}` : null}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {snapshot.canManage && people.size > 0 && panel !== "efficiency" && (
            <div className="min-w-0 basis-full sm:w-40 sm:basis-auto">
              <Select
                aria-label={t("owner")}
                controlSize="compact"
                value={person}
                onValueChange={(v) => {
                  setOwner(v);
                  setLimit(10);
                }}
                options={[
                  { label: t("everyone"), value: "" },
                  ...Array.from(people, ([value, label]) => ({ value, label })),
                ]}
              />
            </div>
          )}
          <Button
            type="button"
            size="compact"
            variant="ghost"
            aria-expanded={panel === "efficiency"}
            onClick={() => toggle("efficiency")}
          >
            <ChartNoAxesCombined className="size-4" />
            {t("efficiency")}
            <ChevronDown className={panel === "efficiency" ? "size-4 rotate-180" : "size-4"} />
          </Button>
          <Button
            variant="ghost"
            size="icon-compact"
            type="button"
            aria-label={t("refresh")}
            title={t("refresh")}
            onClick={() => setRefresh((n) => n + 1)}
          >
            <RefreshCw className="size-4" />
          </Button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm">
          {t("error")}
        </p>
      ) : !board ? (
        <p className="mt-3 text-sm" role="status">
          {t("loading")}
        </p>
      ) : (
        <>
          {panel !== "efficiency" && (
            <div className="mt-2 grid grid-cols-2 gap-1 lg:grid-cols-4">
              {queueNames.map((key) => {
                const Icon = icons[key];
                return (
                  <InteractiveButton
                    type="button"
                    key={key}
                    onClick={() => toggle(key)}
                    aria-expanded={panel === key}
                    className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-control-default bg-surface-inset px-2 py-1 text-left hover:bg-surface-brand-soft aria-expanded:bg-surface-brand-soft aria-expanded:ring-1 aria-expanded:ring-primary sm:px-3"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-xs text-content-muted [overflow-wrap:anywhere] sm:text-sm">
                      <Icon className="hidden size-4 shrink-0 sm:inline" />
                      {t(key)}
                    </span>
                    <span className="text-base font-bold tabular-nums text-content-strong">
                      {rows.filter((row) => row.flags[key]).length}
                    </span>
                  </InteractiveButton>
                );
              })}
            </div>
          )}
          {(board.mailUnavailable || board.mailStale) && (
            <p className="mt-2 text-xs text-content-muted" role="status">
              {t(board.mailUnavailable ? "mailError" : "mailStale")}
            </p>
          )}
          {panel === "efficiency" ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{t("conversion")}</h3>
                {chosenMonth && (
                  <div className="w-40">
                    <Select
                      aria-label={t("month")}
                      value={chosenMonth}
                      options={months.map((value) => ({ label: value, value }))}
                      onValueChange={setMonth}
                    />
                  </div>
                )}
              </div>
              <p className="my-3 text-sm text-content-muted">{t("cohortHint")}</p>
              {!chosenMonth ? (
                <p>{t("empty")}</p>
              ) : (
                board.cohorts
                  .filter((r) => r.month === chosenMonth)
                  .map((r) => (
                    <article
                      key={r.owner}
                      className="grid items-center gap-3 border-t border-border-subtle py-3 lg:grid-cols-[1fr_4fr]"
                    >
                      <strong className="break-words">{r.person}</strong>
                      <dl className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
                        {[
                          [t("contacted"), r.contacted + " / " + r.claims],
                          [t("timely"), briefRate(r.timely, r.claims)],
                          [t("hours"), r.hours == null ? "—" : t("hourValue", { hours: r.hours })],
                          [
                            t("rate"),
                            briefRate(r.converted, r.claims) +
                              " (" +
                              r.converted +
                              "/" +
                              r.claims +
                              ")",
                          ],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <dt className="text-xs text-content-muted">{label}</dt>
                            <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
                          </div>
                        ))}
                      </dl>
                    </article>
                  ))
              )}
            </div>
          ) : (
            panel && (
              <div className="mt-4">
                <p className="mb-3 text-sm text-content-muted">{t(panel + "Hint")}</p>
                {!selected.length && <p className="text-sm">{t("empty")}</p>}
                {selected.slice(0, limit).map((row) => (
                  <div
                    key={row.assignment}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle py-3"
                  >
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="break-words font-semibold text-content-strong">{row.name}</p>
                      <p className="mt-1 text-xs text-content-muted">
                        {row.person} · {t("end", { time: date.format(new Date(row.expires)) })}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                        {row.next && (
                          <span className={row.overdue ? "font-bold" : ""}>
                            {t(row.overdue ? "overdue" : "next", {
                              time: date.format(new Date(row.next)),
                            })}
                          </span>
                        )}
                        {!row.first && (
                          <span>
                            {t(row.flags.late ? "late" : "firstDue", {
                              time: date.format(row.firstDue),
                            })}
                          </span>
                        )}
                        {row.flags.reply && (
                          <span className="font-semibold text-primary">
                            {t(row.mailReply ? "mailReply" : "manualReply")}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="compact"
                      variant="outline"
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (!(await open({ id: row.id, current_assignment_id: row.assignment })))
                          setRefresh((n) => n + 1);
                      }}
                    >
                      {t("open")}
                    </Button>
                  </div>
                ))}
                {selected.length > limit && (
                  <Button type="button" variant="outline" onClick={() => setLimit((n) => n + 10)}>
                    {t("more")}
                  </Button>
                )}
              </div>
            )
          )}
        </>
      )}
    </Surface>
  );
}
