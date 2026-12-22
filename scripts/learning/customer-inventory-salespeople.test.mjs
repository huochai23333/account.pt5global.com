import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import * as utils from "../../components/dashboard/customer-inventory/customer-inventory-dialog-utils.ts";
import { inventorySalesSelection } from "../../lib/customer-inventory-salespeople.ts";

const account = (user_id, role, status = "active") => ({
  user_id, role, status, name: user_id, email: null,
});
const profiles = [
  account("admin", "administrator"), account("finance", "finance"), account("customer", "client"),
  account("retired", "salesman", "disabled"), account("unknown", "salesman", null),
  account("one", "salesman"), account("two", "salesman"),
];

test("inventory order creation uses only an active salesperson, never the first arbitrary account", () => {
  for (const operator of ["admin", "finance", "retired", null]) {
    const { options, value } = inventorySalesSelection(profiles, operator);
    assert.deepEqual(options.map((item) => item.value), ["one", "two"]);
    assert.equal(value, null);
  }
  assert.equal(inventorySalesSelection(profiles, "two").value, "two");
  assert.equal(inventorySalesSelection(profiles, "admin", "two").value, "two");
});

test("editing preserves the original choice and never silently replaces a former salesperson", () => {
  assert.equal(inventorySalesSelection(profiles, "two").value, "two");
  const before = structuredClone(profiles);
  for (const legacy of ["admin", "retired", "missing"]) {
    const unavailable = inventorySalesSelection(profiles, legacy);
    assert.equal(unavailable.value, null);
    assert.equal(unavailable.preferredAvailable, false);
    assert.equal(inventorySalesSelection(profiles, legacy, "one").value, "one");
  }
  assert.deepEqual(profiles, before);
});

test("a salesperson promoted to team lead remains selectable until suspended", () => {
  const lead = account("lead", "manager");
  const selection = inventorySalesSelection([...profiles, lead], lead.user_id);
  assert.equal(selection.value, lead.user_id);
  assert.equal(selection.preferredAvailable, true);
  assert.equal(inventorySalesSelection([{ ...lead, status: "suspended" }], lead.user_id).value, null);
});

test("an empty directory or stale selection cannot supply an invalid id", () => {
  assert.deepEqual(inventorySalesSelection([], "admin"), {
    options: [], value: null, preferredAvailable: false,
  });
  for (const choice of ["retired", "admin", "", "unknown", "missing"]) {
    assert.equal(inventorySalesSelection(profiles, "two", choice).value, null);
  }
});

// 运行实际弹窗的选项、按钮和提交逻辑，隔离 React 宿主与数据库。
const dialogCode = ts.transpileModule(readFileSync(new URL(
  "../../components/dashboard/customer-inventory/customer-inventory-order-dialogs.tsx", import.meta.url,
), "utf8"), {
  fileName: "order-dialogs.tsx",
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText;

function orderDialog(kind, original) {
  const exports = {}, state = [], calls = [];
  let fields, index;
  function element(type, props) {
    if (props.name === "customerId") fields.customer = props;
    if (props.type === "submit") fields.save = props;
    if (type === "form") fields.submit = () => props.onSubmit({ preventDefault() {} });
  }
  const modules = {
    react: { useState() {
      const slot = index++;
      return [state[slot], (value) => { state[slot] = value; }];
    } },
    "react/jsx-runtime": { jsx: element, jsxs: element },
    "next-intl": { useTranslations: () => (key) => key },
    "@/lib/customer-inventory-salespeople": { inventorySalesSelection },
    "./customer-inventory-dialog-utils": utils,
  };
  vm.runInNewContext(dialogCode, {
    exports, require: (name) => modules[name] ?? {},
    FormData: class extends FormData {
      constructor() {
        super();
        this.set("items", '[{"product_name":"test","quantity":1}]');
        this.set("customerId", "untrusted");
      }
    },
  });
  return {
    calls,
    render(ids) {
      fields = {};
      index = 0;
      exports.CustomerInventoryOrderDialogs({
        data: { customers: ids.map((id) => ({ id, unique_name: id })), profiles,
          currentUserId: "one", currencyOptions: ["USD"], items: [] },
        dialog: { kind, order: { id: "order", customer_id: original, sales_user_id: "one" } },
        runAction: async (key, message, perform) => perform({
          rpc(name, payload) { calls.push([name, payload.p_customer_id]); return { data: {} }; },
        }),
      });
      return fields;
    },
  };
}

test("inventory creation requires an explicit customer even with a single option", () => {
  const dialog = orderDialog("create");
  for (const ids of [[], ["first"], ["first", "second"]]) {
    const form = dialog.render(ids);
    assert.equal(form.customer.value, null);
    assert.equal(form.save.disabled, true);
    form.submit();
  }
  assert.deepEqual(dialog.calls, []);
  dialog.render(["first", "second"]).customer.onValueChange("second");
  const selected = dialog.render(["first", "second"]);
  assert.equal(selected.customer.value, "second");
  assert.equal(selected.save.disabled, false);
  selected.submit();
  assert.deepEqual(dialog.calls, [["create_customer_inventory_order", "second"]]);
});

test("inventory edits preserve the original customer and never silently switch after list changes", () => {
  const dialog = orderDialog("edit", "second");
  const original = dialog.render(["first", "second"]);
  assert.equal(original.customer.value, "second");
  original.submit();
  const missing = dialog.render(["first"]);
  assert.equal(missing.customer.value, null);
  assert.equal(missing.save.disabled, true);
  missing.submit();
  missing.customer.onValueChange("first");
  dialog.render(["first"]).submit();
  const stale = dialog.render(["second"]);
  assert.equal(stale.customer.value, null);
  stale.submit();
  assert.deepEqual(dialog.calls, [
    ["update_customer_inventory_order", "second"],
    ["update_customer_inventory_order", "first"],
  ]);
});
