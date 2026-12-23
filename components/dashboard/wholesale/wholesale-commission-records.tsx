"use client";
import type { CommissionAction } from "@/lib/wholesale-commission-state";

import { StatusBadge } from "@/components/ui/status-badge";
import { RecordCard } from "@/components/ui/data-display";

import { ResponsiveDataView } from "@/components/ui/responsive-data-view";
import { useLocale, useTranslations } from "next-intl";
import { UiMessage } from "@/components/i18n/ui-message";
import { DashboardTableFrame } from "@/components/dashboard/dashboard-section-panel";
import { CommissionActionDialog } from "./commission-action-dialog";
import { OrderWarning } from "./wholesale-duplicate-panel";
import { commissionState } from "@/lib/wholesale-commission-state";
import type {
  WholesaleCommission,
  WholesaleCustomer,
  WholesaleOrder,
  WholesaleProfile,
} from "@/lib/wholesale";
import {
  formatCurrency,
  formatDateTime,
  formatPercent,
  getCustomerName,
  getProfileName,
} from "./wholesale-display";
import { WholesaleTd, WholesaleTh } from "./wholesale-ui";
type WholesaleCommissionRecordsProps = {
  canAdmin: boolean;
  commissions: WholesaleCommission[];
  customersById: Map<string, WholesaleCustomer>;
  onSettleCommission: (action: CommissionAction) => void;
  orderById: Map<string, WholesaleOrder>;
  pendingKey: string | null;
  profilesById: Map<string, WholesaleProfile>;
};
function getCommissionTone(status: WholesaleCommission["status"]) {
  if (status === "settled") return "success" as const;
  if (status === "cancelled") return "danger" as const;
  return "warning" as const;
}
// 桌面表格与移动卡片只负责展示已经筛选好的记录，筛选状态留在上层页面管理。
export function WholesaleCommissionRecords({
  canAdmin,
  commissions,
  customersById,
  onSettleCommission,
  orderById,
  pendingKey,
  profilesById,
}: WholesaleCommissionRecordsProps) {
  const t = useTranslations("WholesaleBusiness.orderFees");
  const locale = useLocale();
  const statusText = useTranslations("WholesaleBusiness.commissionBoards");
  return (
    <>
      <ResponsiveDataView
        desktop={
          <>
            <DashboardTableFrame>
              <table className="w-full min-w-[810px] table-fixed border-collapse text-left text-sm [overflow-wrap:anywhere] [&_td]:px-2.5 [&_th]:px-2.5">
                <colgroup>
                  <col className="w-[18%]" />
                  <col className="w-[14%]" />
                  <col className="w-[13%]" />
                  <col className="w-[15%]" />
                  <col className="w-[11%]" />
                  <col className="w-[13%]" />
                  {canAdmin && <col className="w-[16%]" />}
                </colgroup>
                <thead>
                  <tr>
                    <WholesaleTh className="whitespace-normal">
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text001" />
                    </WholesaleTh>
                    <WholesaleTh className="whitespace-normal">
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text002" />
                    </WholesaleTh>
                    <WholesaleTh className="whitespace-normal">
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text003" />
                    </WholesaleTh>
                    <WholesaleTh className="whitespace-normal">
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text004" />
                    </WholesaleTh>
                    <WholesaleTh className="whitespace-normal">
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text005" />
                    </WholesaleTh>
                    <WholesaleTh className="whitespace-normal">
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text006" />
                    </WholesaleTh>
                    {canAdmin ? (
                      <WholesaleTh className="whitespace-normal">
                        <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text007" />
                      </WholesaleTh>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {commissions.map((commission) => {
                    const order = orderById.get(commission.order_id);
                    return (
                      <tr key={commission.id}>
                        <WholesaleTd className="whitespace-normal">
                          <p className="font-semibold">{order?.order_number ?? "未找到订单"}</p>
                          <OrderWarning orderId={commission.order_id} commission />
                          <p className="mt-1 text-xs text-content-muted">
                            {formatDateTime(commission.calculated_at, "—", locale)}
                          </p>
                        </WholesaleTd>
                        <WholesaleTd className="whitespace-normal">
                          {getCustomerName(customersById, commission.customer_id)}
                        </WholesaleTd>
                        <WholesaleTd className="whitespace-normal">
                          {commission.beneficiary_user_id
                            ? getProfileName(profilesById, commission.beneficiary_user_id)
                            : statusText("missing")}
                        </WholesaleTd>
                        <WholesaleTd className="whitespace-normal">
                          <p>{formatCurrency(commission.order_payment_rmb_amount)}</p>
                          <p className="mt-1 text-xs text-content-muted">
                            {t(
                              commission.commission_basis === "service_fee"
                                ? "serviceFeeCommission"
                                : "grossProfitCommission",
                            )}
                            ：{formatCurrency(commission.commission_basis_amount_rmb)}
                          </p>
                        </WholesaleTd>
                        <WholesaleTd className="whitespace-normal">
                          <p>{formatCurrency(commission.commission_amount_rmb)}</p>
                          <p className="mt-1 text-xs text-content-muted">
                            {formatPercent(commission.commission_rate)}
                          </p>
                        </WholesaleTd>
                        <WholesaleTd className="whitespace-normal">
                          <StatusBadge tone={getCommissionTone(commission.status)}>
                            {statusText(
                              commissionState(
                                commission,
                                order,
                                profilesById.get(commission.beneficiary_user_id ?? ""),
                              ),
                            )}
                          </StatusBadge>
                        </WholesaleTd>
                        {canAdmin ? (
                          <WholesaleTd className="whitespace-normal">
                            <CommissionActionDialog
                              key={commission.id + commission.calculated_at + order?.updated_at}
                              order={order}
                              profiles={profilesById}
                              customer={getCustomerName(customersById, commission.customer_id)}
                              commission={commission}
                              onSettleCommission={onSettleCommission}
                              pendingKey={pendingKey}
                            />
                          </WholesaleTd>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </DashboardTableFrame>
          </>
        }
        mobile={
          <>
            {commissions.map((commission) => {
              const order = orderById.get(commission.order_id);
              return (
                <RecordCard key={commission.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words font-semibold text-content-strong">
                        {order?.order_number ?? "未找到订单"}
                      </p>
                      <OrderWarning orderId={commission.order_id} commission />
                      <p className="mt-1 text-xs text-content-muted">
                        {formatDateTime(commission.calculated_at, "—", locale)}
                      </p>
                      <p className="mt-1 break-words text-sm text-content-muted">
                        {getCustomerName(customersById, commission.customer_id)}
                      </p>
                    </div>
                    <StatusBadge tone={getCommissionTone(commission.status)}>
                      {statusText(
                        commissionState(
                          commission,
                          order,
                          profilesById.get(commission.beneficiary_user_id ?? ""),
                        ),
                      )}
                    </StatusBadge>
                  </div>
                  <div className="mt-3 grid gap-2 break-words text-sm text-content-muted">
                    <p>
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text009" />
                      {commission.beneficiary_user_id
                        ? getProfileName(profilesById, commission.beneficiary_user_id)
                        : statusText("missing")}
                    </p>
                    <p>
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text010" />
                      {formatCurrency(commission.order_payment_rmb_amount)}
                    </p>
                    <p>
                      {t(
                        commission.commission_basis === "service_fee"
                          ? "serviceFeeCommission"
                          : "grossProfitCommission",
                      )}
                      ：{formatCurrency(commission.commission_basis_amount_rmb)}
                    </p>
                    <p>
                      <UiMessage id="components_dashboard_wholesale_wholesale_commission_records.text012" />
                      {formatCurrency(commission.commission_amount_rmb)}（
                      {formatPercent(commission.commission_rate)}）
                    </p>
                  </div>
                  {canAdmin ? (
                    <CommissionActionDialog
                      key={commission.id + commission.calculated_at + order?.updated_at}
                      order={order}
                      profiles={profilesById}
                      customer={getCustomerName(customersById, commission.customer_id)}
                      className="mt-4"
                      commission={commission}
                      onSettleCommission={onSettleCommission}
                      pendingKey={pendingKey}
                    />
                  ) : null}
                </RecordCard>
              );
            })}
          </>
        }
      />
    </>
  );
}
