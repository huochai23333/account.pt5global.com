type Edge = { referred_customer_id: string; referrer_customer_id: string };

/** A new child must have no parent, and cannot be the referrer or its ancestor. */
export function blockedReferralChildren(referrer: string, referrals: readonly Edge[]) {
  const parents = new Map(referrals.map((edge) => [edge.referred_customer_id, edge.referrer_customer_id]));
  const blocked = new Set(parents.keys());
  const visited = new Set<string>();
  let id: string | undefined = referrer;
  while (id && !visited.has(id)) {
    visited.add(id);
    blocked.add(id);
    id = parents.get(id);
  }
  return blocked;
}

export function referralErrorKey(error: unknown) {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (message === "wholesale_referral_cycle" || code === "23514") return "cycle";
  if (code === "23505") return "alreadyAssigned";
  if (code === "40001" || code === "40P01" || code === "23503") return "changed";
  if (code === "42501") return "forbidden";
  return "unconfirmed";
}
