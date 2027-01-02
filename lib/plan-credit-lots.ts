import { grantEndsAt } from "./credit-grant-period";

/** Ledger reasons of credits that are valid for one paid month only. */
export const MONTHLY_GRANT = "monthly_grant";
export const MOVED_GRANT = "migrate_plan";
/** What was left of an allotment (ref = its grant key) when its month ended. */
export const PLAN_EXPIRED = "plan_expired";

export type LedgerEntry = { delta: number; reason: string; ref: string | null };

/** What is left of one month's allotment; [removals] = times it was ended. */
export type PlanLot = {
  ref: string;
  endsAt: Date;
  left: number;
  removals: number;
};

type Spend = { ref: string | null; cost: number; taken: [PlanLot, number][] };

/**
 * What is left of each monthly allotment, from an account's ledger in the
 * order it was written. Spending uses the allotment that ends first, and
 * credits that do not end (ad rewards, …) last. A refund goes back to where
 * the spend took it from.
 */
export function planLots(entries: LedgerEntry[]): PlanLot[] {
  const lots: PlanLot[] = [];
  const spends: Spend[] = [];
  for (const { delta, reason, ref } of entries) {
    if (reason === MONTHLY_GRANT || reason === MOVED_GRANT) {
      const endsAt = grantEndsAt(ref);
      if (!ref || !endsAt) continue;
      const known = lots.find((lot) => lot.ref === ref);
      if (known) {
        known.left += delta;
        continue;
      }
      lots.push({ ref, endsAt, left: delta, removals: 0 });
      lots.sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime());
    } else if (reason === PLAN_EXPIRED) {
      const lot = lots.find((l) => l.ref === ref);
      if (!lot) continue;
      lot.left = Math.max(0, lot.left + delta);
      lot.removals++;
    } else if (delta < 0) {
      let due = -delta;
      const taken: Spend["taken"] = [];
      for (const lot of lots) {
        const part = Math.min(lot.left, due);
        if (part <= 0) continue;
        lot.left -= part;
        due -= part;
        taken.push([lot, part]);
      }
      spends.push({ ref, cost: -delta, taken });
    } else if (reason === "refund_feature") {
      const i = spends.findLastIndex((s) => s.ref === ref && s.cost === delta);
      if (i < 0) continue;
      for (const [lot, part] of spends[i].taken) lot.left += part;
      spends.splice(i, 1);
    }
  }
  return lots.filter((lot) => lot.left > 0);
}

/**
 * Allotments whose month is over, with what to take from [balance] for each.
 * Together never more than what the running allotments leave of it.
 */
export function endedLots(
  lots: PlanLot[],
  balance: number,
  now = new Date(),
): { lot: PlanLot; amount: number }[] {
  const isOver = (lot: PlanLot) => lot.endsAt.getTime() <= now.getTime();
  let available = balance;
  for (const lot of lots) if (!isOver(lot)) available -= lot.left;
  const ended: { lot: PlanLot; amount: number }[] = [];
  for (const lot of lots.filter(isOver)) {
    const amount = Math.min(lot.left, available);
    if (amount <= 0) break;
    available -= amount;
    ended.push({ lot, amount });
  }
  return ended;
}
