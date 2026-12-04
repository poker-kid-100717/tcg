import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { CardSummary, SetDetail } from '../api/types';
import { mockApi, renderRoute } from '../test-utils';
import ChecklistPage from './ChecklistPage';

const today = new Date().toISOString().slice(0, 10);
const card = (number: string, name: string, marketPrice: number | null, pricesUpdated: string | null = today): CardSummary => ({
  id: `sv3pt5-${number}`,
  name,
  number,
  rarity: 'Common',
  imageUrl: null,
  setId: 'sv3pt5',
  setName: '151',
  marketPrice,
  priceVariant: marketPrice === null ? null : 'holofoil',
  tcgplayerUrl: null,
  pricesUpdated,
});

const detail: SetDetail = {
  set: { id: 'sv3pt5', name: '151', series: 'Scarlet & Violet', releaseDate: '2023-09-22', printedTotal: 165, total: 207, logoUrl: null, symbolUrl: null },
  stats: { cardCount: 5, pricedCount: 4, totalMarketValue: 0, mostValuable: null },
  cards: [card('1', 'Bulbasaur', 0.29), card('2', 'Ivysaur', 0.3), card('3', 'Venusaur', 2.5, '2020-01-01'), card('4', 'Charmander', null), card('199', 'Charizard ex', 323.37)],
};
const sets = [{ ...detail.set }];

const summary = () => within(screen.getByTestId('summary'));
const missingRows = () => within(screen.getByRole('region', { name: 'Missing cards' })).getAllByRole('row', { hidden: true }).slice(1) as HTMLTableRowElement[];

describe('ChecklistPage', () => {
  beforeEach(() => mockApi({ '/api/sets': sets, '/api/sets/sv3pt5': detail }));

  it('lists missing cards and totals only current prices', async () => {
    renderRoute('/checklist/sv3pt5?owned=1-2', '/checklist/:setId', <ChecklistPage />);
    expect(await screen.findByText('3 of 5')).toBeInTheDocument();
    expect(summary().getByText('$323.37')).toBeInTheDocument(); // Charizard only; Venusaur is stale, Charmander has no price
    expect(summary().getByText('$2.50')).toBeInTheDocument(); // stale shown separately
    expect(missingRows().map((r) => r.cells[0].textContent)).toEqual(['3', '4', '199']);
    const charmander = missingRows()[1];
    expect(within(charmander).getByText('No price')).toBeInTheDocument();
    expect(within(charmander).queryByText('$0.00')).not.toBeInTheDocument();
    expect(within(missingRows()[0]).getByText(/Stale/)).toBeInTheDocument();
  });

  it('updates the result when the owned list changes', async () => {
    const user = userEvent.setup();
    renderRoute('/checklist/sv3pt5?owned=1-2', '/checklist/:setId', <ChecklistPage />);
    await screen.findByText('3 of 5');
    const input = screen.getByLabelText('Collector numbers you own');
    await user.clear(input);
    await user.type(input, '1-4, 199');
    await user.click(screen.getByRole('button', { name: 'Check' }));
    expect(await screen.findByText('0 of 5')).toBeInTheDocument();
    expect(screen.getByText('Nothing missing. That set is complete.')).toBeInTheDocument();
  });

  it('marks a row owned from the table', async () => {
    const user = userEvent.setup();
    renderRoute('/checklist/sv3pt5?owned=1-2', '/checklist/:setId', <ChecklistPage />);
    await screen.findByText('3 of 5');
    await user.click(within(missingRows()[2]).getByRole('button', { name: 'Mark owned' }));
    expect(await screen.findByText('2 of 5')).toBeInTheDocument();
    expect(summary().getByText('$0.00')).toBeInTheDocument(); // no current-priced card left to buy
  });

  it('with nothing entered everything is missing, and unknown numbers are reported', async () => {
    renderRoute('/checklist/sv3pt5?owned=2,999,abc', '/checklist/:setId', <ChecklistPage />);
    expect(await screen.findByText('4 of 5')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Not in this set: 999, abc');
  });

  it('a failed price lookup shows an error, never $0 or unavailable', async () => {
    mockApi({ '/api/sets': sets, '/api/sets/sv3pt5': 503 });
    renderRoute('/checklist/sv3pt5?owned=1', '/checklist/:setId', <ChecklistPage />);
    expect(await screen.findByText("Prices didn't load")).toBeInTheDocument();
    expect(screen.queryByTestId('summary')).not.toBeInTheDocument();
    expect(screen.queryByText('$0.00')).not.toBeInTheDocument();
  });
});
