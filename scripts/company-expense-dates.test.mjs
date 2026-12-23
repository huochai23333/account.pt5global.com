import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { createElement } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import * as display from "../components/dashboard/company-expenses/company-expenses-display.ts";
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

// Exercise the actual card, including the call site that previously truncated the timestamp.
// Only presentation wrappers and translations are substituted.
function loadExpenseComponent(section) {
  const fileName = `company-expenses-${section}.tsx`;
  const source = new URL(`../components/dashboard/company-expenses/${fileName}`, import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(source, "utf8"), {
    fileName,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const wrap = ({ children }) => children;
  const modules = {
    "react/jsx-runtime": jsxRuntime,
    "next-intl": { useTranslations: () => (key) => key },
    "lucide-react": { CalendarDays: () => null, Edit3: () => null, Trash2: () => null, WalletCards: () => null },
    "@/components/dashboard/dashboard-paged-records": { DashboardPagedRecords: ({ items, children }) => children(items) },
    "@/components/ui/button": { Button: wrap },
    "@/components/ui/data-display": {
      MetaGrid: wrap, RecordCard: wrap,
      MetaItem: ({ label, children }) => createElement("div", null, label, "=", children),
      MetricGrid: wrap,
      MetricCard: ({ label, value }) => createElement("div", null, label, "=", value),
    },
    "../dashboard-section-panel": { DashboardListSection: wrap },
    "../dashboard-shared-ui": {},
    "./company-expenses-display": display,
  };
  const exports = {};
  runInNewContext(outputText, { exports, require: (name) => {
    assert.ok(Object.hasOwn(modules, name), name);
    return modules[name];
  } });
  return exports;
}

const { CompanyExpensesListSection: List } = loadExpenseComponent("list");
const { CompanyExpensesSummarySection: Summary } = loadExpenseComponent("summary");

test("未指定期间只显示待报销，选择期间后按币种汇总且排除未报销金额", () => {
  const regular = { currency_code: "CNY", amount: 2.22 };
  const rows = [
    regular,
    { currency_code: "USD", amount: 5 },
    { currency_code: "CNY", amount: 1.11, claim: { status: "reimbursed" } },
    { currency_code: "CNY", amount: 4.44, claim: { status: "unreimbursed" } },
  ];
  const render = (expenses, hasDateRange) => renderToStaticMarkup(
    createElement(Summary, { locale: "zh-CN", expenses, hasDateRange }),
  );
  assert.equal(render(rows, false), "<div>unreimbursed=¥4.44</div>");
  assert.equal(render([regular], false), "");
  assert.equal(render([], true), "");
  const selected = render(rows, true);
  assert.match(selected, /total=¥3\.33</);
  assert.match(selected, /total=US\$5\.00</);
  assert.match(selected, /unreimbursed=¥4\.44</);
});

function renderExpense(locale, claim) {
  return renderToStaticMarkup(createElement(List, {
    locale, copy: { updatedAt: "updated", paidAt: "spent", categoryOptions: { other: "other" } },
    expenses: [{
      id: "fixture", category: "other", currency_code: "CNY", amount: 0.01, claim,
      expense_month: "2026-12-01", expense_date: "2026-12-20",
      updated_at: "2026-12-20T17:18:00.000+00:00",
    }],
  }));
}

for (const zone of ["Asia/Shanghai", "UTC", "America/Los_Angeles", "Pacific/Kiritimati"]) {
  test(`expense and claim dates follow Beijing time from ${zone}`, (t) => {
    const previous = process.env.TZ;
    t.after(() => {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    });
    process.env.TZ = zone;
    assert.equal(new Intl.DateTimeFormat().resolvedOptions().timeZone, zone);
    const regular = renderExpense("zh-CN");
    assert.match(regular, /spent=2026年12月20日</);
    assert.match(regular, /updated=2026年12月21日 01:18</);
    const claim = renderExpense("en-US", { status: "reimbursed", reimbursed_at: "2026-12-20T16:01:00Z" });
    assert.match(claim, /spent=Dec 20, 2026</);
    assert.match(claim, /paidAt=Dec 21, 2026, 12:01\sAM</);
    assert.match(claim, /updated=Dec 21, 2026, 1:18\sAM</);
    assert.equal(createEmptyCompanyExpenseForm(new Date("2026-12-31T15:59:59Z")).expenseMonth, "2026-12");
    assert.equal(createEmptyCompanyExpenseForm(new Date("2026-12-31T16:00:00Z")).expenseMonth, "2027-01");
  });
}
