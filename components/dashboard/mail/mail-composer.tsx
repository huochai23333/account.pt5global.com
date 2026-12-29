"use client";

import { Bot, CircleAlert, CloudCheck, LoaderCircle, Save, Send, Signature } from "lucide-react";
import { useTranslations } from "next-intl";

import { DashboardFilePicker } from "@/components/dashboard/dashboard-framework-primitives";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";

import type { MailAutoSaveStatus } from "./mail-draft-autosave";
import type { ComposerState } from "./use-mail-workspace";

function DraftAutoSaveStatus({ status }: { status: MailAutoSaveStatus }) {
  const t = useTranslations("MailWorkspace.draftAutoSave");
  if (status === "idle") return null;
  const warning = status !== "pending" && status !== "saving" && status !== "saved";
  return (
    <p
      className={cn(
        "mt-2 flex items-start gap-1.5 px-1 text-xs leading-5",
        warning ? "text-status-warning" : "text-content-muted",
      )}
      data-state={status}
      data-testid="mail-draft-autosave"
      role="status"
    >
      {status === "saving" ? (
        <LoaderCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0 animate-spin motion-reduce:animate-none" />
      ) : status === "saved" ? (
        <CloudCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      ) : warning ? (
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      ) : null}
      {t(status)}
    </p>
  );
}

