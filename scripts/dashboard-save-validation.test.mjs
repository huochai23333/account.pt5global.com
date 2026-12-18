import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { validateDatePickers } from "../components/ui/date-picker-validation.ts";
import { getBeijingDateString } from "../lib/exchange-rate-display.ts";

// 表单只需要两个纯格式函数，测试不初始化数据库客户端。
const alias = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "@/lib/exchange-rates") {
      return { shortCircuit: true, url: new URL("../lib/exchange-rate-display.ts", import.meta.url).href };
    }
    return next(specifier, context);
  },
});
const { createExchangeRateFormState, parseExchangeRateForm } = await import(
  "../components/dashboard/exchange-rates/exchange-rate-form.ts"
);
alias.deregister();

const copy = {
  dialogs: { dailyExchangeRateLabel: "rate" },
  validation: {
    foreignCurrency: "foreign", todayOnly: "today", olderQuote: "older",
    targetCurrencyRequired: "target", quotedAtRequired: "time",
  },
};
const today = getBeijingDateString();
const draft = createExchangeRateFormState({
  originalCurrency: " usd ", dailyExchangeRate: "7.2345", quotedAt: `${today}T00:00:00`,
});
const editing = { rate_date: today, original_currency: "USD", provider_updated_at: `${today}T00:00:00+08:00` };

test("manual rates default to CNY and require an explicit publication time", () => {
  const defaults = createExchangeRateFormState();
  assert.equal(defaults.targetCurrency, "CNY");
  assert.equal(defaults.quotedAt, today + "T");
  assert.equal(parseExchangeRateForm({ ...draft, quotedAt: defaults.quotedAt }, copy).message, "time");
  for (const row of [undefined, editing]) {
    const parsed = parseExchangeRateForm(draft, copy, row);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.payload.originalCurrency, "USD");
    assert.equal(parsed.payload.dailyExchangeRate, 7.2345);
  }
});

test("reject unsupported pairs, invalid dates and stale edits before submission", () => {
  for (const [patch, row, message] of [
    [{ originalCurrency: "CNY" }, undefined, "foreign"],
    [{ originalCurrency: "US1" }, undefined, "foreign"],
    [{ targetCurrency: "EUR" }, undefined, "target"],
    [{ quotedAt: "2020-02-30T00:00" }, undefined, "time"],
    [{ quotedAt: today + "T24:00" }, undefined, "time"],
    [{ originalCurrency: "EUR" }, editing, "today"],
    [{}, { ...editing, rate_date: "2020-01-01" }, "today"],
    [{}, { ...editing, provider_updated_at: today + "T00:00:01+08:00" }, "older"],
  ]) {
    assert.deepEqual(parseExchangeRateForm({ ...draft, ...patch }, copy, row), { ok: false, message });
  }
});

test("a dialog focuses its invalid date instead of sending the last accepted date", () => {
  const events = [];
  const input = { focus: () => events.push("focus"), reportValidity: () => events.push("invalid") };
  const dialog = { querySelector: () => input };
  assert.equal(validateDatePickers(dialog), false);
  assert.deepEqual(events, ["focus", "invalid"]);
  assert.equal(validateDatePickers({ querySelector: () => null }), true);
});
