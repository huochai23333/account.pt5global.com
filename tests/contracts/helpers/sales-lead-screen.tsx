import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { SalesLeadsResultsSection } from "@/components/dashboard/sales-leads/sales-leads-results-section";
import { useSalesLeadsPage } from "@/components/dashboard/sales-leads/use-sales-leads-page";
import { useSalesLeadsDisplay } from "@/components/dashboard/sales-leads/use-sales-leads-display";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";

// 只挂载真实查询、状态和列表组件。没有路由、登录态或写入入口，RPC 由浏览器夹具拦截。
const query = new URLSearchParams(location.search);
const locale = query.get("locale") === "zh" ? "zh" : "en";

function Screen() {
  const view = useSalesLeadsPage({
    viewerId: "sales-a",
    dailyLimits: { discord: 1, legacy: 5, partner: 5 },
    canManage: query.has("admin"),
    hasPermission: true,
    sourceKind: "partner",
    board: "hall",
    customerStage: null,
    boardCounts: { hall: 0, mine: 0, converted: 0, allClaimed: 0 },
    items: [],
    limit: 20,
    offset: 0,
    totalCount: 0,
    salespeople: [],
    syncState: null,
    recentImportRuns: [],
  });
  const display = useSalesLeadsDisplay(view.data);
  return <SalesLeadsResultsSection view={view} display={display} onConvert={() => {}} />;
}

createRoot(document.getElementById("screen")!).render(
  <NextIntlClientProvider locale={locale} messages={locale === "zh" ? zh : en} timeZone="Asia/Shanghai">
    <Screen />
  </NextIntlClientProvider>,
);
