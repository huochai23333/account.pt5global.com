"use client";

import { useCallback, useMemo, useState, useRef } from "react";
import { useTranslations } from "next-intl";

import { useDashboardConfirm } from "@/components/dashboard/dashboard-confirm-provider";

import { markBrowserCloudSyncActivity } from "@/lib/browser-sync-recovery";
import {
  deleteClaim,
  deleteCompanyExpense,
  getCompanyExpensesPageData,
  sortCompanyExpenses,
  type CompanyExpenseCategory,
  type CompanyExpensesPageData,
  type CompanyExpenseRow,
} from "@/lib/company-expenses";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { normalizeSearchText } from "@/lib/value-normalizers";

import type { FeedbackTone } from "../dashboard-shared-ui";
import { useWorkspaceSyncEffect } from "../workspace-session-provider";
import { getCompanyExpenseMonthValue } from "./company-expenses-display";
import { toCompanyExpenseErrorMessage } from "./company-expenses-form";
import { useCompanyExpenseEditor } from "./use-company-expense-editor";

type Feedback = { tone: FeedbackTone; message: string } | null;
type PendingAction = { id: string; type: "delete" } | null;

type CompanyExpensesViewModelCopy = {
  createSuccess: string;
  createDifferent: string;
  createUnconfirmed: string;
  deleteConfirm: (title: string) => string;
  deleteSuccess: string;
  invalidAmount: string;
  invalidMonth: string;
  dateMonthMismatch: string;
  missingAmount: string;
  missingTitle: string;
  notFoundError: string;
  permissionError: string;
  unknownError: string;
  updateSuccess: string;
};

type UseCompanyExpensesViewModelOptions = {
  copy: CompanyExpensesViewModelCopy;
  initialData: CompanyExpensesPageData;
};

