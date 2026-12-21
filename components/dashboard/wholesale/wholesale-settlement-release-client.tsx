"use client";

import type { WholesaleSettlementReleasePageData } from "@/lib/wholesale-settlement-releases";
import { getWholesaleRoleCapabilities } from "@/lib/wholesale-role-permissions";

import { WholesaleActionFeedbackNotice } from "./wholesale-action-feedback";
import { WholesaleSettlementReleaseSection } from "./wholesale-settlement-release-section";
import { useWholesaleSettlementReleaseActions } from "./use-wholesale-settlement-release-actions";
import { DuplicateProvider } from "./use-duplicate-checks";

export function WholesaleSettlementReleaseClient({
  initialData,
}: {
  initialData: WholesaleSettlementReleasePageData;
}) {
  const actions = useWholesaleSettlementReleaseActions(initialData.currentUserId);
  const capabilities = getWholesaleRoleCapabilities(initialData.currentRole);

  return (
    <div className="space-y-6">
      <WholesaleActionFeedbackNotice feedback={actions.feedback} />

      <DuplicateProvider data={initialData} live={capabilities.canAllocateSettlementRelease ? "receipts" : undefined}>
      <WholesaleSettlementReleaseSection
        allocations={initialData.allocations}
        canAllocate={capabilities.canAllocateSettlementRelease}
        canPublish={capabilities.canPublishSettlementRelease}
        customers={initialData.customers}
        onCancelRelease={actions.cancelRelease}
        onClearAllocations={actions.clearAllocations}
        publication={actions.publication}
        onSaveAllocations={actions.saveAllocations}
        monthlyAllocatedUsd={initialData.monthlyAllocatedUsd}
        monthlyUnallocated={initialData.monthlyUnallocated}
        orderSettlements={initialData.orderSettlements}
        orders={initialData.orders}
        pendingKey={actions.pendingKey}
        profiles={initialData.profiles}
        releases={initialData.releases}
      />
      </DuplicateProvider>
    </div>
  );
}
