"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { ArrowLeft, Boxes, ChartNoAxesCombined, RefreshCw, WalletCards } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FeedbackNotice } from "@/components/ui/feedback-notice";
import { Input } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  creditLines,
  type CreditCustomer,
  type CreditData,
  type CreditPanelProps,
} from "@/lib/credit-types";
import { getSupabaseClient } from "@/lib/supabase";
import { WholesalePageShell, WholesalePanel } from "../wholesale/wholesale-ui";
import { ApplicationPanel } from "./application-panel";
import { ApprovalPanel } from "./approval-panel";
import { InvoicePanel } from "./invoice-panel";
import { hasReviewerRole } from "./approval-common";
import { Management } from "./credit-management";
import { CreditDirectory } from "./credit-directory";
import { creditText } from "./credit-copy";
import { creditChanged, useCreditAccount } from "./use-credit-account";

const panels = {
  usedOrders: UsedOrders,
  applications: ApplicationPanel,
  draws: ApprovalPanel,
  invoices: InvoicePanel,
  manage: Management,
};
type Panel = keyof typeof panels;

export function CreditDashboard({ admin = false }: { admin?: boolean }) {
  const { t } = creditText(useLocale());
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<CreditCustomer[]>();
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState("");
  const [reload, setReload] = useState(0);
  const [sequence, setSequence] = useState(0);
  const selected = rows?.find((item) => item.id === chosen) ?? rows?.[0];
  const customerId = admin ? chosen : selected?.id;
  const account = useCreditAccount(customerId || null);
  const { data, busy, error, saved } = account;
  useEffect(() => {
    const update = () => setSequence((value) => value + 1);
    window.addEventListener(creditChanged, update);
    return () => window.removeEventListener(creditChanged, update);
  }, []);
  useEffect(() => {
    if (admin) return;
    let ignore = false;
    const timer = window.setTimeout(
      async () => {
        try {
          const result = await getSupabaseClient().rpc("credit_customers", {
            p_search: search.trim(),
            p_limit: 100,
          });
          if (ignore) return;
          if (result.error || !Array.isArray(result.data)) throw new Error();
          const list: CreditCustomer[] = result.data;
          setRows(list);
          setChosen((id) => (list.some((row) => row.id === id) ? id : (list[0]?.id ?? "")));
          setFailed(false);
        } catch {
          if (!ignore) {
            setRows([]);
            setFailed(true);
          }
        }
      },
      search ? 250 : 0,
    );
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [admin, search, reload, sequence]);

  function refresh() {
    setReload((value) => value + 1);
    void account.refresh();
  }

  return (
    <WholesalePageShell
      title={t("title")}
      actions={
        <Button type="button" variant="outline" disabled={busy} onClick={refresh}>
          <RefreshCw aria-hidden="true" />
          {t("refresh")}
        </Button>
      }
    >
      {admin && <CreditDirectory active={!chosen} reload={reload + sequence} onSelect={setChosen} />}
      {admin && chosen && (
        <div>
          <Button type="button" disabled={busy} variant="outline" onClick={() => setChosen("")}>
            <ArrowLeft aria-hidden="true" />
            {t("back")}
          </Button>
        </div>
      )}
      {!admin && (search || (selected && (selected.role !== "client" || (rows?.length ?? 0) > 1))) && (
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Input
            aria-label={t("search")}
            type="search"
            value={search}
            placeholder={t("search")}
            disabled={busy}
            onChange={(event) => setSearch(event.target.value)}
          />
          {rows?.length ? (
            <Select
              aria-label={t("customer")}
              value={selected?.id}
              disabled={busy}
              onValueChange={setChosen}
              options={rows.map((row) => ({
                value: row.id,
                label: [
                  row.name,
                  row.pending ? t("pending") + " " + row.pending : "",
                  row.unpaid ? t("outstanding") + " " + row.unpaid : "",
                ]
                  .filter(Boolean)
                  .join(" · "),
              }))}
            />
          ) : null}
        </div>
      )}
      {failed || (error && !!customerId) ? (
        <FeedbackNotice tone="error">{failed ? t("failed") : error}</FeedbackNotice>
      ) : null}
      {data && !failed ? (
        <Account
          key={data.customer_id}
          data={data}
          run={account.run}
          busy={busy}
          error={error}
          saved={saved}
        />
      ) : !failed && (!admin || chosen) && (!error || !customerId) ? (
        <WholesalePanel>
          <p role="status">{rows && !customerId ? t("empty") : t("loading")}</p>
        </WholesalePanel>
      ) : null}
    </WholesalePageShell>
  );
}

function UsedOrders(props: CreditPanelProps) {
  const { t } = creditText(useLocale());
  return (
    <section className="grid gap-3">
      <h2 className="font-semibold text-content-strong">{t("usedOrders")}</h2>
      <ApprovalPanel {...props} approvedOnly />
    </section>
  );
}

function Account(props: CreditPanelProps & { saved: boolean }) {
  const { data, busy } = props;
  const { t, money, restrictions } = creditText(useLocale());
  const [active, setActive] = useState<Panel | null>(null);
  const counts = {
    usedOrders: data.draws.filter((d) => d.status === "approved").length,
    applications: data.applications.filter((a) => a.status === "pending").length,
    draws: data.draws.filter((d) => d.status === "pending").length,
    invoices: data.invoices.filter((i) => i.status !== "paid").length,
    manage: 0,
  };
  const links = (Object.keys(panels) as Panel[]).filter(
    (name) =>
      (name !== "usedOrders" || data.role === "client") &&
      (name !== "applications" || data.role !== "salesman") &&
      (name !== "manage" || hasReviewerRole(data)),
  );
  const initial =
    data.role === "client" && (data.lines.length || counts.usedOrders)
      ? "usedOrders"
      : data.applications.some((a) => a.can_manage)
        ? "applications"
        : data.draws.some((d) => d.can_manage)
          ? "draws"
          : data.invoices.some((i) => i.can_review)
            ? "invoices"
            : data.role === "salesman"
              ? "draws"
              : "applications";
  const current = active && links.includes(active) ? active : initial;
  const PanelView = panels[current];
  const message = restrictions(data);
  return (
    <>
      <WholesalePanel title={data.name}>
        <div className="grid min-w-0 gap-4">
          {message && (
            <FeedbackNotice tone="info" density="compact">
              {message}
            </FeedbackNotice>
          )}
          <Overview data={data} />
          {data.role === "client" && data.lines.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm leading-6 text-content-muted">
              <p>{t("applyHint")}</p>
              <Link
                className="font-semibold text-primary underline underline-offset-4"
                href="/client/wholesale/orders"
              >
                {t("orders")}
              </Link>
              <Link
                className="font-semibold text-primary underline underline-offset-4"
                href="/client/wholesale/inventory-orders"
              >
                {t("inventoryOrders")}
              </Link>
            </div>
          )}
        </div>
      </WholesalePanel>
      <WholesalePanel>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {links.map((name) => (
            <Button
              key={name}
              type="button"
              size="compact"
              disabled={busy}
              aria-pressed={current === name}
              variant={current === name ? "primary" : "outline"}
              onClick={() => setActive(name)}
            >
              {t(name)}
              {counts[name] > 0 && <span className="tabular-nums">{counts[name]}</span>}
            </Button>
          ))}
          {props.saved && !props.error && (
            <span role="status" className="text-xs text-status-success">
              {t("saved")}
            </span>
          )}
        </div>
        {current === "applications" &&
          data.starter_order &&
          data.applications.some((a) => a.status === "pending" && a.lines.includes("starter")) && (
            <FeedbackNotice className="mb-4" tone="info" density="compact">
              {[
                t("qualifies"),
                t(data.starter_order.kind),
                data.starter_order.number,
                money(data.starter_order.usd),
              ].join(" · ")}
            </FeedbackNotice>
          )}
        <PanelView {...props} />
      </WholesalePanel>
    </>
  );
}

