"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { requireAuthRequestAccepted } from "@/lib/auth-operation-receipts";
import {
  emailCodeLength,
  emailCodeResendSeconds,
} from "@/lib/email-code-settings";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import {
  isTooFrequentAuthError,
  isUserNotFoundAuthError,
} from "./auth-error-messages";
import { AuthField } from "./auth-field";

export function EmailCodeForm({
  email,
  type,
}: {
  email: string;
  type: "signup" | "recovery";
}) {
  const t = useTranslations("EmailCode");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sentAt, setSentAt] = useState(() => Date.now());
  const [seconds, setSeconds] = useState(emailCodeResendSeconds);

  useEffect(() => {
    const deadline = sentAt + emailCodeResendSeconds * 1000;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (!remaining) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [sentAt]);

  async function verify(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await fetch("/auth/email-code", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, token, type }),
      });
      if (!result.ok || result.status !== 204) {
        setError(
          t(
            result.status === 429
              ? "limited"
              : result.status === 400
                ? "invalid"
                : "unavailable",
          ),
        );
        return;
      }
      // 整页导航让服务端按新会话读取工作台权限或恢复凭证。
      window.location.replace(
        type === "signup" ? "/" : "/forgot-password?type=recovery",
      );
    } catch {
      setError(t("unavailable"));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (busy || seconds > 0) return;
    setBusy(true);
    setError("");
    try {
      const client = getBrowserSupabaseClient();
      if (!client) throw new Error("auth_unavailable");
      const { data, error } =
        type === "signup"
          ? await client.auth.resend({ email, type: "signup" })
          : await client.auth.resetPasswordForEmail(email, {
              redirectTo: window.location.origin + "/forgot-password",
            });
      if (error && !(type === "recovery" && isUserNotFoundAuthError(error)))
        throw error;
      if (!error)
        requireAuthRequestAccepted(data, "email_code_request_invalid");
      setToken("");
      setSentAt(Date.now());
      setSeconds(emailCodeResendSeconds);
    } catch (err) {
      setError(t(isTooFrequentAuthError(err) ? "limited" : "unavailable"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-6" onSubmit={verify} aria-busy={busy}>
      <FeedbackNotice density="compact" tone="info">
        {t("sent", { email })}
      </FeedbackNotice>
      {error && (
        <FeedbackNotice density="compact" tone="error">
          {error}
        </FeedbackNotice>
      )}
      <AuthField
        icon={<Mail className="size-4" />}
        label={t("label", { length: emailCodeLength })}
        name="code"
        autoComplete="one-time-code"
        inputMode="numeric"
        dir="ltr"
        pattern={`[0-9]{${emailCodeLength}}`}
        maxLength={emailCodeLength}
        required
        value={token}
        onChange={(event) => setToken(event.target.value)}
      />
      <Button
        className="w-full"
        type="submit"
        size="large"
        disabled={busy || token.length !== emailCodeLength}
      >
        {t("verify")}
      </Button>
      <Button
        className="w-full"
        variant="outline"
        type="button"
        disabled={busy || seconds > 0}
        onClick={resend}
      >
        {seconds > 0 ? t("countdown", { seconds }) : t("resend")}
      </Button>
    </form>
  );
}
