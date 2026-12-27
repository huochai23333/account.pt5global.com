import { NextIntlClientProvider } from "next-intl";
import { createRoot } from "react-dom/client";
import type { ComponentProps } from "react";

import { DashboardConfirmProvider } from "@/components/dashboard/dashboard-confirm-provider";
import { MailWorkspaceClient } from "@/components/dashboard/mail/mail-workspace-client";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";

// 每次刷新由测试传入已保存的合成服务端快照。设置、草稿和编辑器均运行产品代码。
const locale = document.documentElement.lang === "zh" ? "zh" : "en";
const props: ComponentProps<typeof MailWorkspaceClient> = JSON.parse(
  document.getElementById("initial-workspace")!.textContent!,
);
createRoot(document.getElementById("screen")!).render(
  <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Shanghai">
    <DashboardConfirmProvider>
      <MailWorkspaceClient {...props} />
    </DashboardConfirmProvider>
  </NextIntlClientProvider>,
);
