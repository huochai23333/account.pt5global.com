import { createRoot } from "react-dom/client";
import { useEffect } from "react";
import { NextIntlClientProvider } from "next-intl";
import { DashboardConfirmProvider } from "@/components/dashboard/dashboard-confirm-provider";
import { MailLeadLinks } from "@/components/dashboard/mail/mail-lead-links";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";

// 直接运行产品的关联面板、确认弹窗和请求逻辑。收发件服务及真实身份不参与本测试。
const query = new URLSearchParams(location.search);
const locale = query.get("locale") === "zh" ? "zh" : "en";
function Screen() {
  // 无面板时也要等 React 完成首次挂载，不能把尚未加载误判成管理员入口已隐藏。
  useEffect(() => {
    document.documentElement.dataset.ready = "true";
  }, []);
  return <MailLeadLinks isAdmin={query.get("role") === "administrator"} sending={false} />;
}
createRoot(document.getElementById("screen")!).render(
  <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Shanghai">
    <DashboardConfirmProvider>
      <Screen />
    </DashboardConfirmProvider>
  </NextIntlClientProvider>,
);
