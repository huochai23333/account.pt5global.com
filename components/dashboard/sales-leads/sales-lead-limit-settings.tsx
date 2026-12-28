"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Field, Input } from "@/components/ui/form-controls";
import { DashboardListSection } from "@/components/dashboard/dashboard-section-panel";
import { getSupabaseClient } from "@/lib/supabase";
import {
  limitSources, readLimitSettings, saveLimitSettings, validLimit,
  type LimitSettings,
} from "@/lib/sales-lead-daily-limits";
import type { DailyLimits } from "@/lib/sales-leads-types";

type Draft = Record<keyof DailyLimits, string>;
type Feedback = "loadError" | "saveError" | "conflict" | "saved";

function asDraft(row: DailyLimits): Draft {
  return { discord: String(row.discord), legacy: String(row.legacy), partner: String(row.partner) };
}

function parseLimit(value: string) {
  return /^\d+$/.test(value) ? Number(value) : NaN;
}

export function SalesLeadLimitSettings() {
  const t = useTranslations("SystemSettings.leadLimits");
  const [current, setCurrent] = useState<LimitSettings | null>(null);
  const [draft, setDraft] = useState<Draft>({ discord: "", legacy: "", partner: "" });
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const submitting = useRef(false);

  // 进入设置时重新读取当前版本。配置不可用时不填默认值，防止误覆盖已有设置。
  useEffect(() => {
    let active = true;
    readLimitSettings(getSupabaseClient()).then((row) => {
      if (!active) return;
      setCurrent(row);
      setDraft(asDraft(row));
      setFeedback(null);
    }).catch(() => {
      if (active) setFeedback("loadError");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [reload]);

  const limits = {
    discord: parseLimit(draft.discord),
    legacy: parseLimit(draft.legacy),
    partner: parseLimit(draft.partner),
  };
  const needsReload = !!feedback && feedback !== "saved";
  const canSave = current && !needsReload && !loading && !saving &&
    limitSources.every((key) => validLimit(limits[key])) &&
    limitSources.some((key) => limits[key] !== current[key]);

  async function save() {
    if (!canSave || !current || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setFeedback(null);
    try {
      const saved = await saveLimitSettings(getSupabaseClient(), limits, current.version);
      if (!saved) return setFeedback("conflict");
      setCurrent(saved);
      setDraft(asDraft(saved));
      setFeedback("saved");
    } catch {
      setFeedback("saveError");
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <DashboardListSection title={t("title")} description={t("description")}>
      <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {loading ? (
          <p className="text-sm text-content-muted" role="status">{t("loading")}</p>
        ) : current && (
          <>
            <div className="grid gap-4 sm:grid-cols-3">
              {limitSources.map((key) => (
                <Field key={key} label={t(key)} error={validLimit(limits[key]) ? undefined : t(limits[key] > 2147483647 ? "tooLarge" : "invalid")}>
                  <Input
                    data-testid={`lead-limit-${key}`}
                    disabled={saving || needsReload}
                    inputMode="numeric"
                    onChange={(event) => {
                      setDraft({ ...draft, [key]: event.target.value });
                      setFeedback(null);
                    }}
                    value={draft[key]}
                  />
                </Field>
              ))}
            </div>
            <p className="text-sm leading-6 text-content-muted">{t("hint")}</p>
          </>
        )}
        {feedback && !loading && (
          <FeedbackNotice tone={feedback === "saved" ? "success" : "error"}>{t(feedback)}</FeedbackNotice>
        )}
        <div className="flex justify-end">
          {needsReload ? (
            <Button disabled={loading} onClick={() => { setLoading(true); setReload(reload + 1); }} type="button" variant="outline">
              {t("reload")}
            </Button>
          ) : (
            <Button data-testid="save-lead-limits" disabled={!canSave} type="submit" variant="primary">
              {t(saving ? "saving" : "save")}
            </Button>
          )}
        </div>
      </form>
    </DashboardListSection>
  );
}
