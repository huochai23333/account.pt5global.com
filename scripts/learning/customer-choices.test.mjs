import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { inventorySalesSelection } from "../../lib/customer-inventory-salespeople.ts";
import { getCustomerChoices } from "../../lib/wholesale-customer-choices.ts";
import { blockedReferralChildren } from "../../lib/wholesale-referral-rules.ts";
import { canManageEveryWholesaleOrder } from "../../lib/wholesale-role-permissions.ts";

const profiles = [
  ["one", "client"], ["two", "client", "disabled"], ["staff", "administrator"],
  ["rep", "salesman"], ["lead", "manager"], ["past", "salesman", "disabled"],
].map(([user_id, role, status = "active"]) => ({ user_id, role, status, name: user_id }));
const customers = [...profiles.map(({ user_id }) => user_id), "missing", "manual"].map((id) => ({
  id: "c-" + id, unique_name: "Shop " + id,
  registered_user_id: id === "manual" ? null : id,
  customer_kind: ["manual", "staff"].includes(id) ? "sales_created" : "registered_account",
}));
const profilesById = new Map(profiles.map((row) => [row.user_id, row]));
const customersById = new Map(customers.map((row) => [row.id, row]));
const registered = ["c-one", "c-two"];
const wholesale = [...registered, "c-manual"];

