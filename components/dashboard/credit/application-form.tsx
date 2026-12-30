import { useEffect, useRef, useState, type FormEvent } from "react";

import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { DashboardFilePicker } from "@/components/dashboard/dashboard-framework-primitives";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { ChoiceField, Field, Input } from "@/components/ui/form-controls";
import {
  creditAgreement,
  creditAgreementVersion,
} from "@/lib/credit-agreement";
import {
  creditLines,
  type CreditLine,
  type CreditPanelProps,
} from "@/lib/credit-types";
import { getSupabaseClient } from "@/lib/supabase";

import { useApplicationText } from "./application-copy";
import {
  acceptedTypes,
  applyForCredit,
  dateBounds,
} from "./application-evidence";
import {
  AgreementText,
  ApplicationSignature,
  type SignatureHandle,
} from "./application-signature";

export function applicationAvailability(
  data: CreditPanelProps["data"],
  line: CreditLine,
  since?: number,
) {
  if (data.lines.includes(line)) return "active";
  if (
    data.applications.some(
      (app) => app.status === "pending" && app.lines.includes(line),
    )
  )
    return "pending";
  if (line === "starter" && !data.starter_ok) return "threshold";
  if (
    since !== undefined &&
    data.applications.filter(
      (app) => app.lines.includes(line) && Date.parse(app.created_at) > since,
    ).length >= 2
  )
    return "frequency";
  return null;
}

// 提前提示已用完的申请次数，最终由数据库按提交时刻复核。
function frequencyStart() {
  const since = new Date();
  const month = since.getUTCMonth();
  since.setUTCFullYear(since.getUTCFullYear() - 1);
  if (since.getUTCMonth() !== month) since.setUTCDate(0);
  return since.getTime();
}

function ApplicantFields({
  customer,
  edited,
}: {
  customer: string;
  edited: () => void;
}) {
  const t = useApplicationText();
  const [email, setEmail] = useState("");
  const { maxBirth } = dateBounds();
  useEffect(() => {
    let open = true;
    getSupabaseClient()
      .auth.getUser()
      .then(({ data }) => {
        if (open) setEmail(data.user?.email ?? "");
      })
      .catch(() => {
        /* 可手动填写联系邮箱。 */
      });
    return () => {
      open = false;
    };
  }, []);
  return (
    <section className="grid min-w-0 gap-4">
      <h3 className="font-semibold text-content-strong">{t("ownerTitle")}</h3>
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <Field label={t("customer_name")} required>
          <Input
            name="customer_name"
            autoComplete="organization"
            defaultValue={customer}
            maxLength={250}
          />
        </Field>
        <Field label={t("business_address")} required>
          <Input name="business_address" maxLength={1000} />
        </Field>
        <Field label={t("full_name")} required>
          <Input name="full_name" autoComplete="name" maxLength={200} />
        </Field>
        <Field label={t("id_number")} required>
          <Input name="id_number" autoComplete="off" maxLength={100} />
        </Field>
        <Field label={t("birth_date")} required hint={t("age")}>
          <DatePicker name="birth_date" max={maxBirth} onValueChange={edited} />
        </Field>
        <Field label={t("ownership")} required>
          <Input
            name="ownership"
            type="number"
            min="0"
            max="100"
            step="any"
            inputMode="decimal"
          />
        </Field>
        <Field label={t("phone")} required>
          <Input name="phone" type="tel" autoComplete="tel" maxLength={60} />
        </Field>
        <Field label={t("email")} required>
          <Input
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={email}
            maxLength={254}
          />
        </Field>
        <Field className="sm:col-span-2" label={t("address")} required>
          <Input
            name="address"
            autoComplete="street-address"
            maxLength={1000}
          />
        </Field>
      </div>
      <fieldset className="grid min-w-0 gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm font-semibold text-content-strong">
          {t("relationship")}
        </legend>
        {(["owner", "founder"] as const).map((key) => (
          <ChoiceField
            key={key}
            type="radio"
            name="relationship"
            value={key}
            label={t(key)}
            required
          />
        ))}
      </fieldset>
    </section>
  );
}

