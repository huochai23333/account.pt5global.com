import Image from "next/image";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import {
  ChoiceField,
  Field,
  Input,
  Textarea,
} from "@/components/ui/form-controls";
import { Surface } from "@/components/ui/surface";
import {
  creditLines,
  type CreditApplication,
  type CreditPanelProps,
} from "@/lib/credit-types";
import { CreditValue, useCreditAction } from "./approval-common";
import { useApplicationText } from "./application-copy";
import {
  downloadEvidence,
  evidenceBlob,
  evidenceFields,
  fileTypes,
  lineList,
  readEvidence,
  type Evidence,
  type EvidenceFile,
} from "./application-evidence";
import { AgreementText } from "./application-signature";

type RecordProps = CreditPanelProps & {
  app: CreditApplication;
  review: boolean;
  close: () => void;
};

function useArchive(id: string) {
  const [archive, setArchive] = useState<{ doc: Evidence; image: string }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let image = "";
    async function fetchRecord() {
      try {
        const doc = await readEvidence(id, "view");
        if (!active) return;
        const signature = await evidenceBlob(doc, "signature");
        if (!active) return;
        image = URL.createObjectURL(signature);
        setArchive({ doc, image });
      } catch {
        if (active) setFailed(true);
      }
    }
    const timer = window.setTimeout(fetchRecord, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (image) URL.revokeObjectURL(image);
    };
  }, [id]);
  return { archive, failed };
}

function OriginalDownloads({ app }: { app: CreditApplication }) {
  const [downloading, setDownloading] = useState<EvidenceFile | "agreement">();
  const [failed, setFailed] = useState(false);
  const t = useApplicationText();
  async function download(key: EvidenceFile | "agreement") {
    setDownloading(key);
    setFailed(false);
    try {
      await downloadEvidence(app, key, t);
    } catch {
      setFailed(true);
    } finally {
      setDownloading(undefined);
    }
  }
  return (
    <section className="grid gap-3">
      <h3 className="text-sm font-semibold text-content-strong">
        {t("original")}
      </h3>
      <div className="flex flex-wrap gap-2">
        {fileTypes.map((key) => (
          <Button
            key={key}
            type="button"
            variant="outline"
            disabled={!!downloading}
            loading={downloading === key}
            size="compact"
            wrap
            onClick={() => download(key)}
          >
            <Download aria-hidden="true" />
            {t(key === "address" ? "proof" : key)}
          </Button>
        ))}
        <Button
          type="button"
          variant="secondary"
          disabled={!!downloading}
          loading={downloading === "agreement"}
          size="compact"
          wrap
          onClick={() => download("agreement")}
        >
          <Download aria-hidden="true" />
          {t("download")}
        </Button>
      </div>
      {failed && <FeedbackNotice tone="error">{t("readError")}</FeedbackNotice>}
    </section>
  );
}

export function ApplicationRecord(props: RecordProps) {
  const { data, app, review, close } = props;
  const t = useApplicationText();
  const { archive, failed } = useArchive(app.id);
  const action = useCreditAction(props, close);
  const [approved, setApproved] = useState(
    app.lines.filter((line) => line !== "starter" || data.starter_ok),
  );
  const [store, setStore] = useState("");
  const [reason, setReason] = useState("");
  const [decline, setDecline] = useState(false);
  const needsStore = approved.includes("starter");
  const valid =
    decline ||
    (approved.length > 0 && (!needsStore || (data.starter_ok && store.trim())));

  function submit() {
    if (!review || !archive || !valid) return;
    return action.submit("review_application", {
      id: app.id,
      approved: decline ? [] : approved,
      store: !decline && needsStore ? store.trim() : "",
      reason: reason.trim(),
    });
  }
  return (
    <DashboardDialog
      open
      title={t(review ? "review" : "view")}
      description={[data.name, lineList(app.lines, t)].join(" · ")}
      onOpenChange={action.onOpenChange}
    >
      {failed ? (
        <FeedbackNotice tone="error">{t("readError")}</FeedbackNotice>
      ) : !archive ? (
        <p role="status" className="text-sm text-content-muted">
          {t("loading")}
        </p>
      ) : (
        <div className="grid min-w-0 gap-6">
          <Surface variant="inset" padding="compact">
            <dl className="grid min-w-0 gap-4 sm:grid-cols-2">
              {evidenceFields(archive.doc, app, t).map(([label, value]) => (
                <CreditValue key={label} label={label} value={value} />
              ))}
            </dl>
            <Image
              unoptimized
              src={archive.image}
              width={960}
              height={280}
              className="mt-4 h-auto w-full max-w-xs rounded-record-card"
              alt={t("signature")}
            />
          </Surface>
          <OriginalDownloads app={app} />
          <AgreementText
            text={archive.doc.agreement}
            version={archive.doc.version}
          />
          {review && (
            <div className="grid min-w-0 gap-4">
              {!decline && (
                <fieldset className="grid min-w-0 gap-3">
                  <legend className="mb-3 font-semibold text-content-strong">
                    {t("approveLines")}
                  </legend>
                  <div className="grid gap-2 sm:grid-cols-3">
                    {creditLines
                      .filter((line) => app.lines.includes(line))
                      .map((line) => {
                        const unavailable =
                          line === "starter" && !data.starter_ok;
                        return (
                          <ChoiceField
                            key={line}
                            label={t(line)}
                            value={line}
                            name="approved"
                            description={
                              unavailable ? t("threshold") : undefined
                            }
                            checked={approved.includes(line)}
                            disabled={action.disabled || unavailable}
                            onChange={(event) =>
                              setApproved(
                                event.target.checked
                                  ? [...approved, line]
                                  : approved.filter((key) => key !== line),
                              )
                            }
                          />
                        );
                      })}
                  </div>
                  {needsStore && (
                    <Field label={t("store")} hint={t("storeHint")} required>
                      <Input
                        value={store}
                        disabled={action.disabled}
                        maxLength={200}
                        onChange={(event) => setStore(event.target.value)}
                      />
                    </Field>
                  )}
                </fieldset>
              )}
              <Field label={t("reason")}>
                <Textarea
                  value={reason}
                  disabled={action.disabled}
                  maxLength={500}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
              {action.message && (
                <FeedbackNotice tone="error">{action.message}</FeedbackNotice>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant={decline ? "outline" : "danger"}
                  disabled={action.disabled}
                  onClick={() => setDecline(!decline)}
                  wrap
                >
                  {t(decline ? "back" : "decline")}
                </Button>
                <Button
                  type="button"
                  variant={decline ? "danger" : "primary"}
                  wrap
                  disabled={action.disabled || !valid}
                  loading={!!action.pending}
                  onClick={submit}
                >
                  {t(decline ? "confirmDecline" : "decide")}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </DashboardDialog>
  );
}
