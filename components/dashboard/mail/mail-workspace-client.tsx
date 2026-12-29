"use client";

import { ArrowLeft, Mail } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { DashboardPageShell } from "@/components/dashboard/dashboard-page-shell";
import { DashboardSectionHeader } from "@/components/dashboard/dashboard-section-header";
import { buttonVariants } from "@/components/ui/button-variants";
import { Button } from "@/components/ui/button";
import type {
  AdminMailMetrics,
  MailAgentProfile,
  MailIntakeRule,
  MailQuarantineItem,
  MailThreadListItem,
  MailWorkspaceSummary,
} from "@/lib/mail/mail-types";
import { cn } from "@/lib/utils";

import { MailAdminPanel } from "./mail-admin-panel";
import { MailDraftFolder } from "./mail-draft-folder";
import { MailHealthPanel } from "./mail-health-panel";
import { MailConnectionNotice } from "./mail-connection-notice";
import { MailFeishuNotice } from "./mail-feishu-notice";
import { MailFeishuStatus } from "./mail-feishu-status";
import type { FeishuConnectionReason } from "@/lib/mail/mail-feishu-feedback";
import type { MailConnectionFeedback } from "@/lib/mail/mail-connection-feedback";
import { MailIntakeRulesPanel } from "./mail-intake-rules-panel";
import { MailLeadLinks } from "./mail-lead-links";
import { MailOwnSettingsPanel } from "./mail-own-settings-panel";
import { MailQuarantinePanel } from "./mail-quarantine-panel";
import { MailThreadDetailPanel } from "./mail-thread-detail";
import { MailThreadList } from "./mail-thread-list";
import { MailWorkspaceTabs, type MailWorkspaceView } from "./mail-workspace-tabs";
import { useMailIntake } from "./use-mail-intake";
import { useMailWorkspace } from "./use-mail-workspace";
import { useMailSecondaryData } from "./use-mail-secondary-data";

type MailWorkspaceProps = {
  backHref: string;
  connectionFeedback: MailConnectionFeedback | null;
  feishuFeedback: FeishuConnectionReason | null;
  initialSummary: MailWorkspaceSummary | null;
  initialThreads: MailThreadListItem[];
  initialTotalCount: number;
  initialAgents: MailAgentProfile[];
  initialOwnProfile: MailAgentProfile | null;
  initialQuarantine: MailQuarantineItem[];
  initialRules: MailIntakeRule[];
  initialMetrics: AdminMailMetrics | null;
  initialError: string | null;
  isAdmin: boolean;
  viewerId: string;
  recoveryKey?: string;
};

export function MailWorkspaceClient(props: MailWorkspaceProps) {
  return <MailWorkspace key={props.viewerId} {...props} />;
}

