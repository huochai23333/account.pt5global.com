import type { CommissionAction } from "@/lib/wholesale-commission-state";
import { getBrowserSupabaseClient } from "@/lib/supabase";
import { settlePendingWholesaleCommission } from "@/lib/wholesale-commission-settlement";
import { referralErrorKey } from "@/lib/wholesale-referral-rules";

import { requiredString } from "./wholesale-action-utils";
import type { RunWholesaleAction } from "./use-wholesale-action-runner";

export type SubmitWholesaleReferral = (
  formData: FormData,
  onError: (message: string) => void,
) => Promise<boolean>;

/** 汇总体量较小的推荐和佣金写操作，避免主 hook 承载具体请求。 */
export function createWholesaleBusinessActions(
  runAction: RunWholesaleAction,
  commissionFeedback: {
    assigned: string;
    saved: string;
    changed: string;
    unconfirmed: string;
  },
  referralFeedback: Record<"saved" | ReturnType<typeof referralErrorKey>, string>,
) {
  const createReferral: SubmitWholesaleReferral = (formData, onError) =>
    runAction("referral:create", referralFeedback.saved, async () => {
      const supabase = getBrowserSupabaseClient();
      if (!supabase) throw new Error("client unavailable");

      const referred = requiredString(formData.get("referred_customer_id"));
      const referrer = requiredString(formData.get("referrer_customer_id"));
      if (referred === referrer) throw new Error("wholesale_referral_cycle");
      const { data, error } = await supabase
        .from("wholesale_referrals")
        .insert({
          referred_customer_id: referred,
          referrer_customer_id: referrer,
        })
        .select("id,referrer_customer_id,referred_customer_id")
        .maybeSingle<{ id: string; referrer_customer_id: string; referred_customer_id: string }>();
      if (error) throw error;
      if (!data?.id || data.referrer_customer_id !== referrer || data.referred_customer_id !== referred) {
        throw new Error("wholesale_referral_unconfirmed");
      }
    }, {
      onError,
      getErrorMessage: (error) => referralFeedback[referralErrorKey(error)],
    });

  const settleCommission = (action: CommissionAction) =>
    runAction(
      "commission:settle",
      action.kind === "assign" ? commissionFeedback.assigned : commissionFeedback.saved,
      async () => {
        const supabase = getBrowserSupabaseClient();
        if (!supabase) throw new Error("client unavailable");

        const outcome = await settlePendingWholesaleCommission(supabase, action);
        if (outcome !== "confirmed" && outcome !== "assigned") throw new Error(outcome);
      },
      {
        getErrorMessage: (error) =>
          error instanceof Error && error.message === "changed"
            ? commissionFeedback.changed
            : commissionFeedback.unconfirmed,
      },
    );

  return {
    createReferral,
    settleCommission,
  };
}
