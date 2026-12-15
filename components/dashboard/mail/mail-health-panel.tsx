"use client";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Surface } from "@/components/ui/surface";
import type { MailHealth } from "@/lib/mail/mail-health";

type Action = "check" | "recover" | "resume";
export function MailHealthPanel({
  detail = false,
  home = false,
}: {
  detail?: boolean;
  home?: boolean;
}) {
  const t = useTranslations("MailHealth");
  const locale = useLocale();
  const [data, setData] = useState<MailHealth | null>(null);
  const [error, setError] = useState(false);
  const [feedback, setFeedback] = useState<"busy" | "done" | null>(null);
  const [busy, setBusy] = useState<Action | null>(null);
  const active = useRef<AbortController | null>(null);
  const refresh = useCallback(async (action?: Action) => {
    if (active.current && !action) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    if (action) {
      setBusy(action);
      setFeedback(null);
    }
    try {
      const res = await fetch("/api/mail/health", {
        cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(action ? 60000 : 15000)]),
        ...(action
          ? {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ action }),
            }
          : {}),
      });
      if (!res.ok) throw Error();
      const reply = await res.json();
      if (controller.signal.aborted) return;
      setData(action ? reply.status : reply);
      if (action) setFeedback(reply.busy ? "busy" : "done");
      setError(false);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(null);
      }
    }
  }, []);
  useEffect(() => {
    const start = window.setTimeout(() => void refresh(), 0);
    const poll = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 60000);
    return () => {
      clearTimeout(start);
      clearInterval(poll);
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);
  if (!detail && !error && !data?.attention) return null;
  const date = (value: string | null) =>
    value
      ? new Date(value).toLocaleString(locale, {
          dateStyle: "short",
          timeStyle: "short",
        })
      : t("never");
  const gap = data?.gap;
  const headline = error
    ? t("error")
    : !data
      ? t("loading")
      : !data.connected
        ? t(data.status)
        : !data.authorized
          ? t("verify")
          : !data.subscribed
            ? t("expired")
            : !data.receiving
              ? t("late")
              : data.errors.length
                ? t("fault")
                : gap && !gap.completed_at
                  ? t("running")
                  : data.attention
                    ? t("sendFault")
                    : t("ok");
  if (!detail)
    return (
      <p
        role="status"
        className="my-2 break-words rounded-lg border border-border-subtle p-3 text-sm font-semibold text-content-strong"
      >
        {home ? (
          <Link className="underline" href="/admin/mail">
            {headline}
          </Link>
        ) : (
          headline
        )}
      </p>
    );
  return (
    <Surface>
      <h2 className="text-lg font-bold text-content-strong" role="status">
        {headline}
      </h2>
      {data && !error && (
        <>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 xl:grid-cols-3">
            {[
              [
                t("auth"),
                data.authorized ? t("active") : data.connected ? t("unknown") : t(data.status),
              ],
              [t("out"), t(data.outbound) + " · " + date(data.sentAt)],
              [t("in"), data.receiving ? t("active") : t("inspect")],
              [t("expiry"), date(data.expires)],
              [t("last"), date(data.synced)],
              [t("checked"), date(data.checked)],
            ].map(([key, value]) => (
              <div key={key}>
                <dt className="text-content-muted">{key}</dt>
                <dd className="font-semibold text-content-strong">{value}</dd>
              </div>
            ))}
          </dl>
          {gap && (
            <p className="mt-3 text-sm text-content-muted">
              {t(gap.completed_at ? "complete" : "running")} · {date(gap.since_at)} –{" "}
              {date(gap.until_at)}
              <br />
              {t("counts", {
                added: gap.added,
                ignored: gap.ignored,
                duplicates: gap.duplicates,
                quarantined: gap.quarantined,
                rejected: gap.rejected,
              })}
            </p>
          )}
          {data.failed > 0 && <p>{t("events", { count: data.failed })}</p>}
          {data.errors.map((row) => (
            <p className="text-sm" key={row.name}>
              {t(row.name)} · {t(row.stopped ? "stopped" : "retry", { count: row.count })}
            </p>
          ))}
        </>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {(["check", "recover", "resume"] as const).map((action) =>
          action === "resume" && (!gap?.until_at || gap.completed_at) ? null : (
            <Button
              key={action}
              type="button"
              variant="outline"
              loading={busy === action}
              disabled={!!busy || !data?.connected}
              onClick={() => void refresh(action)}
            >
              {t("action_" + action)}
            </Button>
          ),
        )}
        {error && (
          <Button variant="outline" type="button" onClick={() => void refresh()}>
            {t("reload")}
          </Button>
        )}
        {feedback && !error && (
          <span role="status" className="text-sm text-content-muted">
            {t(feedback)}
          </span>
        )}
      </div>
    </Surface>
  );
}
