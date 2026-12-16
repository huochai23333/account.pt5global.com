"use client";

import { useMemo, useState } from "react";

import type {
  WholesaleOrder,
  WholesaleOrderSettlement,
} from "@/lib/wholesale";
import type {
  WholesaleSettlementRelease,
  WholesaleSettlementReleaseAllocation,
} from "@/lib/wholesale-settlement-releases";

const AMOUNT_TOLERANCE = 0.005;

export type SettlementReleaseAllocationCandidate = {
  allocatedAmount: number;
  allocationInput: string;
  availableAmount: number;
  error: "exceeds_available" | "invalid" | null;
  order: WholesaleOrder;
};

type AllocationFormInput = {
  adjust: boolean;
  allocations: WholesaleSettlementReleaseAllocation[];
  orderSettlements: WholesaleOrderSettlement[];
  orders: WholesaleOrder[];
  release: WholesaleSettlementRelease;
};

/**
 * 分配弹窗的金额计算、自动建议和输入校验集中在这个 hook 中。
 * 弹窗组件只负责摆放控件，避免以后修改业务规则时还要穿过大量 JSX。
 */
export function useWholesaleSettlementReleaseAllocationForm({
  adjust,
  allocations,
  orderSettlements,
  orders,
  release,
}: AllocationFormInput) {
  // 版本、原分配和清空凭证必须来自同一次打开，不能在刷新订单时换成别人的方案。
  const [activeAllocations] = useState(() => allocations.filter(
    (row) => row.release_id === release.id && row.status === "active",
  ));
  const continuing = release.status === "partially_allocated" && !adjust;
  const initialCustomerId =
    release.customer_id ?? release.allocation_customer_id ?? "";
  const history = useMemo(() => {
    const byId = new Map(orders.map((order) => [order.id, order]));
    return activeAllocations.map((row) => ({
      order: byId.get(row.order_id),
      orderId: row.order_id,
      amount: Number(row.allocation_amount),
    }));
  }, [activeAllocations, orders]);
  const incomplete = (release.status !== "pending") !== (history.length > 0) ||
    history.some(({ order }) => !order || order.customer_id !== initialCustomerId ||
      order.customer_payment_currency !== release.release_currency);
  const previousAmount = roundAmount(history.reduce((sum, row) => sum + row.amount, 0));
  const reserved = continuing ? previousAmount : 0;
  const otherSettledAmountByOrderId = useMemo(() => {
    const totals = buildOtherSettledAmountByOrderId(orderSettlements, release.id);
    // 继续分配时，即使是同一订单也只允许补差额。
    if (continuing) {
      for (const { orderId, amount } of history) {
        totals.set(orderId, (totals.get(orderId) ?? 0) + amount);
      }
    }
    return totals;
  }, [continuing, history, orderSettlements, release.id]);
  const [customerId, setCustomerIdState] = useState(initialCustomerId);
  const [amountInputs, setAmountInputs] = useState<Record<string, string>>(
    () => {
      if (continuing) return {};
      if (activeAllocations.length > 0) {
        return Object.fromEntries(
          activeAllocations.map((allocation) => [
            allocation.order_id,
            formatEditableAmount(allocation.allocation_amount),
          ]),
        );
      }

      // 第一次处理时直接给出“最早订单优先”的草稿，用户仍可逐笔改金额或清空。
      return buildSuggestedInputs({
        customerId: initialCustomerId,
        orders,
        otherSettledAmountByOrderId,
        release,
      });
    },
  );
  const [searchText, setSearchText] = useState("");

  const candidates = useMemo(
    () =>
      buildCandidates({
        amountInputs,
        customerId,
        orders,
        otherSettledAmountByOrderId,
        release,
      }),
    [amountInputs, customerId, orders, otherSettledAmountByOrderId, release],
  );
  const visibleCandidates = useMemo(() => {
    const normalizedSearch = normalizeOrderNumber(searchText);
    if (!normalizedSearch) return candidates;

    return candidates.filter((candidate) =>
      normalizeOrderNumber(candidate.order.order_number)
        .includes(normalizedSearch),
    );
  }, [candidates, searchText]);
  const allocatedAmount = roundAmount(
    candidates.reduce(
      (sum, candidate) => sum + candidate.allocatedAmount,
      0,
    ),
  );
  const remainingAmount = Math.max(
    roundAmount(Number(release.release_amount) - reserved - allocatedAmount),
    0,
  );
  const hasRowError = candidates.some((candidate) => candidate.error);
  const exceedsReleaseAmount =
    allocatedAmount + reserved - Number(release.release_amount) > AMOUNT_TOLERANCE;
  // RPC 接受完整方案。新增金额与历史金额按订单合并，搜索只影响显示。
  const amounts = new Map<string, number>();
  if (continuing) {
    for (const row of history) amounts.set(row.orderId, row.amount);
  }
  for (const { order, allocatedAmount: amount } of candidates) {
    if (amount > 0) amounts.set(order.id, roundAmount((amounts.get(order.id) ?? 0) + amount));
  }
  const changes = history.flatMap(({ order, orderId, amount }) => {
    const next = amounts.get(orderId) ?? 0;
    return order && next !== amount ? [{ order, amount, next }] : [];
  });
  const canSubmit =
    !incomplete &&
    (!adjust || changes.length > 0 || amounts.size !== history.length) &&
    Boolean(customerId) &&
    allocatedAmount > 0 &&
    !hasRowError &&
    !exceedsReleaseAmount;

  function setCustomerId(nextCustomerId: string) {
    if (continuing || nextCustomerId === customerId) return;
    setCustomerIdState(nextCustomerId);
    setSearchText("");
    // 手填名称的收款允许改成正式客户。客户变化后旧订单不再属于新客户，必须先清空草稿。
    setAmountInputs(
      buildSuggestedInputs({
        customerId: nextCustomerId,
        orders,
        otherSettledAmountByOrderId,
        release,
      }),
    );
  }

  function setAllocationAmount(orderId: string, value: string) {
    setAmountInputs((current) => ({ ...current, [orderId]: value }));
  }

  function fillSuggestion() {
    setSearchText("");
    setAmountInputs(
      buildSuggestedInputs({
        customerId,
        orders,
        otherSettledAmountByOrderId,
        release,
        reserved,
      }),
    );
  }

  return {
    changes,
    continuing,
    history,
    incomplete,
    previousAmount,
    allocatedAmount,
    canSubmit,
    candidates,
    customerId,
    exceedsReleaseAmount,
    fillSuggestion,
    activeAllocationIds: activeAllocations.map((allocation) => allocation.id),
    remainingAmount,
    searchText,
    setAllocationAmount,
    setCustomerId,
    setSearchText,
    submissionAllocations: Array.from(amounts, ([order_id, amount]) => ({ order_id, amount })),
    visibleCandidates,
  };
}

