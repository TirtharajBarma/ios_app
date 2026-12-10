import { analyzePersonalSpending } from '../utils/personalization';
import type { ExpenseCategory, ExpenseTransaction } from '../types/expense';

const now = new Date(2026, 9, 15, 13);
const categories: ExpenseCategory[] = [
  { id: 'cat_food', name: 'Food', color: '#fff' },
  { id: 'cat_travel', name: 'Travel', color: '#fff' },
];

const tx = (id: string, date: string, amount: number, categoryId = 'cat_food', merchant = 'Cafe'): ExpenseTransaction => ({
  id,
  date,
  amount,
  type: 'expense',
  categoryId,
  accountId: 'cash',
  merchant,
});

const format = (amount: number) => `₹${Math.round(amount)}`;
const ok = (condition: boolean, label: string) => {
  if (!condition) throw new Error(`FAIL: ${label}`);
};

const baseline = [
  tx('1', '2026-10-01', 100),
  tx('2', '2026-10-03', 100),
  tx('3', '2026-10-05', 100),
  tx('4', '2026-10-07', 100),
  tx('5', '2026-10-09', 100),
];
const spikeInsights = analyzePersonalSpending({
  transactions: [...baseline, tx('today', '2026-10-15', 400)],
  categories,
  now,
  format,
});
ok(spikeInsights.some((insight) => insight.id.startsWith('habit:spike:')), 'merchant spike detected');
ok(spikeInsights.some((insight) => insight.id.startsWith('habit:day-spike:')), 'daily spike detected');

const oneOffInsights = analyzePersonalSpending({
  transactions: [
    tx('old-1', '2026-08-20', 200, 'cat_food', 'Cafe'),
    tx('old-2', '2026-08-20', 200, 'cat_food', 'Cafe'),
    tx('old-3', '2026-08-20', 200, 'cat_food', 'Cafe'),
    tx('today', '2026-10-15', 1000, 'cat_food', 'Cafe'),
  ],
  categories,
  now,
  format,
});
ok(!oneOffInsights.some((insight) => insight.id.startsWith('habit:trend:')), 'one-day spend is not a trend');

const fixedInsights = analyzePersonalSpending({
  transactions: [...baseline, { ...tx('fixed', '2026-10-15', 10000, 'cat_food', 'Rent'), subscriptionId: 'recurring-rent' }],
  categories,
  now,
  format,
});
ok(fixedInsights.length === 0, 'recurring spend is excluded from habit warnings');

const trendInsights = analyzePersonalSpending({
  transactions: [
    tx('old-1', '2026-08-20', 300, 'cat_travel', 'Cab'),
    tx('old-2', '2026-08-22', 300, 'cat_travel', 'Cab'),
    tx('old-3', '2026-08-24', 300, 'cat_travel', 'Cab'),
    tx('new-1', '2026-10-01', 500, 'cat_travel', 'Cab'),
    tx('new-2', '2026-10-05', 500, 'cat_travel', 'Cab'),
    tx('new-3', '2026-10-10', 500, 'cat_travel', 'Cab'),
  ],
  categories,
  now,
  format,
});
ok(trendInsights.some((insight) => insight.id.startsWith('habit:trend:cat_travel:')), 'category trend detected');

const quietInsights = analyzePersonalSpending({
  transactions: [tx('a', '2026-10-10', 100), tx('b', '2026-10-12', 100), tx('c', '2026-10-15', 500)],
  categories,
  now,
  format,
});
ok(quietInsights.length === 0, 'insufficient history stays quiet');

const invalidDateInsights = analyzePersonalSpending({
  transactions: [
    tx('bad-1', '2026-02-30', 1000),
    tx('bad-2', '2026-02-30', 1000),
    tx('bad-3', '2026-02-30', 1000),
    tx('bad-4', '2026-02-30', 1000),
    tx('bad-5', '2026-02-30', 1000),
  ],
  categories,
  now,
  format,
});
ok(invalidDateInsights.length === 0, 'invalid dates are ignored');

console.log('personalization checks passed');
