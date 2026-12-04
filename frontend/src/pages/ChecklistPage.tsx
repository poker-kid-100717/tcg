import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';

import { useSet, useSets } from '../api/hooks';
import { ErrorState, Loading } from '../components/States';
import {
  SAMPLE_OWNED,
  SAMPLE_SET_ID,
  STALE_AFTER_DAYS,
  formatOwned,
  parseOwned,
  shoppingList,
  summarize,
  variantLabel,
  type PriceState,
} from '../lib/checklist';
import { formatDate, formatPrice } from '../lib/format';

const STATE_LABEL: Record<PriceState, string> = {
  current: 'Current',
  stale: `Stale (over ${STALE_AFTER_DAYS} days)`,
  'date-unknown': 'Date unknown',
  'no-price': 'No price',
};
const STATE_CLASS: Record<PriceState, string> = {
  current: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  stale: 'bg-amber-50 text-amber-800 ring-amber-200',
  'date-unknown': 'bg-slate-100 text-slate-700 ring-slate-200',
  'no-price': 'bg-rose-50 text-rose-800 ring-rose-200',
};

/**
 * Signed-out set checklist: paste the collector numbers you own, see what is missing and what the priced cards cost.
 * The owned list lives in the URL (?owned=1-20,25), so a refresh or a shared link shows the same result.
 */
