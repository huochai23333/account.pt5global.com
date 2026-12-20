"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";

import type {
  BusinessVipMembershipAction,
  BusinessVipPageData,
  BusinessVipRow,
} from "@/lib/business-vip-management";
import {
  businessVipRowMatchesFilters,
  getBusinessVipSummary,
  type BusinessVipStatusFilter,
} from "./business-vip-display";
import type { BusinessVipWholesaleDialogState } from "./business-vip-wholesale-dialogs";

import { useBusinessVipMutation } from "./use-business-vip-mutation";


// 页面只协调筛选、当前弹窗和操作类型，提交的状态由专用 Hook 管理。
export function useBusinessVipViewModel(initialData: BusinessVipPageData) {
  const t = useTranslations("BusinessVip");
  const [wholesaleDialog, setDialog] = useState<BusinessVipWholesaleDialogState>(null);
  const mutation = useBusinessVipMutation(() => setDialog(null));
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState<BusinessVipStatusFilter>("all");

  const summary = useMemo(() => getBusinessVipSummary(initialData.rows), [initialData.rows]);
  const filteredRows = useMemo(
    () =>
      initialData.rows.filter((row) =>
        businessVipRowMatchesFilters({ row, searchText, statusFilter }),
      ),
    [initialData.rows, searchText, statusFilter],
  );
  function openDialog(nextDialog: BusinessVipWholesaleDialogState) {
    mutation.clearDialogFeedback();
    mutation.clearPageFeedback();
    setDialog(nextDialog);
  }

  function closeDialog() {
    if (mutation.mutationPending) return;
    mutation.clearDialogFeedback();
    setDialog(null);
  }

  function handleWholesaleAction(row: BusinessVipRow, action: BusinessVipMembershipAction) {
    void mutation.submitMutation(
      `wholesale:${action}:${row.targetId}`,
      {
        action,
        business: "wholesale",
        note: "",
        operation: "manageWholesale",
        targetId: row.targetId,
        expectedExpiresAt: row.expiresAt,
      },
      action === "open" ? t("feedback.wholesaleOpened") : t("feedback.wholesaleRenewed"),
    );
  }

  const confirmationRequired = wholesaleDialog?.kind === "wholesaleAction" &&
    mutation.isCustomerUnconfirmed(wholesaleDialog.row.targetId);

  return {
    closeDialog,
    confirmationRequired,
    dialogFeedback: mutation.dialogFeedback ?? (confirmationRequired ? mutation.unconfirmedFeedback : null),
    filteredRows,
    handleWholesaleAction,
    mutationPending: mutation.mutationPending,
    openWholesaleAction: (row: BusinessVipRow, action: BusinessVipMembershipAction) =>
      openDialog({ action, kind: "wholesaleAction", row }),
    openWholesaleRecords: (row: BusinessVipRow) => openDialog({ kind: "wholesaleRecords", row }),
    pageFeedback: mutation.pageFeedback,
    pendingActionKey: mutation.pendingActionKey,
    searchText,
    setSearchText,
    setStatusFilter,
    statusFilter,
    summary,
    wholesaleDialog,
  };
}
