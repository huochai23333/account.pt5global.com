"use client";

import { useCallback, useEffect, useState } from "react";

import { useRouter } from "next/navigation";
import type { SupabaseClient, User } from "@supabase/supabase-js";

import type {
  DashboardSharedCopy,
  DashboardSharedMyStateCopy,
} from "./dashboard-shared-my-state-copy";
import { requireAuthRequestAccepted } from "@/lib/auth-operation-receipts";
import { toErrorMessage, type FeedbackTone } from "../dashboard-shared-ui";

import { emailCodeResendSeconds } from "@/lib/email-code-settings";

type PageNotice = {
  tone: FeedbackTone;
  message: string;
} | null;

type UseDashboardPasswordResetArgs = {
  authUser: Pick<User, "email"> | null;
  copy: Pick<DashboardSharedMyStateCopy, "missingEmailForReset">;
  setBusyKey: (busyKey: string | null) => void;
  setPageNotice: (notice: PageNotice) => void;
  sharedCopy: DashboardSharedCopy;
  supabase: SupabaseClient | null;
};

export function useDashboardPasswordReset({
  authUser,
  copy,
  setBusyKey,
  setPageNotice,
  sharedCopy,
  supabase,
}: UseDashboardPasswordResetArgs) {
  const router = useRouter();
  const [cooldownRemaining, setCooldownRemaining] = useState(0);

  useEffect(() => {
    if (cooldownRemaining <= 0) {
      return;
    }

    const timer = window.setInterval(() => {
      setCooldownRemaining((current) => {
        if (current <= 1) {
          window.clearInterval(timer);
          return 0;
        }

        return current - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [cooldownRemaining]);

  const sendPasswordReset = useCallback(async () => {
    if (cooldownRemaining > 0) {
      return;
    }

    const email = authUser?.email?.trim();

    if (!supabase || !email) {
      setPageNotice({ tone: "error", message: copy.missingEmailForReset });
      return;
    }

    setBusyKey("password");
    setPageNotice(null);

    const redirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}/forgot-password`
        : undefined;

    try {
      // 发信请求被接受后直接进入填码页，避免在下一页重复发送。
      const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo,
      });

      if (error) {
        throw error;
      }
      requireAuthRequestAccepted(data, "password_reset_request_invalid");

      setCooldownRemaining(emailCodeResendSeconds);
      router.push("/forgot-password?type=code");
    } catch (error) {
      setPageNotice({ tone: "error", message: toErrorMessage(error, sharedCopy) });
    } finally {
      setBusyKey(null);
    }
  }, [
    router,
    authUser?.email,
    cooldownRemaining,
    copy.missingEmailForReset,
    setBusyKey,
    setPageNotice,
    sharedCopy,
    supabase,
  ]);

  return {
    passwordResetCooldownRemaining: cooldownRemaining,
    sendPasswordReset,
  };
}