export default function ChecklistPage() {
  const { setId = SAMPLE_SET_ID } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const sets = useSets();
  const set = useSet(setId);
  const ownedParam = params.get('owned') ?? '';
  const isSample = params.get('sample') === '1';
  const [draft, setDraft] = useState(ownedParam);
  const [copied, setCopied] = useState(false);
  useEffect(() => setDraft(ownedParam), [ownedParam, setId]);

  const cards = set.data?.cards ?? [];
  const parsed = useMemo(() => parseOwned(ownedParam, cards), [ownedParam, cards]);
  const summary = useMemo(() => summarize(cards, parsed.owned, new Date()), [cards, parsed]);

  const apply = (owned: string, sample = false) => {
    const next = new URLSearchParams();
    if (owned.trim()) next.set('owned', owned.trim());
    if (sample) next.set('sample', '1');
    setParams(next, { replace: false });
    setCopied(false);
  };
  const toggle = (id: string) => {
    const owned = new Set(parsed.owned);
    if (owned.has(id)) owned.delete(id);
    else owned.add(id);
    apply(formatOwned(owned, cards));
  };
  const copyList = async () => {
    if (!set.data) return;
    try {
      await navigator.clipboard.writeText(shoppingList(set.data.set.name, summary));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="container-custom grid gap-6 py-8 sm:py-10">
      <header className="grid gap-2">
        <p className="eyebrow">Set checklist · no account needed</p>
        <h1 className="text-3xl sm:text-4xl">What am I missing, and what will it cost?</h1>
        <p className="max-w-3xl text-slate-600">
          Pick a set, paste the collector numbers you own, and get the missing cards with their latest market price,
          variant and price date. Cards without a price are listed but never counted as $0.
        </p>
      </header>

      <section className="panel grid gap-4 p-5" aria-label="Your collection">
        <div className="grid gap-4 md:grid-cols-[minmax(0,320px)_1fr]">
          <label className="grid gap-1 text-sm font-medium">
            Set
            <select
              className="rounded-md border border-slate-300 bg-white px-3 py-2"
              value={setId}
              onChange={(e) => navigate(`/checklist/${encodeURIComponent(e.target.value)}`)}
              disabled={sets.isPending}
            >
              {sets.data ? (
                sets.data.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.series})
                  </option>
                ))
              ) : (
                <option value={setId}>{setId}</option>
              )}
            </select>
          </label>
          <form
            className="grid gap-1 text-sm font-medium"
            onSubmit={(e) => {
              e.preventDefault();
              apply(draft);
            }}
          >
            <label htmlFor="owned">Collector numbers you own</label>
            <div className="flex flex-wrap gap-2">
              <input
                id="owned"
                className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 font-mono"
                placeholder="e.g. 1-25, 31, 44, 199"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                autoComplete="off"
              />
              <button type="submit" className="btn bg-pokemon-pokeblue text-white hover:brightness-110">
                Check
              </button>
            </div>
            <span className="font-normal text-slate-500">Ranges, commas and spaces all work. Tap a row below to mark it owned.</span>
          </form>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            className="btn border border-slate-300 bg-white hover:bg-slate-50"
            onClick={() => (setId === SAMPLE_SET_ID ? apply(SAMPLE_OWNED, true) : navigate(`/checklist/${SAMPLE_SET_ID}?owned=${SAMPLE_OWNED}&sample=1`))}
          >
            Load the sample collection (151)
          </button>
          {ownedParam && (
            <button type="button" className="btn border border-slate-300 bg-white hover:bg-slate-50" onClick={() => apply('')}>
              Clear
            </button>
          )}
          {isSample && (
            <span className="rounded bg-amber-50 px-2 py-1 text-amber-800 ring-1 ring-amber-200">
              Sample collection: a made-up owned list for demonstration
            </span>
          )}
        </div>
        {parsed.unmatched.length > 0 && (
          <p role="alert" className="rounded-md bg-rose-50 px-3 py-2 text-sm text-rose-800">
            Not in this set: {parsed.unmatched.slice(0, 12).join(', ')}
            {parsed.unmatched.length > 12 ? ` and ${parsed.unmatched.length - 12} more` : ''}. Those entries were ignored.
          </p>
        )}
      </section>

      {set.isPending && <Loading label="Loading the set and its prices…" />}
      {set.error && (
        <div>
          <ErrorState error={set.error} onRetry={() => set.refetch()} />
          <p className="text-center text-sm text-slate-500">
            Nothing is shown as $0 or unavailable while prices cannot be loaded.
          </p>
        </div>
      )}

      {set.data && (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Summary" data-testid="summary">
            <Stat label="Missing" value={`${summary.missing.length} of ${summary.total}`} sub={`You own ${summary.ownedCount}`} />
            <Stat
              label="Cost to complete (current prices)"
              value={formatPrice(summary.currentTotal)}
              sub={`${summary.currentCount} card${summary.currentCount === 1 ? '' : 's'} priced in the last ${STALE_AFTER_DAYS} days`}
              strong
            />
            <Stat
              label="Older or undated prices"
              value={formatPrice(summary.staleTotal + summary.undatedTotal)}
              sub={`${summary.staleCount} stale · ${summary.undatedCount} date unknown · not in the total`}
            />
            <Stat label="No price" value={String(summary.noPriceCount)} sub="Listed, never counted as $0" />
          </section>

          <section className="panel overflow-hidden" aria-label="Missing cards">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
              <h2 className="text-xl">
                Missing from {set.data.set.name} <span className="text-slate-500">({summary.missing.length})</span>
              </h2>
              <button
                type="button"
                className="btn border border-slate-300 bg-white hover:bg-slate-50"
                onClick={copyList}
                disabled={summary.missing.length === 0}
              >
                {copied ? 'Copied' : 'Copy shopping list'}
              </button>
            </div>
            {summary.missing.length === 0 ? (
              <p className="p-6 text-slate-600">Nothing missing. That set is complete.</p>
            ) : (
              <>
              <ul className="divide-y divide-slate-100 md:hidden" aria-label="Missing cards (list)">
                {summary.missing.map(({ card, state }) => (
                  <li key={card.id} className="grid grid-cols-[auto_1fr_auto] items-start gap-x-3 gap-y-1 p-4 text-sm">
                    <span className="font-mono text-slate-500">#{card.number}</span>
                    <Link to={`/cards/${card.id}`} className="font-medium hover:underline">
                      {card.name}
                    </Link>
                    <span className="text-right font-mono font-semibold">{state === 'no-price' ? '—' : formatPrice(card.marketPrice)}</span>
                    <span />
                    <span className="text-xs text-slate-500">
                      {variantLabel(card.priceVariant)} · {card.pricesUpdated ? formatDate(card.pricesUpdated, 'short') : 'date not reported'}
                    </span>
                    <span className={`justify-self-end rounded px-2 py-0.5 text-xs ring-1 ${STATE_CLASS[state]}`}>{STATE_LABEL[state]}</span>
                    <span />
                    <button type="button" className="justify-self-start text-pokemon-blue hover:underline" onClick={() => toggle(card.id)}>
                      Mark owned
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2">#</th>
                      <th className="px-4 py-2">Card</th>
                      <th className="px-4 py-2">Variant priced</th>
                      <th className="px-4 py-2 text-right">Market price</th>
                      <th className="px-4 py-2">Price date</th>
                      <th className="px-4 py-2">Status</th>
                      <th className="px-4 py-2"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.missing.map(({ card, state }) => (
                      <tr key={card.id} className="border-t border-slate-100">
                        <td className="px-4 py-2 font-mono">{card.number}</td>
                        <td className="px-4 py-2">
                          <Link to={`/cards/${card.id}`} className="font-medium hover:underline">
                            {card.name}
                          </Link>
                          {card.rarity && <span className="block text-xs text-slate-500">{card.rarity}</span>}
                        </td>
                        <td className="px-4 py-2">{variantLabel(card.priceVariant)}</td>
                        <td className="px-4 py-2 text-right font-mono">{state === 'no-price' ? '—' : formatPrice(card.marketPrice)}</td>
                        <td className="px-4 py-2">{card.pricesUpdated ? formatDate(card.pricesUpdated, 'short') : 'Not reported'}</td>
                        <td className="px-4 py-2">
                          <span className={`rounded px-2 py-0.5 text-xs ring-1 ${STATE_CLASS[state]}`}>{STATE_LABEL[state]}</span>
                        </td>
                        <td className="px-4 py-2 text-right">
                          <button type="button" className="text-pokemon-blue hover:underline" onClick={() => toggle(card.id)}>
                            Mark owned
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>

          <section className="grid gap-1 text-sm text-slate-600" aria-label="About these prices">
            <p>
              <strong>Source:</strong> TCGplayer market price as published through the Pokémon TCG API, for the variant shown.
              Condition is not reported by the source. TCG Signal caches set prices for up to an hour; the price date shows when the source last updated each card.
            </p>
            <p>
              <strong>Scope:</strong> one copy of each collector number. Reverse holo and other alternate printings of the
              same number are not tracked separately.
            </p>
            <p>TCG Signal is an independent project, not affiliated with or endorsed by Nintendo, The Pokémon Company or TCGplayer.</p>
          </section>
        </>
      )}
    </div>
  );
}

function Stat({ label, value, sub, strong = false }: { label: string; value: string; sub: string; strong?: boolean }) {
  return (
    <div className={`panel grid gap-1 p-4 ${strong ? 'ring-2 ring-pokemon-blue' : ''}`}>
      <span className="text-xs uppercase tracking-wide text-slate-500">{label}</span>
      <span className="text-2xl font-semibold tabular-nums">{value}</span>
      <span className="text-xs text-slate-500">{sub}</span>
    </div>
  );
}
