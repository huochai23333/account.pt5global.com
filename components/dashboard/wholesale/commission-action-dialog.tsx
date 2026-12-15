"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { DashboardDialog } from "@/components/dashboard/dashboard-dialog";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { commissionState, type CommissionAction } from "@/lib/wholesale-commission-state";
import type { WholesaleCommission, WholesaleProfile, WholesaleOrder } from "@/lib/wholesale";
import { formatCurrency, formatPercent, getProfileName } from "./wholesale-display";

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
  const [request, setRequest] = useState("");
  const [sales, setSales] = useState("");
  const owner = profiles.get(commission.beneficiary_user_id ?? "");
  const assign =
    commission.status === "pending" &&
    order &&
    !order.sales_user_id &&
    !commission.beneficiary_user_id;
  if (!order || (!assign && commissionState(commission, order, owner) !== "pending")) return null;
  const title = assign ? t("assign") : t("confirmTitle");
  return (
    <>
      <Button
        className={className}
        size="compact"
        type="button"
        variant="primary"
        disabled={!!pendingKey}
        onClick={() => {
          setRequest(crypto.randomUUID());
          setSales("");
        }}
      >
        {assign ? t("assign") : t("confirm")}
      </Button>
      {request && (
        <DashboardDialog
          open
          title={title}
          onOpenChange={(v) => {
            if (!v) setRequest("");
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
                onValueChange={setSales}
                options={[
                  { label: t("choose"), value: "" },
                  ...Array.from(profiles.values())
                    .filter((p) => p.role === "salesman" && p.status === "active")
                    .map((p) => ({
                      label: p.name || p.email || p.user_id,
                      value: p.user_id,
                    })),
                ]}
              />
            </div>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setRequest("")}>
              {t("back")}
            </Button>
            <Button
              type="button"
              disabled={!!pendingKey || (!!assign && !sales)}
              onClick={() => {
                setRequest("");
                onSettleCommission(
                  assign
                    ? { kind: "assign", order, salesperson: sales }
                    : { kind: "settle", commission, request },
                );
              }}
            >
              {assign ? t("assign") : t("confirm")}
            </Button>
          </div>
        </DashboardDialog>
      )}
    </>
  );
}
