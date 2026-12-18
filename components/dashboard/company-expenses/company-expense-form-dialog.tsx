"use client";

import { useRef } from "react";
import * as FormControls from "@/components/ui/form-controls";
import { DatePicker } from "@/components/ui/date-picker";
import { Select } from "@/components/ui/select";

import {
  FormDialog,
  DashboardFormField,
  DashboardFormTextarea,
} from "@/components/dashboard/dashboard-form-dialog";
import { companyExpenseCategoryValues } from "@/lib/company-expenses";
import type {
  CompanyExpenseCategory,
  CompanyExpenseRow,
} from "@/lib/company-expenses";

import type { FeedbackTone } from "../dashboard-shared-ui";
import {
  companyExpenseCurrencyOptions,
  type CompanyExpenseFormState,
} from "./company-expenses-form";

type CompanyExpenseFormDialogProps = {
  copy: {
    amountLabel: string;
    cancel: string;
    categoryLabel: string;
    categoryOptions: Record<CompanyExpenseCategory, string>;
    createDescription: string;
    createSubmit: string;
    createTitle: string;
    currencyLabel: string;
    editDescription: string;
    editSubmit: string;
    editTitle: string;
    expenseDateLabel: string;
    expenseDateHint: string;
    expenseMonthLabel: string;
    noteLabel: string;
    notePlaceholder: string;
    payeeLabel: string;
    payeePlaceholder: string;
    titleLabel: string;
    titlePlaceholder: string;
  };
  dateError?: string;
  editingExpense: CompanyExpenseRow | null;
  feedback: { tone: FeedbackTone; message: string } | null;
  formState: CompanyExpenseFormState;
  onOpenChange: (open: boolean) => void;
  onSubmit: () => void;
  onUpdateField: <Key extends keyof CompanyExpenseFormState>(
    field: Key,
    value: CompanyExpenseFormState[Key],
  ) => void;
  open: boolean;
  pending: boolean;
};

export function CompanyExpenseFormDialog({
  copy,
  dateError,
  editingExpense,
  feedback,
  formState,
  onOpenChange,
  onSubmit,
  onUpdateField,
  open,
  pending,
}: CompanyExpenseFormDialogProps) {
  const createMode = !editingExpense;
  const dateFields = useRef<HTMLDivElement>(null);
  const currencyOptions = Array.from(
    new Set([...companyExpenseCurrencyOptions, formState.currencyCode]),
  );

  return (
    <FormDialog
      cancelLabel={copy.cancel}
      description={createMode ? copy.createDescription : copy.editDescription}
      feedback={feedback}
      onOpenChange={onOpenChange}
      onSubmit={() => {
        // 手输无效日期时，日期控件会保留上次的有效值，不能用旧值入账。
        const invalid = dateFields.current?.querySelector<HTMLInputElement>("input:invalid");
        if (invalid) return void invalid.reportValidity();
        onSubmit();
      }}
      open={open}
      pending={pending}
      submitDisabled={Boolean(dateError)}
      submitLabel={createMode ? copy.createSubmit : copy.editSubmit}
      title={createMode ? copy.createTitle : copy.editTitle}
    >
      <div className="grid gap-4 md:grid-cols-2" ref={dateFields}>
        <DashboardFormField label={copy.expenseMonthLabel} required>
          <DatePicker
            mode="month"
            onValueChange={(value) => onUpdateField("expenseMonth", value)}
            value={formState.expenseMonth}
          />
        </DashboardFormField>

        <DashboardFormField
          error={dateError}
          hint={dateError ? undefined : copy.expenseDateHint}
          label={copy.expenseDateLabel}
        >
          <DatePicker
            onValueChange={(value) => onUpdateField("expenseDate", value)}
            value={formState.expenseDate}
          />
        </DashboardFormField>
      </div>

      <DashboardFormField label={copy.titleLabel} required>
        <FormControls.Input
          onChange={(event) => onUpdateField("title", event.target.value)}
          placeholder={copy.titlePlaceholder}
          type="text"
          value={formState.title}
        />
      </DashboardFormField>

      <div className="grid gap-4 md:grid-cols-3">
        <DashboardFormField label={copy.categoryLabel} required>
          <Select
            onValueChange={(value) => onUpdateField("category", value)}
            options={companyExpenseCategoryValues.map((category) => ({
              label: copy.categoryOptions[category],
              value: category,
            }))}
            value={formState.category}
          />
        </DashboardFormField>

        <DashboardFormField label={copy.amountLabel} required>
          <FormControls.Input
            inputMode="decimal"
            min="0"
            onChange={(event) => onUpdateField("amount", event.target.value)}
            step="0.01"
            type="number"
            value={formState.amount}
          />
        </DashboardFormField>

        <DashboardFormField label={copy.currencyLabel} required>
          <Select
            onValueChange={(value) => onUpdateField("currencyCode", value)}
            options={currencyOptions.map((currencyCode) => ({
              label: currencyCode,
              value: currencyCode,
            }))}
            value={formState.currencyCode}
          />
        </DashboardFormField>
      </div>

      <DashboardFormField label={copy.payeeLabel}>
        <FormControls.Input
          onChange={(event) => onUpdateField("payee", event.target.value)}
          placeholder={copy.payeePlaceholder}
          type="text"
          value={formState.payee}
        />
      </DashboardFormField>

      <DashboardFormField label={copy.noteLabel}>
        <DashboardFormTextarea
          onChange={(event) => onUpdateField("note", event.target.value)}
          placeholder={copy.notePlaceholder}
          value={formState.note}
        />
      </DashboardFormField>
    </FormDialog>
  );
}