function buildCandidates({
  amountInputs,
  customerId,
  orders,
  otherSettledAmountByOrderId,
  release,
}: {
  amountInputs: Record<string, string>;
  customerId: string;
  orders: WholesaleOrder[];
  otherSettledAmountByOrderId: Map<string, number>;
  release: WholesaleSettlementRelease;
}) {
  return orders
    .filter(
      (order) =>
        order.customer_id === customerId &&
        order.customer_payment_currency === release.release_currency,
    )
    .map((order): SettlementReleaseAllocationCandidate => {
      const availableAmount = Math.max(
        roundAmount(
          Number(order.customer_payment_amount) -
            (otherSettledAmountByOrderId.get(order.id) ?? 0),
        ),
        0,
      );
      const allocationInput = amountInputs[order.id] ?? "";
      const parsedAmount = Number(allocationInput);
      const allocatedAmount =
        allocationInput.trim() && Number.isFinite(parsedAmount)
          ? roundAmount(parsedAmount)
          : 0;
      let error: SettlementReleaseAllocationCandidate["error"] = null;

      if (
        allocationInput.trim() &&
        (!Number.isFinite(parsedAmount) || parsedAmount < 0)
      ) {
        error = "invalid";
      } else if (allocatedAmount - availableAmount > AMOUNT_TOLERANCE) {
        error = "exceeds_available";
      }

      return {
        allocatedAmount,
        allocationInput,
        availableAmount,
        error,
        order,
      };
    })
    .filter(
      (candidate) =>
        candidate.availableAmount > AMOUNT_TOLERANCE ||
        Boolean(candidate.allocationInput.trim()),
    )
    .sort((left, right) => {
      // 系统建议按最早下单的订单优先；时间相同再按订单号排序，结果始终稳定。
      const timeDifference =
        getSafeTimestamp(left.order.ordered_at) -
        getSafeTimestamp(right.order.ordered_at);
      return (
        timeDifference ||
        left.order.order_number.localeCompare(right.order.order_number)
      );
    });
}

function buildSuggestedInputs({
  reserved = 0,
  customerId,
  orders,
  otherSettledAmountByOrderId,
  release,
}: {
  customerId: string;
  orders: WholesaleOrder[];
  otherSettledAmountByOrderId: Map<string, number>;
  release: WholesaleSettlementRelease;
  reserved?: number;
}) {
  const candidates = buildCandidates({
    amountInputs: {},
    customerId,
    orders,
    otherSettledAmountByOrderId,
    release,
  });
  const suggestion: Record<string, string> = {};
  let amountToAllocate = roundAmount(Number(release.release_amount) - reserved);

  for (const candidate of candidates) {
    if (amountToAllocate <= AMOUNT_TOLERANCE) break;
    const suggestedAmount = Math.min(
      candidate.availableAmount,
      amountToAllocate,
    );
    suggestion[candidate.order.id] = formatEditableAmount(suggestedAmount);
    amountToAllocate = roundAmount(amountToAllocate - suggestedAmount);
  }

  return suggestion;
}

function buildOtherSettledAmountByOrderId(
  orderSettlements: WholesaleOrderSettlement[],
  releaseId: string,
) {
  const totals = new Map<string, number>();

  for (const settlement of orderSettlements) {
    // 当前收款生成的结汇记录会被本次方案整体替换，所以不能从订单可分配余额里重复扣除。
    if (settlement.source_settlement_release_id === releaseId) continue;
    totals.set(
      settlement.order_id,
      (totals.get(settlement.order_id) ?? 0) +
        Number(settlement.settlement_amount ?? 0),
    );
  }

  return totals;
}

function formatEditableAmount(value: number) {
  return roundAmount(Number(value)).toFixed(2);
}

function roundAmount(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeOrderNumber(value: string) {
  return value.normalize("NFKC").replace(/[\s\u200b-\u200d\ufeff]/g, "").toLowerCase();
}

function getSafeTimestamp(value: string) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}