// 执行组件本身，记录传给控件的 props。保留 hook 状态以便从原有记录进入编辑。
function mount(file, props, mocks = {}, exportName) {
  const folder = file === "credit-order" ? "credit"
    : file.startsWith("customer-inventory") ? "customer-inventory" : "wholesale";
  const url = new URL("../../components/dashboard/" + folder + "/" + file + ".tsx", import.meta.url);
  const { outputText } = ts.transpileModule(readFileSync(url, "utf8"), {
    fileName: file + ".tsx",
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const exports = {}, state = [], elements = [];
  let index;
  function jsx(type, props) {
    if (typeof type === "function") return type(props);
    elements.push({ type, props });
    return props;
  }
  const imports = new Proxy({
    useTranslations: () => (key, values) => values?.name ?? key,
    useEffect() {}, useMemo: (factory) => factory(), useCallback: (fn) => fn,
    useRef: (current) => ({ current }),
    useState(initial) {
      const slot = index++;
      if (!(slot in state)) state[slot] = typeof initial === "function" ? initial() : initial;
      return [state[slot], (value) => {
        state[slot] = typeof value === "function" ? value(state[slot]) : value;
      }];
    },
    ...mocks,
  }, { get: (target, key) => target[key] ?? key });
  const modules = {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    "@/lib/wholesale-customer-choices": { getCustomerChoices },
    "@/lib/customer-inventory-salespeople": { inventorySalesSelection },
    "@/lib/wholesale-referral-rules": { blockedReferralChildren },
  };
  vm.runInNewContext(outputText, { exports, require: (name) => modules[name] ?? imports });
  const Component = exportName ? exports[exportName] : Object.values(exports)[0];
  function render() {
    index = 0;
    elements.length = 0;
    Component(props);
  }
  render();
  return {
    render,
    count: (type) => elements.filter((node) => node.type === type).length,
    get(type, key, value) {
      const matches = elements.filter((node) =>
        (!type || node.type === type) && (!key || node.props[key] === value));
      assert.equal(matches.length, 1, [file, type, key, value].join(" "));
      return matches[0].props;
    },
  };
}

test("only customers can apply from wholesale orders, staff use read-only summaries, operators see neither", () => {
  for (const currentRole of ["client", "administrator", "finance", "manager", "salesman", "operator", null]) {
    const section = mount("wholesale-orders-section", {
      customers, customersById, profilesById, currentRole, salesAccounts: [],
      canManageEveryOrder: canManageEveryWholesaleOrder(currentRole),
    }, {
      useWholesaleOrderFilters: () => ({ filters: {} }), useDuplicateChecks: () => ({}),
      useWholesaleOrderPage: () => ({}), useWholesaleOrderViewData: () => ({}),
      useWholesaleOrderListHandlers: () => ({}),
    });
    const { renderCredit } = section.get("WholesaleOrdersListSection").renderProps;
    if (!currentRole || currentRole === "operator") {
      assert.equal(renderCredit, undefined);
      continue;
    }
    for (const status of ["unsettled", "partial_settled", "settled"]) {
      const props = renderCredit({
        id: "order-1", customer_id: "c-one", customer_payment_amount: 84.6,
        customer_payment_currency: "EUR", status,
      });
      assert.deepEqual({ ...props }, {
        kind: "wholesale", orderId: "order-1", customerId: "c-one", total: 84.6,
        currency: "EUR", client: currentRole === "client", closed: status !== "unsettled",
      });
    }
  }
});

test("inventory orders use the original order total and lock financial actions throughout credit use", () => {
  const order = {
    id: "order-2", customer_id: "c-two", purchase_amount: 93.12, currency: "USD",
    payment_status: "awaiting_payment", financial_locked: false, remaining_amount: 42,
  };
  for (const state of [null, "loading", "pending", "approved", "repaid", "repaid-full"]) {
    const render = (name, source = order) => mount("customer-inventory-order-card-parts", { client: true, order: source }, {
      formatInventoryMoney: String, getPaymentStatusTone: () => "warning",
      useCreditOrderState(kind, id, amount) {
        assert.equal(kind, "inventory");
        assert.equal(id, order.id);
        assert.equal(amount, order.purchase_amount);
        return state;
      },
    }, name);
    const summary = render("InventoryOrderAmountSummary");
    assert.deepEqual({ ...summary.get("CreditOrder") }, {
      kind: "inventory", orderId: "order-2", customerId: "c-two", total: 93.12,
      currency: "USD", client: true, closed: false,
    });
    const actions = render("InventoryOrderActions");
    assert.equal(actions.count("Button"), state === null ? 4 : state === "repaid" ? 2 : 1);
    if (state === "repaid") {
      assert.equal(actions.get("Button", "variant", "outline").children.at(-1), "orders.pay");
    }
    assert.equal(render("InventoryOrderActions", { ...order, financial_locked: true }).count("Button"), 1);
    assert.equal(render("InventoryOrderAmountSummary", { ...order, payment_status: "cancelled" }).count("CreditOrder"), 0);
    assert.equal(render("InventoryOrderAmountSummary", { ...order, payment_status: "paid" }).get("CreditOrder").closed, true);
    const expected = { pending: "credit_pending", approved: "credit_active", "repaid-full": "paid" };
    assert.equal(render("InventoryOrderPaymentStatus").get("StatusBadge").children, expected[state] ?? "awaiting_payment");
  }
});

test("desktop and mobile order views bind each credit summary to its own order", () => {
  const orders = ["first", "second"].map((id) => ({ id, customer_id: "c-one", status: "unsettled" }));
  const formats = {
    getCustomerName: String, getProfileName: String, getClientOrderContactName: String,
    formatCurrency: String, formatDateTime: String, formatNumber: String, formatDate: String,
    formatOptionalCurrency: String, formatPercent: String, getMotionStaggerDelay: () => 0,
  };
  for (const [view, client] of [
    ["client-wholesale-orders-table", true],
    ["wholesale-orders-compact-table", false],
    ["wholesale-orders-table", false],
    ["wholesale-orders-mobile-list", true],
    ["wholesale-orders-mobile-list", false],
  ]) {
    const rendered = [];
    mount(view, {
      orders, customersById, profilesById, canViewInternalFields: !client,
      orderSettlementsByOrderId: new Map(), orderListAttachmentsByOrderId: new Map(),
      canManageOrderListAttachments: () => false, canMarkOrderSettled: () => false,
      getOrderEditAction: () => null, renderOrderCell: () => null,
      renderCredit: (order) => rendered.push(order.id),
    }, formats);
    assert.deepEqual(rendered, ["first", "second"], view);
  }
  for (const currentRole of ["client", "salesman"]) {
    const rendered = [];
    const section = mount("customer-inventory-orders-section", {
      canManageOrders: currentRole !== "client",
      data: { currentRole, orders, customers, profiles, items: [], attachments: [] },
    }, {
      useCustomerInventoryOrderFilters: () => ({ filteredOrders: orders }),
      DashboardPagedRecords: ({ items, children }) => children(items),
      getInventoryCustomerName: String, getInventoryProfileName: String, formatInventoryDateTime: String,
      InventoryOrderAmountSummary: ({ client, order }) => rendered.push([client, order.id]),
    });
    const oneView = orders.map(({ id }) => [currentRole === "client", id]);
    assert.deepEqual(rendered, [...oneView, ...oneView]);
    assert.equal(section.count("InventoryOrderActions"), currentRole === "client" ? 0 : 4);
  }
});

test("an order offers application only to its own customer and computes self-pay from approved credit", () => {
  const view = (overrides, info = {}) => {
    const amounts = [];
    const rendered = mount("credit-order", {
      kind: "inventory", orderId: "inv", customerId: "c-one",
      client: true, closed: false, currency: "USD", total: 83.25, ...overrides,
    }, {
      useCreditOrderInfo: () => ({
        customer_id: "c-one", eligible: true, amount: 32.25, rate: 1, remaining: 10, ...info,
      }),
      useLocale: () => "en",
      creditText: () => ({ t: String, money: (value, currency) => amounts.push([value, currency]) }),
    }, "CreditOrder");
    return { amounts, buttons: rendered.count("Button") };
  };
  assert.equal(view({}).buttons, 1);
  assert.equal(view({ client: false }).buttons, 0);
  assert.equal(view({ closed: true }).buttons, 0);
  assert.equal(view({}, { eligible: false }).buttons, 0);
  assert.deepEqual(view({ customerId: "c-two" }, { status: "approved" }), { amounts: [], buttons: 0 });
  assert.deepEqual(view({}, { status: "pending" }), { amounts: [[32.25, "USD"]], buttons: 0 });
  assert.deepEqual(view({ client: false }, { status: "approved" }), {
    amounts: [[32.25, "USD"], [51, "USD"]], buttons: 0,
  });
  assert.deepEqual(view({ kind: "wholesale" }, { status: "approved", amount: 83.25 }), {
    amounts: [[83.25, "USD"], [0, "USD"]], buttons: 0,
  });
});

function choices(control, expected = wholesale) {
  const values = Array.from(control.options, ({ value }) => value);
  assert.deepEqual(values.filter((id) => id !== "" && id !== "all"), expected);
}

test("order filters, create and edit share customer choices while old orders keep their names", () => {
  const page = mount("wholesale-orders-section", {
    customers, customersById, profilesById, canEdit: true, canReassignOrder: true, salesAccounts: [],
  }, {
    useWholesaleOrderFilters: () => ({ filters: { searchText: "" } }), useDuplicateChecks: () => ({}),
    useWholesaleOrderPage: () => ({}), useWholesaleOrderViewData: () => ({}),
    useWholesaleOrderListHandlers: () => ({}), hasWholesaleOrderInternalFields: () => true,
  });
  const list = page.get("WholesaleOrdersListSection").renderProps;
  assert.equal(list.customersById.get("c-staff").unique_name, "Shop staff");
  list.onOpenOrderEdit({ id: "original", customer_id: "c-staff" });
  page.render();
  const filters = mount("wholesale-order-filters", page.get("WholesaleOrderFiltersPanel"), {
    useId: () => "search", getDefaultOrderDateRange: () => ({}),
  });
  choices(filters.get("Select", "aria-label", "attribute004"));
  const mocks = {
    useWholesaleOrderFees: () => ({}), useWholesaleOrderCreateSubmission: () => ({}),
    useOrderDuplicateGuard: () => ({ select() {} }), useWholesaleOrderDraft: () => ({ markDirty() {} }),
    buildOrderCurrencyOptions: () => [], dedupeWholesaleCurrencyOptions: (options) => options,
    WHOLESALE_PAYMENT_PLATFORM_OPTIONS: [], toMonthInputValue: String, formatEditableNumericValue: String,
  };
  const create = mount("wholesale-order-form-dialog", page.get("WholesaleOrderFormDialog"), mocks);
  choices(create.get("Select", "name", "customer_id"));
  const edit = mount("wholesale-order-edit-dialog", page.get("WholesaleOrderEditDialog"), mocks);
  const customer = edit.get("Select", "aria-label", "attribute001");
  choices(customer);
  assert.equal(customer.placeholder, "Shop staff");
  assert.equal(customer.value, null);
  assert.equal(edit.get(null, "name", "customer_id").value, "c-staff");
  customer.onValueChange("c-one");
  edit.render();
  assert.equal(edit.get(null, "name", "customer_id").value, "c-one");
});

test("logistics assignments keep the full history directory separate from the customer picker", () => {
  const dialog = mount("wholesale-logistics-assignment-dialog", {
    customers, profiles, assignments: [], storeOptions: [], open: true,
  }, { getActiveSalesProfiles: () => [] });
  choices(dialog.get("Select", "aria-label", "assignments.customer"));
  const history = dialog.get("WholesaleLogisticsAssignmentHistory");
  assert.equal(history.customers.find(({ id }) => id === "c-staff").unique_name, "Shop staff");
  history.onEdit({ customer_id: "c-staff", sales_user_id: "rep" });
  dialog.render();
  const original = dialog.get("Select", "aria-label", "assignments.customer");
  choices(original);
  assert.equal(original.placeholder, "Shop staff");
  assert.equal(original.value, null);
  assert.equal(dialog.get("Button", "variant", "primary").disabled, false);
  dialog.get("ChoiceField", "checked", false).onChange();
  dialog.render();
  dialog.get("DatePicker").onValueChange("2026-01-01");
  dialog.render();
  assert.equal(dialog.get("Button", "variant", "primary").disabled, true);
  dialog.get("Select", "aria-label", "assignments.customer").onValueChange("c-manual");
  dialog.render();
  assert.equal(dialog.get("Button", "variant", "primary").disabled, false);
});

test("inventory order filters use registered clients and only active sales staff", () => {
  const data = { customers, profiles, orders: [], items: [], currencyOptions: ["USD"] };
  const panel = mount("customer-inventory-order-filters", { data, filters: {}, isClient: false });
  choices(panel.get("DashboardFilterField", "label", "fields.customer").children, registered);
  choices(panel.get("DashboardFilterField", "label", "fields.salesman").children, ["rep", "lead"]);
  const create = mount("customer-inventory-order-dialogs", { data, dialog: { kind: "create" } });
  choices(create.get("Select", "name", "customerId"), registered);
  choices(create.get("Select", "name", "salesUserId"), ["rep", "lead"]);
  const dialog = mount("customer-inventory-order-dialogs", {
    data, dialog: { kind: "edit", order: { customer_id: "c-staff", sales_user_id: "rep" } },
  });
  const picker = dialog.get("Select", "name", "customerId");
  choices(picker, registered);
  assert.equal(picker.value, null);
  assert.equal(dialog.get("Field", "label", "fields.customer").hint, "Shop staff");
  assert.equal(dialog.get("Button", "type", "submit").disabled, true);
});

test("referral choices exclude staff on both sides and respect existing links to former clients", () => {
  const dialog = mount("wholesale-referrals-dialog", {
    customers, profilesById, open: true,
    referrals: [{ referrer_customer_id: "c-staff", referred_customer_id: "c-two" }],
  });
  const referrer = dialog.get("Select", "name", "referrer_customer_id");
  choices(referrer);
  referrer.onValueChange("c-one");
  dialog.render();
  const child = dialog.get("Select", "name", "referred_customer_id");
  assert.equal(child.disabled, false);
  choices(child, ["c-manual"]);
});

test("referral commission filters preserve historical names and restrict clients to their own account", () => {
  for (const currentRole of ["administrator", "client"]) {
    const client = currentRole === "client";
    const page = mount("wholesale-commission-page", {
      initialData: {
        customers, profiles: client ? [] : profiles, currentRole, currentUserId: client ? "one" : "staff",
        commissionBoards: ["referrals"], commissionBoardErrors: {}, referralCommissionRows: [],
      },
    }, { useWholesaleCommissionBoard: () => ({ board: "referrals" }) });
    const section = page.get("WholesaleReferralCommissionSection");
    if (!client) assert.equal(section.customersById.get("c-staff").unique_name, "Shop staff");
    const panel = mount("wholesale-referral-commission-section", section, {
      useWholesaleReferralCommissionViewModel: () => ({ months: [], filteredRows: [] }),
    });
    choices(panel.get("Select", "aria-label", "attribute007"), client ? ["c-one"] : wholesale);
  }
});

test("settlement release creation and manual allocation offer wholesale customers only", () => {
  const props = { customers, profilesById };
  const mocks = { useSettlementReleaseReview: () => ({}) };
  const create = mount("wholesale-settlement-release-dialogs", {
    ...props, currencyOptions: ["USD"], publication: {},
  }, { ...mocks, getBeijingDateString: () => "2026-01-01" });
  choices(create.get("Select", "name", "customer_id"));
  const form = { history: [], activeAllocationIds: [], customerId: "", canSubmit: true };
  const allocation = mount("wholesale-settlement-release-allocation-dialog", {
    ...props, release: { customer_id: null }, pendingAction: null,
  }, {
    ...mocks, formatCurrency: String, formatSettlementReleaseSummary: () => "",
    useWholesaleSettlementReleaseAllocationForm: () => form,
  });
  choices(allocation.get("Select", "aria-label", "customerLabel"));
  form.customerId = "c-staff";
  allocation.render();
  assert.equal(allocation.get("Button", "type", "submit").disabled, true);
  form.customerId = "c-one";
  allocation.render();
  assert.equal(allocation.get("Button", "type", "submit").disabled, false);
});
