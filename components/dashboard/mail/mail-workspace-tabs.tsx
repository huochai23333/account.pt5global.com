/** 系统邮件与外部连接：组合或展示本模块已准备的数据；交互回调沿上层状态与服务处理，不在展示中重新实现业务规则。 */
"use client";

import { FilePenLine, Inbox, Settings2, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";

export type MailWorkspaceView = "inbox" | "drafts" | "quarantine" | "rules" | "settings";

export function MailWorkspaceTabs(props: {
  value: MailWorkspaceView;
  isAdmin: boolean;
  draftCount?: number;
  quarantineCount: number;
  onChange: (value: MailWorkspaceView) => void;
}) {
  const t = useTranslations("MailWorkspace");
  const items = [
    { value: "inbox" as const, label: t("workspaceInbox"), icon: Inbox },
    {
      value: "drafts" as const,
      label: props.draftCount === undefined ? t("workspaceDrafts") : `${t("workspaceDrafts")} ${props.draftCount}`,
      icon: FilePenLine,
    },
    ...(props.isAdmin
      ? [
          {
            value: "quarantine" as const,
            label: `${t("quarantine")} ${props.quarantineCount}`,
            icon: ShieldCheck,
          },
          { value: "rules" as const, label: t("intakeRules"), icon: SlidersHorizontal },
        ]
      : []),
    {
      value: "settings" as const,
      label: props.isAdmin ? t("mailSettings") : t("mySenderSettings"),
      icon: Settings2,
    },
  ];
  return (
    <nav
      aria-label={t("workspaceNavigation")}
      className="flex min-w-0 flex-wrap gap-2"
      data-testid="mail-workspace-tabs"
    >
      {items.map((item) => (
        <Button
          aria-pressed={props.value === item.value}
          className="shrink-0"
          data-testid={item.value === "drafts" ? "mail-drafts-tab" : undefined}
          key={item.value}
          onClick={() => props.onChange(item.value)}
          type="button"
          variant={props.value === item.value ? "primary" : "outline"}
        >
          <item.icon className="size-4" />
          {item.label}
        </Button>
      ))}
    </nav>
  );
}
