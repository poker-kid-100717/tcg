import { describe, expect, it } from 'vitest';

import type { CardSummary } from '../api/types';
import { formatOwned, normalizeNumber, parseOwned, priceState, shoppingList, summarize } from './checklist';

const card = (number: string, marketPrice: number | null, pricesUpdated: string | null = '2026-12-03', extra: Partial<CardSummary> = {}): CardSummary => ({
  id: `s-${number}`,
  name: `Card ${number}`,
  number,
  rarity: null,
  imageUrl: null,
  setId: 's',
  setName: 'Sample',
  marketPrice,
  priceVariant: 'normal',
  tcgplayerUrl: null,
  pricesUpdated,
  ...extra,
});

const NOW = new Date('2026-12-04T12:00:00Z');
const cards = [card('1', 0.29), card('2', 0.3), card('3', 12.5, '2026-11-01'), card('4', null), card('5', 3, null), card('TG05', 40)];

describe('parseOwned', () => {
  it('reads numbers, ranges and mixed separators', () => {
    const r = parseOwned('1, 3-4;\nTG5', cards);
    expect([...r.owned].sort()).toEqual(['s-1', 's-3', 's-4', 's-TG05']);
    expect(r.unmatched).toEqual([]);
  });

  it('reports tokens that match nothing instead of ignoring them', () => {
    const r = parseOwned('2 999 abc 500-600', cards);
    expect([...r.owned]).toEqual(['s-2']);
    expect(r.unmatched).toEqual(['999', 'abc', '500-600']);
  });

  it('empty input owns nothing', () => {
    expect(parseOwned('   ', cards).owned.size).toBe(0);
  });

  it('normalizes leading zeros and case', () => {
    expect(normalizeNumber('007')).toBe('7');
    expect(normalizeNumber('TG05')).toBe('tg5');
  });

  it('formatOwned round-trips through parseOwned', () => {
    const owned = parseOwned('1-3,5,TG05', cards).owned;
    const text = formatOwned(owned, cards);
    expect(text).toBe('1-3,5,TG05');
    expect(parseOwned(text, cards).owned).toEqual(owned);
  });
});

describe('priceState', () => {
  it('keeps no-price, stale, undated and current apart', () => {
    expect(priceState(card('x', null), NOW)).toBe('no-price');
    expect(priceState(card('x', 0, '2026-12-03'), NOW)).toBe('current');
    expect(priceState(card('x', 1, '2026-11-01'), NOW)).toBe('stale');
    expect(priceState(card('x', 1, null), NOW)).toBe('date-unknown');
    expect(priceState(card('x', 1, 'not-a-date'), NOW)).toBe('date-unknown');
  });
});

describe('summarize', () => {
  it('totals only priced cards and never turns a missing price into zero', () => {
    const s = summarize(cards, new Set(['s-1']), NOW);
    expect(s.ownedCount).toBe(1);
    expect(s.missing.map((m) => m.card.number)).toEqual(['2', '3', '4', '5', 'TG05']);
    expect(s.currentTotal).toBe(40.3);
    expect(s.currentCount).toBe(2);
    expect(s.staleTotal).toBe(12.5);
    expect(s.staleCount).toBe(1);
    expect(s.undatedTotal).toBe(3);
    expect(s.noPriceCount).toBe(1);
  });

  it('adds in cents', () => {
    const s = summarize([card('1', 0.1), card('2', 0.2)], new Set(), NOW);
    expect(s.currentTotal).toBe(0.3);
  });

  it('a complete collection has nothing missing', () => {
    const s = summarize(cards, new Set(cards.map((c) => c.id)), NOW);
    expect(s.missing).toEqual([]);
    expect(s.currentTotal).toBe(0);
  });

  it('shopping list labels every state', () => {
    const text = shoppingList('Sample', summarize(cards, new Set(), NOW));
    expect(text).toContain('#4 Card 4 · Normal · no price');
    expect(text).toContain('#3 Card 3 · Normal · $12.50 (stale)');
    expect(text).toContain('#5 Card 5 · Normal · $3.00 (date unknown)');
  });
});
