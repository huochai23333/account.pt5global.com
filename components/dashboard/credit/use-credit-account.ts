"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { getSupabaseClient } from "@/lib/supabase";
import type { CreditData, CreditPanelProps } from "@/lib/credit-types";
import { creditText } from "./credit-copy";

export const creditChanged = "pt5-credit-change";

export function useCreditAccount(customer: string | null) {
  const { t, problem } = creditText(useLocale());
  const [data, setData] = useState<CreditData>();
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [savedFor, setSavedFor] = useState<string | null>(null);
  const locked = useRef(false);
  const serial = useRef(0);
  // Retain an uncertain request only in memory so a retry cannot post the same payment twice.
  const previous = useRef<{ body: string; id: string } | null>(null);
  const refresh = useCallback(async () => {
    if (!customer) return;
    const token = ++serial.current;
    try {
      const result = await getSupabaseClient().rpc("credit_snapshot", { p_customer: customer });
      if (token !== serial.current) return;
      if (result.error || result.data?.customer_id !== customer) throw new Error();
      setData(result.data);
      setFailure("");
    } catch {
      if (token !== serial.current) return;
      setData(undefined);
      setFailure("failed");
    }
  }, [customer]);
  useEffect(() => {
    void refresh();
    return () => {
      serial.current = serial.current + 1;
    };
  }, [refresh]);

  const run: CreditPanelProps["run"] = async (action, payload) => {
    if (!customer || locked.current || data?.customer_id !== customer) return false;
    locked.current = true;
    setBusy(true);
    setSavedFor(null);
    setFailure("");
    try {
      const body = JSON.stringify([customer, action, payload]);
      const id = previous.current?.body === body ? previous.current.id : crypto.randomUUID();
      previous.current = { body, id };
      const result = await getSupabaseClient().rpc("credit_action", {
        p_customer: customer,
        p_action: action,
        p_data: { ...payload, request_id: id },
      });
      if (result.error) {
        if (result.error.message === "credit_conflict") {
          await refresh();
          window.dispatchEvent(new Event(creditChanged));
        }
        setFailure(result.error.message || "uncertain");
        return false;
      }
      previous.current = null;
      await refresh();
      window.dispatchEvent(new Event(creditChanged));
      setSavedFor(customer);
      return true;
    } catch {
      setFailure("uncertain");
      return false;
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const error = failure === "failed" ? t("failed") : failure ? problem(failure) : null;
  return {
    data: data?.customer_id === customer ? data : undefined,
    run,
    busy,
    refresh,
    error,
    saved: savedFor !== null && savedFor === customer,
  };
}
