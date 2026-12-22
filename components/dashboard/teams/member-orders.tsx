import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { Select } from "@/components/ui/select";
import { StatusBadge, type StatusTone } from "@/components/ui/status-badge";
import { commissionState } from "@/lib/wholesale-commission-state";
import type { TeamMemberData, TeamPerson } from "@/lib/wholesale-teams";
import type { WholesaleProfile } from "@/lib/wholesale-types";

import { WholesaleDetailGrid } from "../wholesale/wholesale-detail-grid";
import {
  formatCurrency,
  formatDateTime,
  formatOptionalCurrency,
  formatPercent,
  formatRate,
} from "../wholesale/wholesale-display";
import { buildWholesaleOrderCostRows } from "../wholesale/wholesale-order-detail-rows";
import { MemberRecords } from "./member-records";

type Props = { data: TeamMemberData; person: TeamPerson };
type Order = TeamMemberData["orders"][number];
type Commission = TeamMemberData["commissions"][number];
type CommissionStatus = ReturnType<typeof commissionState>;
const tones: Record<CommissionStatus, StatusTone> = {
  settled: "success",
  pending: "warning",
  review: "danger",
  waiting: "info",
  cancelled: "neutral",
  exempt: "neutral",
};

/** 与提成页使用同一条状态判定路径，保留待核对、待结汇和无需结算三类。 */
function useMemberCommissions({ data, person }: Props) {
  return useMemo(() => {
    const orders = new Map(data.orders.map((order) => [order.id, order]));
    const owner: WholesaleProfile = {
      user_id: person.user_id,
      name: person.name,
      role: person.role,
      status: person.status === "active" ? "active" : null,
      email: person.email,
      phone: null,
      city: null,
    };
    return data.commissions.map<MemberCommission>((commission) => ({
      ...commission,
      state: commissionState(commission, orders.get(commission.order_id), owner),
    }));
  }, [data, person]);
}

type MemberCommission = Commission & { state: CommissionStatus };

function CommissionDetails({ row }: { row: MemberCommission }) {
  const t = useTranslations("Teams.member");
  const fees = useTranslations("WholesaleBusiness.orderFees");
  const states = useTranslations("WholesaleBusiness.commissionBoards");
  const orders = useTranslations("WholesaleBusiness.ordersUi");
  const locale = useLocale();
  // 部分订单在结汇前已生成占位提成行。此时不能将占位值展示为已核算的零收入。
  const amount = (value: number) =>
    row.state === "waiting" ? states("waiting") : formatOptionalCurrency(value, "—");
  return (
    <WholesaleDetailGrid
      rows={[
        { label: orders("clientColumns.orderNumber"), value: row.order_number },
        { label: orders("compactColumns.customer"), value: row.customer_name || "—" },
        {
          label: orders("clientColumns.orderedAt"),
          value: formatDateTime(row.ordered_at, "—", locale),
        },
        { label: t("paidRmb"), value: amount(row.order_payment_rmb_amount) },
        { label: orders("detailFields.profit"), value: amount(row.gross_profit_rmb) },
        {
          label: fees(
            row.commission_basis === "service_fee"
              ? "serviceFeeCommission"
              : "grossProfitCommission",
          ),
          value: amount(row.commission_basis_amount_rmb),
        },
        { label: t("rate"), value: formatPercent(row.commission_rate, "—") },
        { label: t("commission"), value: amount(row.commission_amount_rmb) },
        { label: t("calculated"), value: formatDateTime(row.calculated_at, "—", locale) },
        { label: t("settled"), value: formatDateTime(row.settled_at, "—", locale) },
        { label: t("commissionStatus"), value: states(row.state) },
      ]}
    />
  );
}

function OrderDetails({
  order,
  person,
  commission,
  missing,
}: {
  order: Order;
  person: TeamPerson;
  commission?: MemberCommission;
  missing: string;
}) {
  const t = useTranslations("Teams.member");
  const orders = useTranslations("WholesaleBusiness.ordersUi");
  const states = useTranslations("WholesaleBusiness.commissionBoards");
  const locale = useLocale();
  const rate = order.settlement_exchange_rate;
  const costs = buildWholesaleOrderCostRows(order, (key) =>
    key === "fallbacks.afterSettlement" || key === "fallbacks.notGenerated" ? missing : orders(key),
  );
  return (
    <>
      <WholesaleDetailGrid
        rows={[
          { label: orders("compactColumns.customer"), value: order.customer_name || "—" },
          { label: orders("detailFields.salesperson"), value: person.name },
          {
            label: orders("clientColumns.orderedAt"),
            value: formatDateTime(order.ordered_at, "—", locale),
          },
          { label: orders("clientColumns.courier"), value: order.courier_company || "—" },
          { label: orders("detailFields.platform"), value: order.payment_platform || "—" },
          {
            label: orders("detailFields.payment"),
            value: formatCurrency(order.customer_payment_amount, order.customer_payment_currency),
          },
          { label: t("exchangeRate"), value: rate == null ? missing : formatRate(rate) },
          {
            label: t("paidRmb"),
            value: formatOptionalCurrency(order.customer_payment_rmb_amount, missing),
          },
          { label: orders("compactColumns.settlement"), value: orders(`statuses.${order.status}`) },
          { label: t("exchanged"), value: formatDateTime(order.settled_at, "—", locale) },
          {
            label: t("notes"),
            value: <span className="whitespace-pre-wrap">{order.notes || "—"}</span>,
          },
        ]}
      />
      <h4 className="font-bold text-content-strong">{t("costs")}</h4>
      <WholesaleDetailGrid rows={costs} />
      <h4 className="font-bold text-content-strong">{states("salesman")}</h4>
      {commission ? (
        <CommissionDetails row={commission} />
      ) : (
        <p className="text-sm text-content-muted">
          {order.status === "settled" ? t("noCommission") : states("waiting")}
        </p>
      )}
    </>
  );
}

