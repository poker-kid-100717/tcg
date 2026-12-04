import type { CardSummary } from '../api/types';

/**
 * Set checklist: which cards of a set a collector is missing, and what the priced ones cost.
 *
 * Price states are deliberately distinct. A card with no price is "no price", never $0, and is left out of the total.
 * A price whose source date is older than STALE_AFTER_DAYS is "stale" and totalled separately from current prices.
 * A price with no source date is "date unknown". A failed request is an error for the whole page, never zeros.
 */
export const STALE_AFTER_DAYS = 7;

export type PriceState = 'current' | 'stale' | 'date-unknown' | 'no-price';

export interface ParsedOwned {
  /** card ids the collector owns */
  owned: Set<string>;
  /** tokens that matched no collector number in this set, e.g. "999" or "abc" */
  unmatched: string[];
}

/** Collector numbers compare case-insensitively without leading zeros ("007" = "7", "tg05" = "TG5"). */
export const normalizeNumber = (n: string) => n.trim().toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1');

/**
 * Reads an owned list such as "1, 4, 25-30, TG05 199". Ranges work for plain numbers. Separators can be commas,
 * spaces, semicolons or new lines.
 */
export function parseOwned(input: string, cards: CardSummary[]): ParsedOwned {
  const byNumber = new Map<string, CardSummary>();
  for (const c of cards) byNumber.set(normalizeNumber(c.number), c);
  const owned = new Set<string>();
  const unmatched: string[] = [];
  for (const token of input.split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean)) {
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(token);
    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])].sort((a, b) => a - b);
      if (to - from > 1000) {
        unmatched.push(token);
        continue;
      }
      let any = false;
      for (let n = from; n <= to; n++) {
        const card = byNumber.get(String(n));
        if (card) {
          owned.add(card.id);
          any = true;
        }
      }
      if (!any) unmatched.push(token);
      continue;
    }
    const card = byNumber.get(normalizeNumber(token));
    if (card) owned.add(card.id);
    else unmatched.push(token);
  }
  return { owned, unmatched };
}

/** Compact, shareable form of an owned list: "1-3,5,TG05". */
export function formatOwned(owned: Set<string>, cards: CardSummary[]): string {
  const numbers = cards.filter((c) => owned.has(c.id)).map((c) => c.number);
  const plain = numbers.filter((n) => /^\d+$/.test(n)).map(Number).sort((a, b) => a - b);
  const other = numbers.filter((n) => !/^\d+$/.test(n));
  const parts: string[] = [];
  for (let i = 0; i < plain.length; i++) {
    let j = i;
    while (j + 1 < plain.length && plain[j + 1] === plain[j] + 1) j++;
    parts.push(j > i ? `${plain[i]}-${plain[j]}` : String(plain[i]));
    i = j;
  }
  return [...parts, ...other].join(',');
}

export function priceState(card: CardSummary, now: Date): PriceState {
  if (card.marketPrice === null || card.marketPrice === undefined) return 'no-price';
  if (!card.pricesUpdated) return 'date-unknown';
  const updated = new Date(`${card.pricesUpdated}T00:00:00Z`);
  if (Number.isNaN(updated.getTime())) return 'date-unknown';
  const ageDays = (now.getTime() - updated.getTime()) / 86_400_000;
  return ageDays > STALE_AFTER_DAYS ? 'stale' : 'current';
}

export interface MissingCard {
  card: CardSummary;
  state: PriceState;
}

export interface ChecklistSummary {
  total: number;
  ownedCount: number;
  missing: MissingCard[];
  /** priced with a source date within STALE_AFTER_DAYS */
  currentTotal: number;
  currentCount: number;
  /** priced, but the source date is older than STALE_AFTER_DAYS */
  staleTotal: number;
  staleCount: number;
  /** priced, with no source date */
  undatedTotal: number;
  undatedCount: number;
  /** no price from the source; excluded from every total */
  noPriceCount: number;
}

/** Cents-exact sum, so $0.29 + $0.30 never shows as $0.5899999. */
const addCents = (a: number, b: number) => Math.round(a * 100 + b * 100) / 100;

export function summarize(cards: CardSummary[], owned: Set<string>, now: Date): ChecklistSummary {
  const s: ChecklistSummary = {
    total: cards.length,
    ownedCount: 0,
    missing: [],
    currentTotal: 0,
    currentCount: 0,
    staleTotal: 0,
    staleCount: 0,
    undatedTotal: 0,
    undatedCount: 0,
    noPriceCount: 0,
  };
  for (const card of cards) {
    if (owned.has(card.id)) {
      s.ownedCount++;
      continue;
    }
    const state = priceState(card, now);
    s.missing.push({ card, state });
    if (state === 'current') {
      s.currentTotal = addCents(s.currentTotal, card.marketPrice!);
      s.currentCount++;
    } else if (state === 'stale') {
      s.staleTotal = addCents(s.staleTotal, card.marketPrice!);
      s.staleCount++;
    } else if (state === 'date-unknown') {
      s.undatedTotal = addCents(s.undatedTotal, card.marketPrice!);
      s.undatedCount++;
    } else s.noPriceCount++;
  }
  return s;
}

const VARIANT_LABELS: Record<string, string> = {
  normal: 'Normal',
  holofoil: 'Holofoil',
  reverseHolofoil: 'Reverse holofoil',
  '1stEditionHolofoil': '1st Edition holofoil',
  '1stEditionNormal': '1st Edition normal',
  unlimitedHolofoil: 'Unlimited holofoil',
};
export const variantLabel = (v: string | null) => (v ? VARIANT_LABELS[v] ?? v : 'Not reported');

/** Plain-text list a collector can paste into a message to a shop. */
export function shoppingList(setName: string, summary: ChecklistSummary): string {
  const lines = summary.missing.map(({ card, state }) => {
    const price =
      state === 'no-price' ? 'no price' : `$${card.marketPrice!.toFixed(2)}${state === 'stale' ? ' (stale)' : state === 'date-unknown' ? ' (date unknown)' : ''}`;
    return `#${card.number} ${card.name} · ${variantLabel(card.priceVariant)} · ${price}`;
  });
  return [`Missing from ${setName} (${summary.missing.length} cards):`, ...lines].join('\n');
}

/**
 * Synthetic sample collection for the public demo: owns every card numbered 1–150 except a handful, and none of the
 * secret rares. Clearly labelled as a sample wherever it is used.
 */
export const SAMPLE_SET_ID = 'sv3pt5';
export const SAMPLE_OWNED = '1-5,7-24,26-37,39-150';