export function useCompanyExpensesViewModel({
  copy,
  initialData,
}: UseCompanyExpensesViewModelOptions) {
  const confirm = useDashboardConfirm();
  const confirmT = useTranslations("DashboardFramework.confirm");
  const supabase = getBrowserSupabaseClient();
  const request = useRef(0);
  const [staff, setStaff] = useState(initialData.staff);
  const [actor, setActor] = useState(initialData.actor);
  const [claimFilters, setClaimFilters] = useState({
    type: "all",
    employee: "all",
    period: "all",
    status: "all",
  });
  const [expenses, setExpenses] = useState(initialData.expenses);
  const [hasPermission, setHasPermission] = useState(initialData.hasPermission);
  const [pageFeedback, setPageFeedback] = useState<Feedback>(null);
  const [monthFilter, setMonthFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState<
    CompanyExpenseCategory | "all"
  >("all");
  const [currencyFilter, setCurrencyFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  const applyPageData = useCallback((pageData: CompanyExpensesPageData) => {
    setHasPermission(pageData.hasPermission);
    setActor(pageData.actor);
    setStaff(pageData.staff);
    setExpenses(sortCompanyExpenses(pageData.expenses));
  }, []);

  const refreshCompanyExpenses = useCallback(
    async ({ isMounted }: { isMounted: () => boolean }) => {
      if (!supabase) {
        return;
      }

      const index = ++request.current;
      try {
        const pageData = await getCompanyExpensesPageData(supabase);

        if (!isMounted() || index !== request.current) {
          return;
        }

        applyPageData(pageData);
      } catch (error) {
        if (!isMounted() || index !== request.current) {
          return;
        }

        setPageFeedback({
          tone: "error",
          message: toCompanyExpenseErrorMessage(error, copy),
        });
      }
    },
    [applyPageData, copy, supabase],
  );

  useWorkspaceSyncEffect(refreshCompanyExpenses);

  const monthOptions = useMemo(() => {
    return Array.from(new Set(expenses.map(getCompanyExpenseMonthValue))).sort(
      (left, right) => right.localeCompare(left),
    );
  }, [expenses]);

  const currencyOptions = useMemo(() => {
    return Array.from(new Set(expenses.map((row) => row.currency_code))).sort();
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery);

    return expenses.filter((expense) => {
      const c = expense.claim;
      if (
        claimFilters.type !== "all" &&
        claimFilters.type !== (c ? "claim" : "regular")
      )
        return false;
      if (
        claimFilters.employee !== "all" &&
        claimFilters.employee !== c?.operator_user_id
      )
        return false;
      if (
        claimFilters.period !== "all" &&
        claimFilters.period !== c?.reimbursement_period_start
      )
        return false;
      if (claimFilters.status !== "all" && claimFilters.status !== c?.status)
        return false;
      const monthMatches =
        monthFilter === "all" ||
        getCompanyExpenseMonthValue(expense) === monthFilter;
      const categoryMatches =
        categoryFilter === "all" || expense.category === categoryFilter;
      const currencyMatches =
        currencyFilter === "all" || expense.currency_code === currencyFilter;
      const searchText = normalizeSearchText(
        [
          expense.title,
          expense.creator,
          c?.confirmer,
          expense.expense_date,
          expense.amount,
          expense.payee,
          expense.note,
          expense.currency_code,
          expense.category,
        ]
          .filter(Boolean)
          .join(" "),
      );
      const searchMatches =
        !normalizedQuery || searchText.includes(normalizedQuery);

      return (
        monthMatches && categoryMatches && currencyMatches && searchMatches
      );
    });
  }, [
    claimFilters,
    categoryFilter,
    currencyFilter,
    expenses,
    monthFilter,
    searchQuery,
  ]);

  const resetFilters = useCallback(() => {
    setClaimFilters({
      type: "all",
      employee: "all",
      period: "all",
      status: "all",
    });
    setCategoryFilter("all");
    setCurrencyFilter("all");
    setMonthFilter("all");
    setSearchQuery("");
  }, []);

  const editor = useCompanyExpenseEditor(supabase, copy, (saved, editing) => {
    request.current++;
    markBrowserCloudSyncActivity();
    saved.creator = staff.find((s) => s.id === saved.created_by_user_id)?.name;
    setExpenses((current) =>
      sortCompanyExpenses(
        editing
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current.filter((item) => item.id !== saved.id)],
      ),
    );
    setPageFeedback({
      tone: "success",
      message: editing ? copy.updateSuccess : copy.createSuccess,
    });
  });

  const handleDelete = useCallback(
    async (expense: CompanyExpenseRow) => {
      if (!supabase || pendingAction) {
        return;
      }

      if (
        !(await confirm({
          description: copy.deleteConfirm(expense.title),
          title: confirmT("title"),
          tone: "danger",
        }))
      ) {
        return;
      }

      setPendingAction({ id: expense.id, type: "delete" });
      setPageFeedback(null);

      try {
        if (expense.claim) await deleteClaim(supabase, expense.claim.id);
        else await deleteCompanyExpense(supabase, expense.id);
        request.current++;

        markBrowserCloudSyncActivity();
        setExpenses((current) =>
          current.filter((item) => item.id !== expense.id),
        );
        setPageFeedback({ tone: "success", message: copy.deleteSuccess });
      } catch (error) {
        setPageFeedback({
          tone: "error",
          message: toCompanyExpenseErrorMessage(error, copy),
        });
      } finally {
        setPendingAction(null);
      }
    },
    [confirm, confirmT, copy, pendingAction, supabase],
  );

  return {
    ...editor,
    actor,
    staff,
    expenses,
    claimFilters,
    setClaimFilters,
    async onClaimSaved(message: string, failed: string) {
      markBrowserCloudSyncActivity();
      const index = ++request.current;
      try {
        if (!supabase) throw new Error();
        const data = await getCompanyExpensesPageData(supabase);
        if (index === request.current) applyPageData(data);
        setPageFeedback({ tone: "success", message });
      } catch {
        setPageFeedback({ tone: "error", message: failed });
      }
    },
    categoryFilter,
    currencyFilter,
    currencyOptions,
    filteredExpenses,
    hasPermission,
    handleDelete,
    monthFilter,
    monthOptions,
    pageFeedback,
    pendingAction,
    resetFilters,
    searchQuery,
    setCategoryFilter,
    setCurrencyFilter,
    setMonthFilter,
    setSearchQuery,
  };
}
