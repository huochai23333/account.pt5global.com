import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import zh from "@/messages/zh.json";
import en from "@/messages/en.json";
import { CreditDashboard } from "@/components/dashboard/credit/credit-dashboard";
import { CreditOrder } from "@/components/dashboard/credit/credit-order";

const params = new URLSearchParams(location.search);
const locale = params.get("lang") ?? "zh";
const view = params.get("view");
const orderId =
  (view === "inventory" ? "6e" : "6d") +
  "000000-0000-4000-8000-00000000000" +
  params.get("order");
document.documentElement.lang = locale;
createRoot(document.querySelector("main")!).render(
  <NextIntlClientProvider
    locale={locale}
    messages={locale === "zh" ? zh : en}
    timeZone="Asia/Shanghai"
  >
    {view === "inventory" || view === "wholesale" ? (
      <CreditOrder
        kind={view}
        orderId={orderId}
        customerId="6c000000-0000-4000-8000-000000000006"
        total={view === "inventory" ? 600 : 280}
        currency="USD"
        client={params.get("role") === "client"}
      />
    ) : (
      <CreditDashboard admin={params.get("role") === "administrator"} />
    )}
  </NextIntlClientProvider>,
);
