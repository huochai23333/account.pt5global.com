"use client";

import { useState } from "react";
import { FilePenLine } from "lucide-react";
import { useLocale } from "next-intl";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  creditLines,
  type CreditApplication,
  type CreditPanelProps,
} from "@/lib/credit-types";
import { hasReviewerRole } from "./approval-common";
import { useApplicationText } from "./application-copy";
import { lineList } from "./application-evidence";
import { applicationAvailability, ApplicationForm } from "./application-form";
import { ApplicationRecord } from "./application-record";

export function ApplicationPanel(props: CreditPanelProps) {
  return <CustomerApplications key={props.data.customer_id} {...props} />;
}

function CustomerApplications(props: CreditPanelProps) {
  const { data, busy } = props;
  const t = useApplicationText();
  const locale = useLocale();
  const [selected, setSelected] = useState<string>();
  const selectedApp = data.applications.find((item) => item.id === selected);
  const canApply =
    data.role === "client" &&
    data.agreement_ready &&
    creditLines.some((line) => !applicationAvailability(data, line));
  // 组长共享签署档案，审核权限仍以当前客户归属及后台校验为准。
  const canView = data.role === "client" || hasReviewerRole(data);
  const review = (app: CreditApplication) =>
    app.status === "pending" &&
    app.can_manage &&
    data.can_manage &&
    hasReviewerRole(data);
  const format = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Shanghai",
  });
  function close() {
    setSelected(undefined);
  }

  return (
    <section className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold text-content-strong">{t("heading")}</h2>
        {canApply && (
          <Button
            type="button"
            disabled={busy}
            onClick={() => setSelected("new")}
          >
            <FilePenLine aria-hidden="true" />
            {t("apply")}
          </Button>
        )}
      </div>
      {!data.agreement_ready && canView && (
        <p className="text-sm leading-6 text-content-muted">
          {t(data.role === "client" ? "preparing" : "draft")}
        </p>
      )}
      {data.role === "client" &&
        applicationAvailability(data, "starter") === "threshold" && (
          <p className="text-sm leading-6 text-content-muted">
            {t("threshold")}
          </p>
        )}
      {!data.applications.length ? (
        <p className="text-sm text-content-muted">{t("empty")}</p>
      ) : (
        <ul className="min-w-0 divide-y divide-border-subtle">
          {data.applications.map((app) => {
            const partial =
              app.status === "approved" &&
              app.approved.length < app.lines.length;
            return (
              <li
                key={app.id}
                className="flex flex-wrap items-center justify-between gap-3 py-4"
              >
                <div className="grid min-w-0 gap-2 text-sm text-content-muted">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-content-strong">
                      {lineList(app.lines, t)}
                    </span>
                    <StatusBadge
                      tone={
                        app.status === "pending"
                          ? "warning"
                          : app.status === "rejected"
                            ? "danger"
                            : partial
                              ? "info"
                              : "success"
                      }
                    >
                      {t(partial ? "partial" : app.status)}
                    </StatusBadge>
                  </div>
                  <p className="text-xs">
                    {[
                      t("signedAt"),
                      format.format(new Date(app.created_at)),
                    ].join(" · ")}
                    {app.reviewed_at &&
                      [
                        "",
                        t("verifiedAt"),
                        format.format(new Date(app.reviewed_at)),
                      ].join(" · ")}
                  </p>
                  {partial && (
                    <p>
                      {[t("approved"), lineList(app.approved, t)].join(" · ")}
                    </p>
                  )}
                  {canView && app.store && (
                    <p className="wrap-anywhere">
                      {[t("store"), app.store].join(" · ")}
                    </p>
                  )}
                  {hasReviewerRole(data) && app.reason && (
                    <p className="wrap-anywhere">{app.reason}</p>
                  )}
                </div>
                {canView && (
                  <Button
                    type="button"
                    variant={review(app) ? "primary" : "outline"}
                    disabled={busy}
                    size="compact"
                    onClick={() => setSelected(app.id)}
                  >
                    {t(review(app) ? "review" : "view")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canApply && selected === "new" && (
        <ApplicationForm {...props} close={close} />
      )}
      {canView && selectedApp && (
        <ApplicationRecord
          key={selectedApp.id}
          {...props}
          app={selectedApp}
          review={review(selectedApp)}
          close={close}
        />
      )}
    </section>
  );
}
