/**
 * Earned rewards. XP only ever changes through a receipt, and each receipt id
 * can be granted once, so repeating a conversation, a reload in the middle of
 * a completion or a duplicate callback can never pay a reward twice.
 * Pure: no clock (the caller passes the time), no storage.
 */

export interface Receipt {
  /** the quest's reward receipt id, e.g. rcpt_q_bridge_01_v1 */
  readonly id: string;
  /** what earned it (a quest id) */
  readonly source: string;
  readonly xp: number;
  /** milliseconds since epoch from the injected clock */
  readonly at: number;
}

export interface ProgressState {
  /** always the sum of the receipts' XP */
  readonly xp: number;
  /** in the order they were earned */
  readonly receipts: readonly Receipt[];
}

export const initialProgress = (): ProgressState => ({ xp: 0, receipts: [] });

export const hasReceipt = (p: ProgressState, id: string): boolean => p.receipts.some((r) => r.id === id);

/** Grant a reward once. A receipt id that was already granted changes nothing. */
export function grant(p: ProgressState, r: Receipt): { state: ProgressState; granted: boolean } {
  if (hasReceipt(p, r.id) || !Number.isSafeInteger(r.xp) || r.xp <= 0) return { state: p, granted: false };
  return { state: { xp: p.xp + r.xp, receipts: [...p.receipts, r] }, granted: true };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validate stored progress. `known` maps every receipt id the content can
 * grant to its XP; anything else, a changed amount, a duplicate or a total
 * that does not add up is refused.
 */
export function validateProgress(raw: unknown, known: ReadonlyMap<string, { readonly source: string; readonly xp: number }>): ProgressState | null {
  if (!isObj(raw) || !Number.isSafeInteger(raw.xp) || !Array.isArray(raw.receipts)) return null;
  const receipts: Receipt[] = [];
  const seen = new Set<string>();
  for (const r of raw.receipts as unknown[]) {
    if (!isObj(r) || typeof r.id !== 'string' || typeof r.source !== 'string' || !Number.isSafeInteger(r.xp) || typeof r.at !== 'number' || !Number.isFinite(r.at)) return null;
    const k = known.get(r.id);
    if (!k || k.xp !== r.xp || k.source !== r.source || seen.has(r.id)) return null;
    seen.add(r.id);
    receipts.push({ id: r.id, source: r.source, xp: r.xp as number, at: r.at });
  }
  const total = receipts.reduce((a, r) => a + r.xp, 0);
  return total === raw.xp ? { xp: total, receipts } : null;
}