export function MailComposer(props: {
  value: ComposerState;
  busy: string | null;
  canSuggest: boolean;
  /** 发信资格以服务端返回的当前用户 senderProfileReady 为准。 */
  canSend: boolean;
  pendingSend: boolean;
  onSaveDraft?: () => void;
  canSaveDraft?: boolean;
  autoSaveStatus?: MailAutoSaveStatus;
  unavailableAttachmentIds?: string[];
  draftLocked?: boolean;
  savedSignature: string | null;
  senderSettingsLabel: string;
  aiDraft: string;
  onChange: (value: ComposerState) => void;
  onFiles: (files: File[]) => void;
  onSend: () => void;
  onSuggest: () => void;
}) {
  const t = useTranslations("MailWorkspace");
  // 只检查仍在编辑器中的附件。移除过期项后，同名的新附件使用新的编号。
  const unavailable = new Set(props.unavailableAttachmentIds);
  const hasExpired = props.value.attachmentIds.some((id) => unavailable.has(id));
  const locked = Boolean(props.draftLocked);
  const checking = locked && props.pendingSend;
  const set = (key: keyof ComposerState, value: string) =>
    props.onChange({ ...props.value, [key]: value });
  const removeAttachment = (id: string) => props.onChange({
    ...props.value,
    attachments: props.value.attachments.filter((item) => item.id !== id),
    attachmentIds: props.value.attachmentIds.filter((item) => item !== id),
  });
  return (
    <section className="min-w-0 border-t border-border-subtle p-3 sm:p-4" data-testid="mail-composer">
      {checking && props.busy === null ? (
        <p className="mb-3 text-sm leading-5 text-status-warning" role="status">
          {t("draftReadOnly")}
        </p>
      ) : null}
      <Field label={t("recipient")}>
        <Input
          disabled={locked}
          onChange={(event) => set("to", event.target.value)}
          placeholder={t("recipientPlaceholder")}
          value={props.value.to}
        />
      </Field>
      <details className="mt-3 text-sm text-content-muted">
        <summary className="cursor-pointer font-semibold">
          {t("addBcc")}
          {props.onSaveDraft && props.value.bcc.trim() ? (
            <span className="ml-2 text-xs font-medium text-primary">{t("draftBccSet")}</span>
          ) : null}
        </summary>
        <Field className="mt-2" label={t("addBcc")} labelHidden>
          <Input
            disabled={locked}
            onChange={(event) => set("bcc", event.target.value)}
            placeholder={t("bccPlaceholder")}
            value={props.value.bcc}
          />
        </Field>
      </details>
      <Field className="mt-3" label={t("subject")}>
        <Input
          disabled={locked || props.value.mode === "reply"}
          onChange={(event) => set("subject", event.target.value)}
          value={props.value.subject}
        />
      </Field>
      <Field className="mt-3" label={t("body")}>
        <Textarea
          className="min-h-40"
          disabled={locked}
          onChange={(event) => set("body", event.target.value)}
          value={props.value.body}
        />
      </Field>
      {/* 签名由服务端发送时追加。预览只展示纯文本，不写进草稿或正文。 */}
      {props.savedSignature ? (
        <figure className="mt-3 min-w-0 rounded-surface-inset bg-surface-inset px-3 py-2.5 sm:px-4">
          <figcaption className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-content-muted">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Signature aria-hidden="true" className="size-4" />
              {t("signaturePreview")}
            </span>
            <span>{t("signatureAuto")}</span>
          </figcaption>
          <p
            className="mt-1.5 max-h-60 overflow-y-auto text-sm leading-6 whitespace-pre-wrap text-content-strong [overflow-wrap:anywhere]"
            data-testid="mail-signature-preview"
          >
            {props.savedSignature}
          </p>
        </figure>
      ) : props.canSend ? (
        <p
          className="mt-2 px-1 text-xs leading-5 text-content-muted"
          data-testid={props.savedSignature === null ? "mail-signature-unavailable" : "mail-signature-empty"}
        >
          {props.savedSignature === null
            ? t("signatureUnavailable")
            : t("signatureEmpty", { settings: props.senderSettingsLabel })}
        </p>
      ) : null}
      {hasExpired && !locked ? (
        <p
          className="mt-3 text-sm leading-5 text-status-danger"
          data-testid="mail-draft-attachment-expired"
          role="alert"
        >
          {t("draftAttachmentExpired")}
        </p>
      ) : null}
      {props.value.attachments.length > 0 ? (
        <ul className="mt-3 space-y-1 text-xs text-content-muted">
          {props.value.attachments.map((item) => (
            <li className="flex items-center gap-2" key={item.id}>
              <span className="min-w-0 break-all">
                {item.name} · {unavailable.has(item.id)
                  ? <span className="font-semibold text-status-danger">{t("draftExpired")}</span>
                  : t("attachmentUploaded")}
              </span>
              <Button
                type="button"
                variant="link"
                size="compact"
                aria-label={t("removeAttachmentNamed", { name: item.name })}
                disabled={locked || props.busy !== null || props.pendingSend}
                onClick={() => removeAttachment(item.id)}
              >
                {t("removeAttachment")}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="relative mt-4 flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <DashboardFilePicker
          disabled={locked || props.busy !== null || !props.canSend}
          label={t("addAttachment")}
          multiple
          onFiles={props.onFiles}
        />
        {props.canSuggest ? (
          <Button
            disabled={locked || props.busy !== null}
            onClick={props.onSuggest}
            type="button"
            variant="outline"
          >
            {props.busy === "ai-reply" ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Bot className="size-4" />
            )}
            {t("suggestReply")}
          </Button>
        ) : null}
        {props.onSaveDraft ? (
          <Button
            className="sm:ml-auto"
            data-testid="mail-save-draft"
            disabled={locked || props.busy !== null || props.pendingSend || props.canSaveDraft === false}
            loading={props.busy === "draft-save"}
            onClick={props.onSaveDraft}
            type="button"
            variant="outline"
          >
            <Save aria-hidden="true" className="size-4" />
            {t("saveDraft")}
          </Button>
        ) : null}
        <Button
          className={props.onSaveDraft ? undefined : "sm:ml-auto"}
          disabled={
            props.busy !== null ||
            (!checking && (locked || hasExpired || !props.canSend)) ||
            (!props.pendingSend &&
              (!props.value.to.trim() ||
                !props.value.subject.trim() ||
                !props.value.body.trim()))
          }
          onClick={props.onSend}
          type="button"
        >
          {props.busy === "send" ? (
            <LoaderCircle className="size-4 animate-spin" />
          ) : (
            <Send className="size-4" />
          )}
          {props.busy === "send"
            ? t("confirmingSend")
            : props.pendingSend
              ? t("continueCheckingSend")
              : t("sendMail")}
        </Button>
      </div>
      {/* 发送任务待确认时只显示发送进度，避免把草稿保存误认为已发出。 */}
      {props.autoSaveStatus && !props.pendingSend && props.busy !== "send" ? (
        <DraftAutoSaveStatus status={props.autoSaveStatus} />
      ) : null}
      {!props.canSend && !checking ? (
        <p
          className="mt-3 text-xs leading-5 text-content-muted"
          data-testid="mail-sender-unavailable"
        >
          {t("senderUnavailable")}
        </p>
      ) : null}
      {props.aiDraft ? (
        <p className="mt-3 text-xs leading-5 text-content-muted">{t("editableSuggestion")}</p>
      ) : null}
    </section>
  );
}
