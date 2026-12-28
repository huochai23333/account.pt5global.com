import type { SupabaseClient } from "@supabase/supabase-js";
import type { DailyLimits, SalesLeadSource } from "./sales-leads-types";

export const limitSources = ["discord", "legacy", "partner"] as const satisfies readonly SalesLeadSource[];
export type LimitSettings = DailyLimits & { version: number };

// 和数据库非负 integer 列保持一致。空输入不能被 Number("") 转换为暂停领取。
export function validLimit(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2147483647;
}

export function isDailyLimits(value: unknown): value is DailyLimits {
  return !!value && typeof value === "object" &&
    limitSources.every((key) => validLimit((value as Partial<DailyLimits>)[key]));
}

function parseSettings(row: LimitSettings | null): LimitSettings {
  if (!isDailyLimits(row) || !Number.isSafeInteger(row.version) || row.version < 1) {
    throw new Error("sales_lead_daily_limits_unavailable");
  }
  return row;
}

const columns = "discord,legacy,partner,version";

export async function readLimitSettings(client: SupabaseClient) {
  const { data, error } = await client.from("sales_lead_daily_limits")
    .select(columns).abortSignal(AbortSignal.timeout(15000)).single();
  if (error) throw error;
  return parseSettings(data);
}

export async function saveLimitSettings(client: SupabaseClient, limits: DailyLimits, version: number) {
  if (!isDailyLimits(limits)) throw new Error("sales_lead_daily_limits_invalid");
  const { data, error } = await client.from("sales_lead_daily_limits")
    .update({ discord: limits.discord, legacy: limits.legacy, partner: limits.partner })
    .eq("version", version).select(columns).abortSignal(AbortSignal.timeout(15000)).maybeSingle();
  if (error) throw error;
  // 版本冲突或权限变化都可能导致零行更新，不能把空回执提示成保存成功。
  if (!data) {
    const latest = await readLimitSettings(client);
    if (latest.version !== version) return null;
    throw new Error("sales_lead_daily_limits_not_saved");
  }
  const saved = parseSettings(data);
  if (saved.version !== version + 1 || limitSources.some((key) => saved[key] !== limits[key])) {
    throw new Error("sales_lead_daily_limits_unconfirmed");
  }
  return saved;
}
