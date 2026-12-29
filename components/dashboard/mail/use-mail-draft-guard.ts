"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";

import { useDashboardConfirm } from "@/components/dashboard/dashboard-confirm-provider";

/** 已存稿可以离开。未保存修改仍要确认，保存或核对发送时不能换掉正在处理的邮件。 */
export function useMailDraftGuard() {
  const [dirty, setDirty] = useState(false);
  const lockedRef = useRef(false);
  const confirm = useDashboardConfirm();
  const t = useTranslations("MailWorkspace");

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  const canDiscard = useCallback(async () => {
    if (lockedRef.current) return false;
    if (!dirty) return true;
    return confirm({
      title: t("unsavedDraftTitle"),
      description: t("unsavedDraftDescription"),
      tone: "danger",
    });
  }, [confirm, dirty, t]);

  return { dirty, setDirty, canDiscard, lockedRef };
}
