import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createEmptyCompanyExpenseForm,
  hasExpenseDateMismatch,
  toCompanyExpenseInput,
  updateExpenseField,
} from "../components/dashboard/company-expenses/company-expenses-form.ts";

const copy = { dateMonthMismatch: "date mismatch" };
const draft = {
  ...createEmptyCompanyExpenseForm(),
  expenseMonth: "2026-01",
  title: "Office",
  amount: "0.01",
};

test("a paid date sets the month across years without changing the amount", () => {
  const form = updateExpenseField(draft, "expenseDate", "2025-12-31");
  const input = toCompanyExpenseInput(form, copy);
  assert.equal(input.expenseMonth, "2025-12");
  assert.equal(input.expenseDate, "2025-12-31");
  assert.equal(input.amount, 0.01);
  assert.equal(draft.expenseMonth, "2026-01");
});

test("changing only the month preserves the paid date and blocks a mismatched write", () => {
  const original = { ...draft, expenseDate: "2026-01-31" };
  const form = updateExpenseField(original, "expenseMonth", "2026-02");
  assert.equal(form.expenseDate, original.expenseDate);
  assert.equal(hasExpenseDateMismatch(form), true);
  assert.throws(() => toCompanyExpenseInput(form, copy), /date mismatch/);
  const fixed = updateExpenseField(form, "expenseDate", "2026-02-28");
  assert.equal(hasExpenseDateMismatch(fixed), false);
  assert.equal(toCompanyExpenseInput(fixed, copy).expenseMonth, "2026-02");
});

test("clearing an optional date keeps the selected month", () => {
  const form = updateExpenseField({ ...draft, expenseDate: "2025-12-31" }, "expenseDate", "");
  assert.deepEqual(toCompanyExpenseInput(form, copy), { ...draft, amount: 0.01 });
});