function Overview({ data }: { data: CreditData }) {
  const { money, t } = creditText(useLocale());
  const icons = { starter: WalletCards, stock: Boxes, earned: ChartNoAxesCombined };
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-3">
      {creditLines.map((line) => {
        const Icon = icons[line];
        const open = data.lines.includes(line);
        return (
          <section
            key={line}
            className="grid min-w-0 content-start gap-3 rounded-2xl border border-border-subtle bg-surface-inset p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-content-strong">
                <Icon aria-hidden="true" className="size-4 text-primary" />
                {t(line)}
              </h3>
              <StatusBadge tone={open ? "success" : "neutral"}>
                {t(open ? "open" : "inactive")}
              </StatusBadge>
            </div>
            <p className="text-xl font-semibold text-content-strong tabular-nums [overflow-wrap:anywhere]">
              {line === "stock" ? (
                t("perOrder")
              ) : (
                <>
                  <span className="me-2 text-xs font-normal text-content-muted">{t("available")}</span>
                  {money(data.available[line])}
                </>
              )}
            </p>
            {line === "stock" && (
              <p className="text-xs leading-5 text-content-muted">{t("stockRule")}</p>
            )}
            <dl className="grid gap-1.5 text-xs leading-5 text-content-muted">
              {line !== "stock" && (
                <div className="flex flex-wrap justify-between gap-1">
                  <dt>{t("limit")}</dt>
                  <dd>{money(data.limits[line])}</dd>
                </div>
              )}
              <div className="flex flex-wrap justify-between gap-1">
                <dt>{t("used")}</dt>
                <dd>{money(data.used[line])}</dd>
              </div>
            </dl>
          </section>
        );
      })}
    </div>
  );
}