export function MemberOrders({ data, person }: Props) {
  const t = useTranslations("Teams.member");
  const orders = useTranslations("WholesaleBusiness.ordersUi");
  const states = useTranslations("WholesaleBusiness.commissionBoards");
  const locale = useLocale();
  const [status, setStatus] = useState("");
  const commissions = useMemberCommissions({ data, person });
  const byOrder = new Map(commissions.map((row) => [row.order_id, row]));
  return (
    <MemberRecords
      records={data.orders}
      placeholder={t("searchOrders")}
      fields={(order) => [
        order.order_number,
        order.customer_name,
        order.courier_company,
        order.notes,
      ]}
      filterKey={status}
      include={(row) => !status || row.status === status}
      filters={
        <div className="min-w-0 flex-1 basis-44 sm:max-w-56">
          <Select
            aria-label={orders("compactColumns.settlement")}
            controlSize="compact"
            options={[
              { value: "", label: t("allStatuses") },
              ...["unsettled", "partial_settled", "settled"].map((value) => ({
                value,
                label: orders(`statuses.${value}`),
              })),
            ]}
            onValueChange={setStatus}
            value={status}
          />
        </div>
      }
      render={(order) => {
        // 结汇人民币合计为零时，已结汇订单也可能没有毛利率。
        const missing =
          order.status === "settled" ? orders("fallbacks.notGenerated") : states("waiting");
        return {
          title: order.order_number,
          subtitle: [order.customer_name, formatDateTime(order.ordered_at, "—", locale)]
            .filter(Boolean)
            .join(" · "),
          badges: (
            <>
              <strong className="tabular-nums">
                {formatCurrency(order.customer_payment_amount, order.customer_payment_currency)}
              </strong>
              <StatusBadge tone={order.status === "settled" ? "success" : "warning"}>
                {orders(`statuses.${order.status}`)}
              </StatusBadge>
            </>
          ),
          summary: (
            <span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-content-muted tabular-nums">
              <span>
                {orders("detailFields.smallOrderCount")} {order.small_order_count}
              </span>
              <span>
                {orders("detailFields.profit")}{" "}
                {formatOptionalCurrency(order.gross_profit, missing)}
              </span>
              <span>
                {orders("detailFields.margin")} {formatPercent(order.gross_margin, missing)}
              </span>
            </span>
          ),
          details: (
            <OrderDetails
              order={order}
              person={person}
              commission={byOrder.get(order.id)}
              missing={missing}
            />
          ),
        };
      }}
    />
  );
}

export function MemberCommissions({ data, person }: Props) {
  const t = useTranslations("Teams.member");
  const states = useTranslations("WholesaleBusiness.commissionBoards");
  const locale = useLocale();
  const [status, setStatus] = useState("");
  const commissions = useMemberCommissions({ data, person });
  return (
    <MemberRecords
      records={commissions}
      placeholder={t("searchOrders")}
      fields={(row) => [row.order_number, row.customer_name]}
      filterKey={status}
      include={(row) => !status || row.state === status}
      filters={
        <div className="min-w-0 flex-1 basis-44 sm:max-w-56">
          <Select
            aria-label={t("commissionStatus")}
            controlSize="compact"
            options={[
              { value: "", label: t("allStatuses") },
              ...Object.keys(tones).map((value) => ({ value, label: states(value) })),
            ]}
            onValueChange={setStatus}
            value={status}
          />
        </div>
      }
      render={(row) => ({
        title: row.order_number,
        subtitle: [row.customer_name, formatDateTime(row.ordered_at, "—", locale)]
          .filter(Boolean)
          .join(" · "),
        badges: (
          <>
            {row.state !== "waiting" && (
              <strong className="tabular-nums">
                {formatOptionalCurrency(row.commission_amount_rmb, "—")}
              </strong>
            )}
            <StatusBadge tone={tones[row.state]}>{states(row.state)}</StatusBadge>
          </>
        ),
        summary: (
          <span className="text-xs text-content-muted tabular-nums">
            {t("rate")} {formatPercent(row.commission_rate, "—")}
          </span>
        ),
        details: <CommissionDetails row={row} />,
      })}
    />
  );
}
