import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ActionGroup } from "@/components/ui/action-group";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import type { Team, TeamAction, TeamBoard, TeamPerson } from "@/lib/wholesale-teams";
import { DashboardDialog } from "../dashboard-dialog";

export type TeamEditor =
  | { kind: "create"; leader?: TeamPerson }
  | { kind: "edit" | "handover" | "dissolve"; team: Team }
  | { kind: "add"; team: Team }
  | { kind: "transfer" | "assign" | "remove"; person: TeamPerson };

type WithoutId<T> = T extends unknown ? Omit<T, "request_id"> : never;
export type TeamDraft = WithoutId<TeamAction>;
export type EditorProps = {
  board: TeamBoard;
  editor: TeamEditor;
  error: string;
  busy: boolean;
  onClose: () => void;
  onSubmit: (action: TeamDraft) => void;
};

export function TeamDialogFrame({
  title,
  submit,
  draft,
  children,
  danger,
  busy,
  error,
  onClose,
  onSubmit,
}: Omit<EditorProps, "editor" | "board"> & {
  title: string;
  submit: string;
  draft: TeamDraft | null;
  children: ReactNode;
  danger?: boolean;
}) {
  const t = useTranslations("Teams.ui");
  return (
    <DashboardDialog
      open
      title={title}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      actions={
        <div className="w-full space-y-3">
          {error && (
            <FeedbackNotice tone="error" density="compact">
              {error}
            </FeedbackNotice>
          )}
          <ActionGroup className="sm:ml-auto">
            <Button type="button" disabled={busy} onClick={onClose} variant="outline" wrap>
              {t("cancel")}
            </Button>
            <Button
              data-testid="team-submit"
              disabled={!draft}
              loading={busy}
              onClick={() => {
                if (draft) onSubmit(draft);
              }}
              type="button"
              variant={danger ? "danger" : "primary"}
              wrap
            >
              {submit}
            </Button>
          </ActionGroup>
        </div>
      }
    >
      <div className="min-w-0 space-y-4 text-sm leading-6 text-content-muted [overflow-wrap:anywhere]">
        {children}
      </div>
    </DashboardDialog>
  );
}