function MailWorkspace(props: MailWorkspaceProps) {
  const t = useTranslations("MailWorkspace");
  const [view, setView] = useState<MailWorkspaceView>(
    props.connectionFeedback ? "settings" : "inbox",
  );
  const state = useMailWorkspace({
    ...props,
    watchOpenThread: view === "inbox" || view === "drafts",
  });
  const [bulkRuleOption, setBulkRuleOption] = useState<"none" | "sender" | "domain">("none");
  const intake = useMailIntake({
    isAdmin: props.isAdmin,
    selectionScope: JSON.stringify(state.filters),
    initialQuarantine: props.initialQuarantine,
    initialRules: props.initialRules,
    onThreadsRemoved: state.removeThreads,
    onSummaryRefresh: () => state.loadThreads(state.filters),
  });
  const feedback = intake.feedback ?? state.feedback;
  const secondary = useMailSecondaryData({
    isAdmin: props.isAdmin,
    view,
    setAgents: props.isAdmin ? state.applyProfiles : state.setAgents,
    setMetrics: state.setMetrics,
    setQuarantine: intake.setQuarantine,
    setRules: intake.setRules,
  });
  const busy = intake.busy ?? state.busy;
  const revealComposer = (reply: boolean) => {
    setView("inbox");
    /*
      窄屏会把邮件列表和编辑器上下排列。状态更新完成后的下一帧再滚动，
      可以保证目标面板已经渲染；减少动态效果的用户则使用即时滚动。
    */
    window.requestAnimationFrame(() => {
      const panel = document.querySelector<HTMLElement>(
        reply ? '[data-testid="mail-composer"]' : '[data-testid="mail-new-message-panel"]',
      );
      if (!panel) return;
      const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth";
      panel.scrollIntoView({ behavior, block: "start" });
    });
  };
  const startNewMessage = async () => {
    if (await state.startNew()) revealComposer(false);
  };
  return (
    <DashboardPageShell
      feedback={
        feedback
          ? {
              message: feedback,
              tone:
                feedback === t("draftSaved") || feedback === t("draftRestored") ||
                (/已|正常|完成/.test(feedback) && !/没有|未全部|草稿/.test(feedback)) ? "success" : "info",
            }
          : null
      }
      header={
        <DashboardSectionHeader
          actions={
            <>
              <Link
                className={cn(
                  buttonVariants({ variant: "outline", wrap: true }),
                  "w-full sm:w-auto",
                )}
                href={props.backHref}
              >
                <ArrowLeft className="size-4" />
                {t("backToMy")}
              </Link>
              <MailFeishuStatus
                bound={state.summary?.feishuBound}
                busyKey={state.busy}
                onConnect={() => void state.connectFeishu()}
              />
            </>
          }
          badge={t("sharedMailbox")}
          badgeIcon={<Mail className="size-4" />}
          description={t("workspaceDescription")}
          presentation="overview"
          title={t("title")}
        />
      }
    >
      {props.isAdmin && <MailHealthPanel detail={view === "settings"} />}
      <MailConnectionNotice feedback={props.connectionFeedback} />
      <MailFeishuNotice reason={props.feishuFeedback} />
      <MailWorkspaceTabs
        isAdmin={props.isAdmin}
        onChange={(next) => {
          if (next === "drafts" && !busy) {
            state.returnPendingToFolder();
            state.flushBeforeListing();
          }
          setView(next);
        }}
        quarantineCount={state.summary?.counts.quarantined ?? 0}
        value={view}
      />
      {view === "drafts" && (
        <MailDraftFolder
          key={state.autoSaveStatus === "saved" ? "saved" : "drafts"}
          busy={Boolean(busy) || state.pendingSend}
          onDeleted={state.onDraftDeleted}
          onNew={startNewMessage}
          onOpen={async (draft) => {
            if (!await state.openDraft(draft)) return false;
            revealComposer(Boolean(draft.threadId));
            return true;
          }}
        />
      )}
      {secondary.panelState !== "ready" ? (
        <div
          className="space-y-3 rounded-surface border border-border-subtle bg-surface-panel p-4"
          role="status"
          data-testid="mail-secondary-status"
        >
          <p className="text-sm text-content-muted">
            {t(secondary.panelState === "loading" ? "secondaryLoading" : "secondaryFailed")}
          </p>
          {secondary.panelState === "failed" ? (
            <Button onClick={secondary.retry} type="button" variant="outline">
              {t("secondaryRetry")}
            </Button>
          ) : null}
        </div>
      ) : null}
      {view === "inbox" && (
        <MailLeadLinks
          key={props.viewerId + String(props.isAdmin)}
          isAdmin={props.isAdmin}
          sending={state.busy === "send"}
        />
      )}
      {view === "inbox" ? (
        <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(19rem,0.8fr)_minmax(0,1.6fr)]">
          <MailThreadList
            bulkRuleOption={bulkRuleOption}
            busy={state.busy}
            filters={state.filters}
            isAdmin={props.isAdmin}
            onBulkQuarantine={() => {
              const threads = state.threads
                .filter((thread) => intake.selectedActiveIds.includes(thread.id))
                .map((thread) => ({
                  threadId: thread.id,
                  expectedVersion: thread.version,
                }));
              void intake.quarantineThreads(threads, {
                createRule: bulkRuleOption,
              });
            }}
            onBulkRuleOption={setBulkRuleOption}
            onFilter={(filters) => void state.loadThreads(filters)}
            onPageChange={(pageNumber) =>
              void state.loadThreads({ ...state.filters, page: pageNumber })
            }
            onNew={startNewMessage}
            onOpen={(id) => void state.openThread(id)}
            onToggleSelected={intake.toggleActiveSelection}
            selectedId={state.selected?.id ?? null}
            selectedIds={intake.selectedActiveIds}
            summary={state.summary}
            threads={state.threads}
            pagination={state.pagination}
          />
          <MailThreadDetailPanel
            agentsReady={secondary.agentsState === "ready"}
            agents={state.enabledAgents}
            aiDraft={state.aiDraft}
            busy={busy}
            canDelete={props.isAdmin}
            canSend={Boolean(state.summary?.senderProfileReady)}
            composer={state.composer}
            detail={state.selected}
            onAssign={(id) => void state.assign(id)}
            onComposer={state.setComposer}
            onDelete={() => void state.deleteSelected()}
            onFiles={(files) => void state.uploadFiles(files)}
            onQuarantine={() =>
              state.selected
                ? void intake.quarantineThreads([
                    {
                      threadId: state.selected.id,
                      expectedVersion: state.selected.version,
                    },
                  ])
                : undefined
            }
            onSend={() => void state.send()}
            onSaveDraft={() => void state.saveDraft()}
            autoSaveStatus={state.autoSaveStatus}
            canSaveDraft={state.canSaveDraft}
            unavailableAttachmentIds={state.unavailableAttachmentIds}
            draftLocked={state.pendingSend || busy === "draft-save" || busy === "send" || busy === "draft-open"}
            onState={(value) => void state.updateState(value)}
            onSuggest={() => void state.generateReply()}
            pendingSend={state.pendingSend}
            savedSignature={state.savedSignature}
            senderSettingsLabel={t(props.isAdmin ? "mailSettings" : "mySenderSettings")}
          />
        </div>
      ) : null}
      {view === "quarantine" && props.isAdmin && secondary.panelState === "ready" ? (
        <MailQuarantinePanel
          pagination={intake.quarantinePagination}
          onPageChange={(page) => void intake.onQuarantinePage(page)}
          busy={intake.busy}
          detail={intake.selectedQuarantine}
          items={intake.quarantine}
          onDelete={(item) => void intake.deleteQuarantine(item)}
          onOpen={(id) => void intake.openQuarantine(id)}
          onRefresh={() => void intake.refreshQuarantine()}
          onRestore={(item) => void intake.restore(item)}
        />
      ) : null}
      {view === "rules" && props.isAdmin && secondary.panelState === "ready" ? (
        <MailIntakeRulesPanel
          busy={intake.busy}
          onCreate={(rule) => void intake.createRule(rule)}
          onDelete={(rule) => void intake.deleteRule(rule)}
          onRules={intake.setRules}
          onSave={(rule) => void intake.updateRule(rule)}
          rules={intake.rules}
        />
      ) : null}
      {view === "settings" && props.isAdmin && secondary.panelState === "ready" ? (
        <MailAdminPanel
          agents={state.agents}
          busy={state.busy}
          metrics={state.metrics}
          onAgents={state.setAgents}
          onConnect={() => void state.connectMailbox()}
          onReport={(start, end) => void state.generateReport(start, end)}
          onSaveAgent={(agent, reset) => void state.saveAgent(agent, reset)}
          report={state.report}
          summary={state.summary}
        />
      ) : null}
      {view === "settings" && !props.isAdmin ? (
        <MailOwnSettingsPanel
          busy={state.busy !== null}
          busyKey={state.busy}
          onChange={state.setOwnProfile}
          onSave={(reset) =>
            state.ownProfile ? void state.saveAgent(state.ownProfile, reset) : undefined
          }
          profile={state.ownProfile}
        />
      ) : null}
    </DashboardPageShell>
  );
}
