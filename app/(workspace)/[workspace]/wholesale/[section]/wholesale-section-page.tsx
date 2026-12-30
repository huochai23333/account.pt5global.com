import { notFound, redirect } from "next/navigation";
import dynamic from "next/dynamic";

import { ScopedIntlProvider } from "@/components/i18n/scoped-intl-provider";
import { getBusinessVipPageData } from "@/lib/business-vip-management";
import { getCustomerInventoryPageData } from "@/lib/customer-inventory";
import { getDefaultOrderDateRange } from "@/lib/order-date-range";
import { getSalesLeadPageData } from "@/lib/sales-leads";
import { getServerSupabaseClient } from "@/lib/supabase-server";
import { redirectToWorkspaceAccessLimited } from "@/lib/server-auth";
import { getWholesalePageData } from "@/lib/wholesale";
import { getTeamBoard } from "@/lib/wholesale-team-server";
import { getWholesaleSettlementReleasePageData } from "@/lib/wholesale-settlement-releases";
import { measureServerStage } from "@/lib/server-performance";
import {
  isWorkspaceWholesaleSectionKey,
  type WorkspaceRouteConfig,
  type WorkspaceWholesaleSectionKey,
} from "@/lib/workspace-config";

import type { WorkspaceSectionRenderer } from "./workspace-section-renderer";

const WholesaleClient = dynamic(() =>
  import("@/components/dashboard/wholesale/wholesale-client").then(
    (mod) => mod.WholesaleClient,
  ),
);

const TeamsClient = dynamic(() =>
  import("@/components/dashboard/teams/teams-client").then((mod) => mod.TeamsClient),
);

const BusinessVipClient = dynamic(() =>
  import("@/components/dashboard/business-vip/business-vip-client").then(
    (mod) => mod.BusinessVipClient,
  ),
);

const WholesaleSettlementReleaseClient = dynamic(() =>
  import("@/components/dashboard/wholesale/wholesale-settlement-release-client").then(
    (mod) => mod.WholesaleSettlementReleaseClient,
  ),
);

const CustomerInventoryClient = dynamic(() =>
  import("@/components/dashboard/customer-inventory/customer-inventory-client").then(
    (mod) => mod.CustomerInventoryClient,
  ),
);

const CreditDashboard = dynamic(() =>
  import("@/components/dashboard/credit/credit-dashboard").then(
    (mod) => mod.CreditDashboard,
  ),
);

const SalesLeadsClient = dynamic(() =>
  import("@/components/dashboard/sales-leads/sales-leads-client").then(
    (mod) => mod.SalesLeadsClient,
  ),
);

export const renderWholesaleSectionPage: WorkspaceSectionRenderer = async ({
  config,
  section,
}) => {
  const wholesaleSection = getEnabledWholesaleSection(section, config);

  if (!wholesaleSection) {
    if (isWorkspaceWholesaleSectionKey(section)) {
      redirectToWorkspaceAccessLimited();
    }

    notFound();
  }

  if (wholesaleSection === "settings") {
    redirect(`${config.basePath}/settings?tab=business`);
  }

  if (wholesaleSection === "credit") {
    // 局部 Provider 已包含表单、筛选、日期、分页及 UiText 的共享文案。
    return (
      <ScopedIntlProvider namespaces={["DashboardShared"]}>
        <CreditDashboard admin={config.routeSegment === "admin"} />
      </ScopedIntlProvider>
    );
  }

  const supabase = await getServerSupabaseClient();

  if (wholesaleSection === "team") {
    // 首屏业绩和日期控件共用服务端确定的上海日期，避免跨午夜时范围不一致。
    const { fromDate: start, toDate: end } = getDefaultOrderDateRange();
    const initialData = await measureServerStage("page.wholesale.team", () =>
      getTeamBoard(supabase, start, end),
    );
    return (
      <ScopedIntlProvider namespaces={["Teams", "DashboardShared", "SalesLeads", "WholesaleBusiness"]}>
        <TeamsClient initialData={initialData} initialDates={{ start, end }} />
      </ScopedIntlProvider>
    );
  }

  if (wholesaleSection === "vip") {
    const initialData = await getBusinessVipPageData(
      supabase,
      "wholesale",
      config.routeSegment === "admin" ? "admin" : "salesman",
    );

    return (
      <ScopedIntlProvider namespaces={["BusinessVip", "DashboardShared"]}>
        <BusinessVipClient initialData={initialData} />
      </ScopedIntlProvider>
    );
  }

  if (wholesaleSection === "settlement-releases") {
    const initialData = await getWholesaleSettlementReleasePageData(supabase);

    return (
      <ScopedIntlProvider namespaces={["DashboardShared", "WholesaleBusiness", "DuplicateChecks"]}>
        <WholesaleSettlementReleaseClient initialData={initialData} />
      </ScopedIntlProvider>
    );
  }

  if (wholesaleSection === "inventory-orders") {
    const initialData = await getCustomerInventoryPageData(supabase);

    return (
      <ScopedIntlProvider
        namespaces={[
          // 只下发库存订单仍使用的文案，旧信贷档位、费率和审核弹窗不再加载。
          "CustomerInventory.header",
          "CustomerInventory.common",
          "CustomerInventory.filters",
          "CustomerInventory.fields",
          "CustomerInventory.placeholders",
          "CustomerInventory.amounts",
          "CustomerInventory.paymentStatus",
          "CustomerInventory.orders",
          "CustomerInventory.items",
          "CustomerInventory.orderDialogs",
          "CustomerInventory.attachments",
          "CustomerInventory.feedback",
          "DashboardShared",
          // 库存订单复用批发订单的日期快捷范围，必须一并下发共享文案。
          "OrderListFramework",
        ]}
      >
        <CustomerInventoryClient initialData={initialData} />
      </ScopedIntlProvider>
    );
  }

  if (wholesaleSection === "leads") {
    const initialData = await getSalesLeadPageData(supabase);

    return (
      <ScopedIntlProvider namespaces={["DashboardShared", "DatePicker", "SalesLeads"]}>
        <SalesLeadsClient initialData={initialData} />
      </ScopedIntlProvider>
    );
  }

  const initialData = await measureServerStage(`page.wholesale.${wholesaleSection}`, () => getWholesalePageData(supabase, wholesaleSection));

  return (
    <ScopedIntlProvider
      namespaces={[
        "ClientBusinessAccess",
        "DashboardShared",
        // 批发订单和物流页面共用同一套订单列表框架文案。
        "OrderListFramework",
        "WholesaleBusiness",
        ...(wholesaleSection === "commission" ? ["Commission.settings"] : []),
        ...(wholesaleSection === "orders" || wholesaleSection === "commission" ? ["DuplicateChecks"] : []),
      ]}
    >
      <WholesaleClient initialData={initialData} />
    </ScopedIntlProvider>
  );
};

function getEnabledWholesaleSection(
  section: string,
  config: WorkspaceRouteConfig,
): WorkspaceWholesaleSectionKey | null {
  if (!isWorkspaceWholesaleSectionKey(section)) {
    return null;
  }

  return config.wholesalePageVariants?.[section] ? section : null;
}
