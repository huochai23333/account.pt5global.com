"use client";
import { useLayoutEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { ChoiceField } from "@/components/ui/form-controls";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { commissionState, type CommissionAction } from "@/lib/wholesale-commission-state";
import { isWholesaleSalesRole } from "@/lib/sales-staff-roles";
import {
  checkDuplicates,
  type CheckCommission,
  type CheckOrder,
  type DuplicateReport,
} from "@/lib/wholesale-duplicate-checks";
import type { WholesaleCommission, WholesaleProfile, WholesaleOrder } from "@/lib/wholesale";
import { formatCurrency, formatPercent, getProfileName } from "./wholesale-display";
import { useDuplicateChecks } from "./use-duplicate-checks";
import { OrderWarning } from "./wholesale-duplicate-panel";

// 首屏为完整账目，确认前只重读核对列。只比较两边共有的业务字段，不依赖列或分页顺序。
function entryKey(order: CheckOrder, row: CheckCommission) {
  return JSON.stringify([
    order.id, order.order_number, order.customer_id, order.order_month, order.sales_user_id,
    order.status, order.customer_payment_currency, order.customer_payment_amount,
    order.small_order_count, order.product_purchase_amount, order.packing_fee,
    order.international_shipping_fee, order.other_fee, order.referral_commission_fee,
    row.id, row.order_id, row.status, row.beneficiary_user_id, row.commission_amount_rmb,
    row.commission_basis, row.commission_basis_amount_rmb, row.commission_rate, row.calculated_at,
  ]);
}

function groupKey(report: DuplicateReport, id: string) {
  const group = report.commissions.find(({ items }) =>
    items.some(({ commission }) => commission.id === id),
  );
  return group ? JSON.stringify(group.items.map(({ order, commission }) => entryKey(order, commission)).sort()) : "";
}

export function CommissionActionDialog({
  commission,
  order,
  customer,
  profiles,
  pendingKey,
  onSettleCommission,
  className,
}: {
  commission: WholesaleCommission;
  order?: WholesaleOrder;
  customer: string;
  profiles: Map<string, WholesaleProfile>;
  pendingKey: string | null;
  onSettleCommission: (action: CommissionAction) => void;
  className?: string;
}) {
  const t = useTranslations("WholesaleBusiness.commissionBoards");
  const duplicateText = useTranslations("DuplicateChecks.commissionForm");
  const { report, refresh } = useDuplicateChecks();
  const [request, setRequest] = useState("");
  const [sales, setSales] = useState("");
  const [reviewed, setReviewed] = useState("");
  const [checking, setChecking] = useState(false);
  const [issue, setIssue] = useState<"changed" | "unavailable" | null>(null);
  const active = useRef<{ request: string; busy: boolean } | null>(null);
  useLayoutEffect(() => () => { active.current = null; }, []);
  const owner = profiles.get(commission.beneficiary_user_id ?? "");
  const assign =
    commission.status === "pending" &&
    order &&
    !order.sales_user_id &&
    !commission.beneficiary_user_id;
  if (!order || (!assign && commissionState(commission, order, owner) !== "pending")) return null;
  const title = assign ? t("assign") : t("confirmTitle");
  const reviewKey = request && groupKey(report, commission.id);
  const locked = !!pendingKey || checking || issue === "changed";
  const awaitingSelection = locked || (!!assign && !sales);
  const disabled = awaitingSelection || (!!reviewKey && reviewed !== reviewKey);
  function close() {
    active.current = null;
    setRequest("");
    setChecking(false);
    setIssue(null);
  }

  async function confirm() {
    const ticket = active.current;
    if (!order || !ticket || ticket.request !== request || ticket.busy || disabled) return;
    ticket.busy = true;
    setChecking(true);
    setIssue(null);
    try {
      const latest = await refresh();
      // 关闭、重新打开、切换记录后，旧查询即使成功也没有提交权。
      if (active.current !== ticket) return;
      if (!latest?.commissions) {
        setIssue("unavailable");
        return;
      }
      const currentOrder = latest.orders.find((item) => item.id === order.id);
      const currentRow = latest.commissions.find((item) => item.id === commission.id);
      if (!currentOrder || !currentRow || entryKey(currentOrder, currentRow) !== entryKey(order, commission)) {
        setIssue("changed");
        return;
      }
      const latestKey = groupKey(checkDuplicates(latest), commission.id);
      if (latestKey !== reviewKey) {
        // 新增或变化的关联记录由最新报告展示，必须重新勾选，不能沿用旧确认。
        setReviewed("");
        if (!latestKey) setIssue("changed");
        return;
      }
    } catch {
      if (active.current === ticket) setIssue("unavailable");
      return;
    } finally {
      if (active.current === ticket) {
        ticket.busy = false;
        setChecking(false);
      }
    }
    close();
    onSettleCommission(assign
      ? { kind: "assign", order, salesperson: sales }
      : { kind: "settle", commission, request });
  }

  return (
    <>
      <Button
        className={className}
        size="compact"
        wrap
        type="button"
        variant="primary"
        disabled={!!pendingKey}
        onClick={() => {
          const id = crypto.randomUUID();
          active.current = { request: id, busy: false };
          setRequest(id);
          setSales("");
          setReviewed("");
        }}
      >
        {assign ? t("assign") : t("confirm")}
      </Button>
      {request && (
        <DashboardDialog
          open
          title={title}
          onOpenChange={(v) => {
            if (!v) close();
          }}
          description={
            assign
              ? t("assignPrompt")
              : t("confirmBody", {
                  order: order.order_number,
                  customer,
                  owner: getProfileName(profiles, commission.beneficiary_user_id),
                  base: formatCurrency(commission.commission_basis_amount_rmb),
                  rate: formatPercent(commission.commission_rate),
                  amount: formatCurrency(commission.commission_amount_rmb),
                })
          }
        >
          {assign && (
            <div className="space-y-3">
              <p>
                {order.order_number} · {customer} ·{" "}
                {formatCurrency(commission.commission_amount_rmb)}
              </p>
              <Select
                aria-label={t("choose")}
                value={sales}
                disabled={locked}
                onValueChange={(value) => {
                  setSales(value);
                  setReviewed("");
                }}
                options={[
                  { label: t("choose"), value: "" },
                  ...Array.from(profiles.values())
                    .filter((p) => isWholesaleSalesRole(p.role) && p.status === "active")
                    .map((p) => ({
                      label: p.name || p.email || p.user_id,
                      value: p.user_id,
                    })),
                ]}
              />
            </div>
          )}
          {reviewKey && (
            <div className="mt-4 space-y-3">
              <OrderWarning orderId={order.id} detail commission />
              <ChoiceField
                label={duplicateText("reviewed")}
                disabled={awaitingSelection}
                checked={reviewed === reviewKey}
                onChange={(event) => setReviewed(event.target.checked ? reviewKey : "")}
              />
            </div>
          )}
          {issue && <p role="alert" className="mt-3 text-sm text-status-danger">{duplicateText(issue)}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              {t("back")}
            </Button>
            <Button
              type="button"
              disabled={disabled}
              loading={checking}
              onClick={confirm}
            >
              {checking ? duplicateText("checking") : assign ? t("assign") : t("confirm")}
            </Button>
          </div>
        </DashboardDialog>
      )}
    </>
  );
}
