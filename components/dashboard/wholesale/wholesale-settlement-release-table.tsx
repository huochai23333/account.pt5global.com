"use client";

import { StatusBadge } from "@/components/ui/status-badge";
import { DashboardTableFrame } from "@/components/dashboard/dashboard-section-panel";
import { UiMessage } from "@/components/i18n/ui-message";
import { CircleDollarSign, LoaderCircle, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type {
  WholesaleCustomer,
  WholesaleOrder,
  WholesaleProfile,
} from "@/lib/wholesale";
import type {
  WholesaleSettlementRelease,
  WholesaleSettlementReleaseAllocation,
} from "@/lib/wholesale-settlement-releases";
import {
  formatCurrency,
  formatDate,
  getProfileName,
} from "./wholesale-display";
import { ReleaseWarning } from "./wholesale-duplicate-panel";
import {
  formatSettlementReleaseHandledAt,
  getActiveSettlementReleaseAllocations,
  getSettlementReleaseAllocatedAmount,
  getSettlementReleaseLatestActorId,
  getSettlementReleaseRemainingAmount,
  getSettlementReleaseStatusTone,
} from "./wholesale-settlement-release-display";
import { WholesaleTd, WholesaleTh } from "./wholesale-ui";

const cell =
  "min-w-0 whitespace-normal px-3 py-3 [overflow-wrap:anywhere] max-xl:border-b-0";

type WholesaleSettlementReleaseTableProps = {
  allocationsByReleaseId: Map<string, WholesaleSettlementReleaseAllocation[]>;
  canAllocate: boolean;
  canPublish: boolean;
  customersById: Map<string, WholesaleCustomer>;
  onCancelRelease: (releaseId: string) => Promise<boolean>;
  onOpenAllocation: (
    release: WholesaleSettlementRelease,
    adjust: boolean,
  ) => void;
  ordersById: Map<string, WholesaleOrder>;
  pendingKey: string | null;
  profilesById: Map<string, WholesaleProfile>;
  releases: WholesaleSettlementRelease[];
  salesRepByRelease: Map<string, string>;
};

export function WholesaleSettlementReleaseTable({
  allocationsByReleaseId,
  canAllocate,
  canPublish,
  customersById,
  onCancelRelease,
  onOpenAllocation,
  ordersById,
  pendingKey,
  profilesById,
  releases,
  salesRepByRelease,
}: WholesaleSettlementReleaseTableProps) {
  const uiText = useTranslations(
    "UiText.components_dashboard_wholesale_wholesale_settlement_release_table",
  );

  return (
    <DashboardTableFrame innerClassName="xl:max-h-[72vh] xl:overflow-auto xl:overscroll-contain">
      {/* 保持同一套记录和操作，桌面按五列排布，窄屏改为两列并让操作独占一行。 */}
      <table
        data-wholesale-table
        className="block w-full table-fixed border-collapse text-left text-sm xl:table"
      >
        <colgroup className="max-xl:hidden">
          <col className="w-[24%]" />
          <col className="w-[19%]" />
          <col className="w-[16%]" />
          <col className="w-[20%]" />
          <col className="w-[21%]" />
        </colgroup>
        <thead className="max-xl:sr-only">
          <tr>
            {(
              ["text001", "text004", "text005", "text006", "text009"] as const
            ).map((key) => (
              <WholesaleTh
                className="whitespace-normal px-3 tracking-wide"
                key={key}
              >
                {uiText(key)}
              </WholesaleTh>
            ))}
          </tr>
        </thead>
        <tbody className="block xl:table-row-group">
          {releases.map((release) => {
            const allAllocations = allocationsByReleaseId.get(release.id) ?? [];
            const activeAllocations = getActiveSettlementReleaseAllocations(
              release.id,
              allocationsByReleaseId,
            );
            const cancelPending =
              pendingKey === `settlement-release:cancel:${release.id}`;
            const allocationPending =
              pendingKey === `settlement-release:allocate:${release.id}` ||
              pendingKey === `settlement-release:clear:${release.id}`;
            const allocatedAmount = getSettlementReleaseAllocatedAmount(
              release.id,
              allocationsByReleaseId,
            );
            const remainingAmount = getSettlementReleaseRemainingAmount(
              release,
              allocationsByReleaseId,
            );
            const officialCustomer = release.allocation_customer_id
              ? customersById.get(release.allocation_customer_id)
              : null;
            const salesRep = salesRepByRelease.get(release.id);

            return (
              <tr
                className="grid grid-cols-2 border-b border-border-subtle last:border-0 hover:bg-surface-inset xl:table-row"
                data-testid={`wholesale-settlement-release-row-${release.id}`}
                key={release.id}
              >
                <WholesaleTd className={cell}>
                  <div className="space-y-1 whitespace-normal">
                    <p className="font-semibold [overflow-wrap:anywhere]">
                      {officialCustomer?.unique_name ?? release.customer_name}
                    </p>
                    {salesRep && (
                      <p className="text-xs text-content-muted">
                        {uiText(release.allocation_customer_id || release.customer_id
                          ? "salesRep" : "salesRepByName", { name: salesRep })}
                      </p>
                    )}
                    <ReleaseWarning releaseId={release.id} />
                    {officialCustomer &&
                    officialCustomer.unique_name !== release.customer_name ? (
                      <p className="text-xs text-content-muted [overflow-wrap:anywhere]">
                        {uiText("publishedAs", {
                          customerName: release.customer_name,
                        })}
                      </p>
                    ) : null}
                    <p className="font-semibold tabular-nums">
                      {formatCurrency(
                        release.release_amount,
                        release.release_currency,
                      )}
                    </p>
                    <p className="text-xs text-content-muted">
                      {uiText("text003")} ·{" "}
                      <span data-slot="received-on">
                        {formatDate(release.received_on)}
                      </span>
                    </p>
                    {release.note && (
                      <p className="text-xs text-content-muted">
                        {uiText("text008")} · {release.note}
                      </p>
                    )}
                  </div>
                </WholesaleTd>
                <WholesaleTd className={cell}>
                  <StatusBadge
                    tone={getSettlementReleaseStatusTone(release.status)}
                  >
                    {uiText(`status.${release.status}`)}
                  </StatusBadge>
                  {release.status !== "cancelled" && (
                    <>
                      <p className="mt-1 tabular-nums">
                        {uiText("allocatedAmount", {
                          amount: formatCurrency(
                            allocatedAmount,
                            release.release_currency,
                          ),
                        })}
                      </p>
                      <p className="mt-1 text-xs text-content-muted">
                        {uiText("remainingAmount", {
                          amount: formatCurrency(
                            remainingAmount,
                            release.release_currency,
                          ),
                        })}
                      </p>
                    </>
                  )}
                </WholesaleTd>
                <WholesaleTd className={cell}>
                  <p className="mb-1 text-xs text-content-muted xl:hidden">
                    {uiText("text005")}
                  </p>
                  <AllocationOrderSummary
                    activeAllocations={activeAllocations}
                    emptyLabel={uiText("notAllocated")}
                    moreOrdersLabel={(count) => uiText("moreOrders", { count })}
                    ordersById={ordersById}
                    removedOrderLabel={uiText("removedOrder")}
                  />
                </WholesaleTd>
                <WholesaleTd className={cell}>
                  <p className="mb-1 text-xs text-content-muted xl:hidden">
                    {uiText("text006")}
                  </p>
                  <p>
                    {getProfileName(profilesById, release.published_by_user_id)}
                  </p>
                  <p className="mt-1 text-xs text-content-muted">
                    {uiText("latestActor", {
                      actor: getProfileName(
                        profilesById,
                        getSettlementReleaseLatestActorId(allAllocations),
                      ),
                    })}
                  </p>
                  <p className="mt-1 text-xs text-content-muted">
                    <span className="sr-only">{uiText("text007")}</span>
                    <span data-slot="last-handled">
                      {formatSettlementReleaseHandledAt(
                        release,
                        allAllocations,
                        uiText("awaiting"),
                      )}
                    </span>
                  </p>
                </WholesaleTd>
                <WholesaleTd className={`${cell} col-span-full max-xl:pt-0`}>
                  <div className="flex flex-wrap gap-2">
                    {canAllocate && release.status !== "cancelled" ? (
                      <Button
                        disabled={allocationPending}
                        onClick={() =>
                          onOpenAllocation(
                            release,
                            release.status === "allocated",
                          )
                        }
                        size="compact"
                        type="button"
                        variant="primary"
                        wrap
                      >
                        {allocationPending ? (
                          <LoaderCircle className="size-3.5 animate-spin" />
                        ) : (
                          <CircleDollarSign className="size-3.5" />
                        )}
                        <AllocationActionLabel status={release.status} />
                      </Button>
                    ) : null}
                    {canAllocate && release.status === "partially_allocated" ? (
                      <Button
                        disabled={allocationPending}
                        onClick={() => onOpenAllocation(release, true)}
                        size="compact"
                        type="button"
                        variant="outline"
                        wrap
                      >
                        {uiText("text014")}
                      </Button>
                    ) : null}
                    {canPublish && release.status === "pending" ? (
                      <Button
                        disabled={cancelPending}
                        onClick={() => void onCancelRelease(release.id)}
                        size="compact"
                        type="button"
                        variant="danger"
                        wrap
                      >
                        {cancelPending ? (
                          <LoaderCircle className="size-3.5 animate-spin" />
                        ) : (
                          <XCircle className="size-3.5" />
                        )}
                        <UiMessage id="components_dashboard_wholesale_wholesale_settlement_release_table.text011" />
                      </Button>
                    ) : null}
                  </div>
                </WholesaleTd>
              </tr>
            );
          })}
        </tbody>
      </table>
    </DashboardTableFrame>
  );
}

function AllocationOrderSummary({
  activeAllocations,
  emptyLabel,
  moreOrdersLabel,
  ordersById,
  removedOrderLabel,
}: {
  activeAllocations: WholesaleSettlementReleaseAllocation[];
  emptyLabel: string;
  moreOrdersLabel: (count: number) => string;
  ordersById: Map<string, WholesaleOrder>;
  removedOrderLabel: string;
}) {
  if (activeAllocations.length === 0) {
    return <span className="text-content-muted">{emptyLabel}</span>;
  }

  const orderNumbers = activeAllocations.map(
    (allocation) =>
      ordersById.get(allocation.order_id)?.order_number ?? removedOrderLabel,
  );

  return (
    <div className="space-y-1">
      {orderNumbers.slice(0, 2).map((orderNumber) => (
        <p className="break-words [overflow-wrap:anywhere]" key={orderNumber}>
          {orderNumber}
        </p>
      ))}
      {orderNumbers.length > 2 ? (
        <p className="text-xs text-content-muted">
          {moreOrdersLabel(orderNumbers.length - 2)}
        </p>
      ) : null}
    </div>
  );
}

function AllocationActionLabel({
  status,
}: {
  status: WholesaleSettlementRelease["status"];
}) {
  if (status === "allocated") {
    return (
      <UiMessage id="components_dashboard_wholesale_wholesale_settlement_release_table.text014" />
    );
  }
  if (status === "partially_allocated") {
    return (
      <UiMessage id="components_dashboard_wholesale_wholesale_settlement_release_table.text013" />
    );
  }
  return (
    <UiMessage id="components_dashboard_wholesale_wholesale_settlement_release_table.text010" />
  );
}
