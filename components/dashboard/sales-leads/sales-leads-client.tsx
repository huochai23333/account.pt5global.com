"use client";

import { BriefcaseBusiness, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  DashboardPageShell,
  DashboardAccessState,
} from "@/components/dashboard/dashboard-page-shell";
import { DashboardSectionHeader } from "@/components/dashboard/dashboard-section-header";
import { DashboardSegmentedTabs } from "@/components/dashboard/dashboard-segmented-tabs";
import { Button } from "@/components/ui/button";
import type { SalesLeadPageData } from "@/lib/sales-leads-types";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { useSupabaseAuthSync } from "@/lib/use-supabase-auth-sync";
import { SalesLeadActionDialog } from "./sales-lead-action-dialog";
import { SalesLeadDetailDialog } from "./sales-lead-detail-dialog";
import { SalesLeadFollowupPanel } from "./sales-lead-followup-panel";
import { SalesLeadRules } from "./sales-lead-rules";
import { SalesLeadsResultsSection } from "./sales-leads-results-section";
import { SalesLeadsSyncStatus } from "./sales-leads-sync-status";
import { useSalesLeadsPage } from "./use-sales-leads-page";
import { useSalesLeadsDisplay } from "./use-sales-leads-display";
import { SalesLeadCustomerDialog } from "./sales-lead-customer-dialog";
import { SalesLeadSourceFilters } from "./sales-lead-source";
import { FeedbackNotice } from "@/components/ui/feedback-notice";

// 页面只组装各区块；业务请求、展示状态与行内容分别由独立模块负责。
export function SalesLeadsClient({ initialData }: { initialData: SalesLeadPageData }) {
  const t = useTranslations("SalesLeads");
  const router = useRouter();
  const [viewerId, setViewerId] = useState(initialData.viewerId);
  useSupabaseAuthSync(getBrowserSupabaseClient(), {
    includeInitialSessionEvent: true,
    waitForVisibleOnAuthStateChange: false,
    onAuthStateChange: ({ session }) => {
      const nextId = session?.user.id ?? null;
      setViewerId(nextId);
      if (nextId && nextId !== initialData.viewerId && initialData.hasPermission) router.refresh();
    },
  });
  if (!initialData.hasPermission || !viewerId || viewerId !== initialData.viewerId) {
    return (
      <DashboardPageShell>
        <DashboardAccessState
          description={t("states.noPermissionDescription")}
          kind="permission"
          title={t("states.noPermissionTitle")}
        />
      </DashboardPageShell>
    );
  }
  return <SalesLeadsWorkspace key={`${viewerId}-${initialData.canManage}`} initialData={initialData} />;
}

function SalesLeadsWorkspace({ initialData }: { initialData: SalesLeadPageData }) {
  const t = useTranslations("SalesLeads");
  const view = useSalesLeadsPage(initialData);
  const display = useSalesLeadsDisplay(view.data);
  const { customer } = view;
  return (
    <DashboardPageShell
      header={
        <DashboardSectionHeader
          actions={
            view.data.canManage && view.sourceKind !== "legacy" ? (
              <Button
                disabled={view.syncing}
                loading={view.syncing}
                onClick={() => void view.syncNow()}
                variant="outline"
                wrap
              >
                <RefreshCw className="size-4" />
                {t("actions.syncNow")}
              </Button>
            ) : undefined
          }
          badge={t("header.badge")}
          badgeIcon={<BriefcaseBusiness className="size-3.5" />}
          description={t("header.description")}
          presentation="overview"
          title={t("header.title")}
        />
      }
    >
      <SalesLeadFollowupPanel snapshot={view.data} open={view.openDetail} busy={Boolean(view.actionPending)} />
      <SalesLeadRules />
      <SalesLeadSourceFilters
        source={view.sourceKind}
        onSource={view.setSource}
        stage={view.customerStage}
        onStage={view.setStage}
      />
      <DashboardSegmentedTabs
        onChange={view.setBoard}
        options={display.boardOptions}
        pendingValue={view.loading ? view.board : null}
        value={view.board}
      />
      <SalesLeadsSyncStatus data={view.data} syncNotice={view.syncNotice} />
      {customer.notice ? (
        <FeedbackNotice tone={customer.notice === "saved" ? "success" : "info"}>
          {t(`customer.${customer.notice}`)}
        </FeedbackNotice>
      ) : null}
      <SalesLeadsResultsSection
        display={display}
        onConvert={(lead) => void customer.open(lead)}
        view={view}
      />
      <SalesLeadDetailDialog
        canManage={view.data.canManage}
        detail={view.suspended || view.action || customer.detail ? null : view.detail}
        now={display.now}
        onAction={view.setAction}
        onConvert={(lead) => void customer.open(lead)}
        onOpenChange={(open) => {
          if (!open) view.closeDetails();
        }}
      />
      <SalesLeadActionDialog
        action={view.action}
        suspended={view.suspended}
        errorCode={view.actionError}
        expiresAt={view.detail?.lead.expires_at ?? null}
        now={display.now}
        leadName={view.detail?.lead.name ?? ""}
        leadId={view.detail?.lead.id ?? null}
        onClose={() => view.setAction(null)}
        onSubmit={view.submitAction}
        pending={Boolean(view.detail && view.actionPending === view.detail.lead.id)}
        salespeople={view.data.salespeople}
      />
      {customer.detail ? (
        <SalesLeadCustomerDialog
          suspended={view.suspended}
          detail={customer.detail}
          errorCode={customer.errorCode}
          key={`${customer.detail.lead.id}-${customer.detail.lead.current_assignment_id}`}
          onClose={customer.close}
          onSubmit={customer.submit}
          pending={customer.pending}
        />
      ) : null}
    </DashboardPageShell>
  );
}
