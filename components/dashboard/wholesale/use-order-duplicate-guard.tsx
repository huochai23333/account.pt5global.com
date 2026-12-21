"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useDashboardConfirm } from "@/components/dashboard/dashboard-confirm-provider";
import {
  findOrderMatches, findReleaseMatches,
  type DuplicateData, type OrderCandidate,
} from "@/lib/wholesale-duplicate-checks";
import { nonnegativeNumber } from "./wholesale-action-utils";
import { useDuplicateChecks } from "./use-duplicate-checks";

type Candidate = OrderCandidate | { orderId: string; amount: number };

function readCandidate(fields: FormData): Candidate {
  const id = String(fields.get("order_id") ?? "");
  if (fields.has("settlement_amount")) {
    return { orderId: id, amount: nonnegativeNumber(fields.get("settlement_amount")) };
  }
  return {
    id: id || undefined,
    customer_id: String(fields.get("customer_id") ?? ""),
    customer_payment_currency: String(fields.get("customer_payment_currency") ?? ""),
    customer_payment_amount: nonnegativeNumber(fields.get("customer_payment_amount")),
    small_order_count: nonnegativeNumber(fields.get("small_order_count")),
    product_purchase_amount: nonnegativeNumber(fields.get("product_purchase_amount")),
    international_shipping_fee: nonnegativeNumber(fields.get("international_shipping_fee")),
    other_fee: nonnegativeNumber(fields.get("other_fee")),
    referral_commission_fee: nonnegativeNumber(fields.get("referral_commission_fee")),
  };
}

// 只在当前弹窗内比对快照，不把备注、成本或核对结果持久化。
const signature = (fields: FormData) => JSON.stringify([...fields.entries()]);
const money = (value: number, currency: string) => `${currency} ${Number(value).toFixed(2)}`;

/** 输入时先展示提示。真正提交前重新读完整范围，核对期间的修改需要重新确认。 */
export function useOrderDuplicateGuard() {
  const t = useTranslations("DuplicateChecks.ordersForm");
  const confirm = useDashboardConfirm();
  const { phase, data, refresh } = useDuplicateChecks();
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [changed, setChanged] = useState(false);
  const [checking, setChecking] = useState(false);
  const active = useRef(false);

  function describe(rows: DuplicateData, draft: Candidate) {
    function summarize(items: string[]) {
      if (items.length <= 3) return items.join(" · ");
      return [...items.slice(0, 3), t("more", { count: items.length - 3 })].join(" · ");
    }
    if ("orderId" in draft) {
      const releases = findReleaseMatches(rows, draft.orderId, draft.amount);
      if (!releases.length) return null;
      const matches = releases.map((release) => {
        const ids = new Set(rows.orderSettlements
          .filter((entry) => entry.source_settlement_release_id === release.id)
          .map((entry) => entry.order_id));
        const numbers = rows.orders.filter((order) => ids.has(order.id)).map((order) => order.order_number);
        return { release, numbers };
      });
      const items = matches.map(({ release, numbers }) => t("release", {
        date: release.received_on,
        amount: money(release.release_amount, release.release_currency),
        allocation: numbers.length ? t("allocated", { orders: summarize(numbers) }) : t("unallocated"),
      }));
      return {
        title: t("settlementTitle"),
        description: t("settlement", { items: summarize(items) }),
        key: JSON.stringify(matches),
      };
    }
    const orders = findOrderMatches(rows, draft);
    if (!orders.length) return null;
    const items = orders.map((order) => t("orderItem", {
      number: order.order_number,
      month: order.order_month.slice(0, 7),
      amount: money(order.customer_payment_amount, order.customer_payment_currency),
    }));
    return {
      title: t("orderTitle"),
      description: t("order", { items: summarize(items) }),
      key: JSON.stringify(orders),
    };
  }

  function preview(form: HTMLFormElement) {
    if (phase === "off") return;
    setChanged(false);
    setCandidate(readCandidate(new FormData(form)));
  }

  // 选择器触发回调时，内部表单字段可能仍是旧选项。
  function select(form: HTMLFormElement | null, field: "customer_id" | "customer_payment_currency", value: string) {
    if (phase === "off" || !form) return;
    const fields = new FormData(form);
    fields.set(field, value);
    setChanged(false);
    setCandidate(readCandidate(fields));
  }

  async function run(form: HTMLFormElement, write: () => Promise<boolean>) {
    if (active.current) return false;
    const fields = new FormData(form);
    const snapshot = signature(fields);
    const current = () => form.isConnected && signature(new FormData(form)) === snapshot;
    active.current = true;
    setChecking(true);
    setChanged(false);
    try {
      // 上次失败并不能证明记录已写入。重试仍比对新出现的记录，写入沿用原请求编号。
      if (phase !== "off") {
        const draft = readCandidate(fields);
        setCandidate(draft);
        const rows = await refresh().catch(() => null);
        if (!current()) {
          setChanged(true);
          return false;
        }
        const warning = rows && describe(rows, draft);
        if (!rows || warning) {
          const accepted = await confirm({
            title: warning?.title ?? t("unavailableTitle"),
            description: warning?.description ?? t("unavailable"),
            cancelLabel: t("back"),
            confirmLabel: t(warning ? "proceed" : "manual"),
            tone: "warning",
          });
          if (!accepted) return false;
          if (warning) {
            const latest = await refresh().catch(() => null);
            if (!latest || describe(latest, draft)?.key !== warning.key) {
              setChanged(true);
              return false;
            }
          }
        }
        if (!current()) {
          setChanged(true);
          return false;
        }
      }
      return await write();
    } finally {
      active.current = false;
      setChecking(false);
    }
  }

  const message = changed ? t("changed") : candidate && data && describe(data, candidate)?.description;
  const notice = message ? (
    <p className="col-span-full rounded-control-default border border-status-warning/25 bg-status-warning-soft p-3 text-sm leading-6 text-status-warning [overflow-wrap:anywhere]" role="status">
      {message}
    </p>
  ) : null;
  return { checking, notice, preview, run, select };
}
