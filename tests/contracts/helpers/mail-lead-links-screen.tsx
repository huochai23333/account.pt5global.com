import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { DashboardConfirmProvider } from "@/components/dashboard/dashboard-confirm-provider";
import { MailLeadLinks } from "@/components/dashboard/mail/mail-lead-links";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";

// 直接运行产品的关联面板、确认弹窗和请求逻辑。收发件服务及真实身份不参与本测试。
const query = new URLSearchParams(location.search);
const locale = query.get("locale") === "zh" ? "zh" : "en";
createRoot(document.getElementById("screen")!).render(
  <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Shanghai">
    <DashboardConfirmProvider>
      <MailLeadLinks isAdmin={query.has("admin")} sending={false} />
    </DashboardConfirmProvider>
  </NextIntlClientProvider>,
);