export function ApplicationForm({
  data,
  run,
  busy,
  error,
  close,
}: CreditPanelProps & { close: () => void }) {
  const t = useApplicationText();
  const [identity, setIdentity] = useState<File>();
  const [address, setAddress] = useState<File>();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [since] = useState(frequencyStart);
  const lock = useRef(false);
  const signature = useRef<SignatureHandle>(null);
  const { today, minProof } = dateBounds();
  const disabled = busy || pending;
  function edited() {
    signature.current?.clear();
    setFailure(null);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (disabled || lock.current) return;
    const form = new FormData(event.currentTarget);
    lock.current = true;
    setPending(true);
    setFailure(null);
    try {
      const blob = await signature.current?.read();
      const issue = await applyForCredit(
        run,
        form,
        identity,
        address,
        blob ?? null,
        t,
      );
      if (issue) setFailure(issue);
      else close();
    } catch {
      setFailure(t("submitError"));
    } finally {
      lock.current = false;
      setPending(false);
    }
  }
  return (
    <DashboardDialog
      open
      title={t("apply")}
      description={t("applicant")}
      onOpenChange={(open) => {
        if (!open && !disabled && !lock.current) close();
      }}
    >
      <form autoComplete="off" onSubmit={submit} onChange={edited}>
        <fieldset disabled={disabled} className="grid min-w-0 gap-6">
          <fieldset className="grid min-w-0 gap-3">
            <legend className="mb-2 font-semibold text-content-strong">
              {t("lines")}
            </legend>
            <p className="text-sm leading-6 text-content-muted">
              {t("select")}
            </p>
            <div className="grid gap-2 sm:grid-cols-3">
              {creditLines.map((line) => {
                const reason = applicationAvailability(data, line, since);
                const hints = {
                  starter: "starterHint",
                  stock: "stockHint",
                  earned: "earnedHint",
                } as const;
                return (
                  <ChoiceField
                    key={line}
                    label={t(line)}
                    name="lines"
                    value={line}
                    disabled={Boolean(reason)}
                    description={t(reason ?? hints[line])}
                  />
                );
              })}
            </div>
          </fieldset>
          {creditLines.some(
            (line) => !applicationAvailability(data, line, since),
          ) && (
            <>
              <ApplicantFields customer={data.name} edited={edited} />
              <section className="grid min-w-0 gap-3">
                <h3 className="font-semibold text-content-strong">
                  {t("attachments")}
                </h3>
                <p className="text-sm leading-6 text-content-muted">
                  {t("evidenceHint")}
                </p>
                <div className="relative grid min-w-0 gap-4 sm:grid-cols-2">
                  <DashboardFilePicker
                    label={t("identity")}
                    accept={acceptedTypes}
                    disabled={disabled}
                    files={identity ? [identity] : []}
                    onFiles={(files) => setIdentity(files[0])}
                  />
                  <DashboardFilePicker
                    label={t("proof")}
                    accept={acceptedTypes}
                    disabled={disabled}
                    files={address ? [address] : []}
                    onFiles={(files) => setAddress(files[0])}
                  />
                  <Field label={t("proof_date")} required>
                    <DatePicker
                      name="proof_date"
                      min={minProof}
                      max={today}
                      onValueChange={edited}
                    />
                  </Field>
                </div>
              </section>
              <section className="grid min-w-0 gap-3">
                <AgreementText
                  text={creditAgreement}
                  version={creditAgreementVersion}
                />
                <ChoiceField required name="terms" label={t("terms")} />
                <ChoiceField required name="guarantee" label={t("guarantee")} />
              </section>
              <ApplicationSignature ref={signature} disabled={disabled} />
              {failure && (
                <FeedbackNotice tone="error">
                  {failure === t("submitError") && error ? error : failure}
                </FeedbackNotice>
              )}
              <div className="flex justify-end">
                <Button type="submit" loading={pending} disabled={disabled}>
                  {t("submit")}
                </Button>
              </div>
            </>
          )}
        </fieldset>
      </form>
    </DashboardDialog>
  );
}
