import { buildExpenseIntelligence } from '../utils/expenseIntelligence';
import type { ExpenseAccount, ExpenseCategory, ExpenseTransaction } from '../types/expense';

const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

const now = new Date(2026, 11, 11, 12, 0, 0);
const categories: ExpenseCategory[] = [
  { id: 'cat_food', name: 'Food', color: '#F8B195' },
  { id: 'cat_rent', name: 'Rent', color: '#93C5FD' },
];
const accounts: ExpenseAccount[] = [{
  id: 'cash',
  name: 'Cash',
  type: 'cash',
  balance: 10000,
  openingBalance: 10000,
  txnCountThisMonth: 0,
  monthlyChange: 0,
  statusType: 'positive',
}];
const transactions: ExpenseTransaction[] = [
  { id: 'rent', amount: 1000, type: 'expense', categoryId: 'cat_rent', accountId: 'cash', date: '2026-12-01' },
  { id: 'today-food', amount: 100, type: 'expense', categoryId: 'cat_food', accountId: 'cash', date: '2026-12-11' },
  { id: 'last-month-food', amount: 300, type: 'expense', categoryId: 'cat_food', accountId: 'cash', date: '2026-11-10' },
  { id: 'last-month-rent', amount: 1000, type: 'expense', categoryId: 'cat_rent', accountId: 'cash', date: '2026-11-01' },
];

const model = buildExpenseIntelligence({
  transactions,
  categories,
  accounts,
  savingsVaults: [],
  subscriptions: [],
  monthlyBudget: 3100,
  selectedMonth: '2026-12',
  currencyCode: 'INR',
  format: (value) => `₹${value}`,
  now,
});

assert(model.safeToSpend.spentToday === 100, 'spentToday');
assert(model.safeToSpend.daysIncludingToday === 21, 'daysIncludingToday');
assert(model.safeToSpend.daysAfterToday === 20, 'daysAfterToday');
assert(model.habit.lastCompletedDay === 10, 'habit excludes the in-progress day');
assert(model.budgetHealth.planTotal === 3100, 'budget health plan total');
assert(
  model.budgetHealth.projectedMonthEnd === model.currentMonth.projectedSpend,
  'budget health uses the canonical projection'
);
assert(model.safeToSpend.spentToday === 100, 'spentToday includes today\'s expense');
assert(model.safeToSpend.today === 0, 'today allowance subtracts today\'s expense');
assert(
  model.safeToSpend.today === Math.max(0, model.safeToSpend.dayStartAllowance - model.safeToSpend.spentToday),
  'today allowance relationship'
);
assert(
  model.safeToSpend.dailyPace > 0,
  'daily pace should be positive'
);
assert(
  model.safeToSpend.dailyPace === Math.round((model.safeToSpend.remainingThisMonth / model.safeToSpend.daysAfterToday) * 100) / 100,
  'daily pace relationship'
);
assert(model.cash.projected30DayCommitments >= 0, 'projected commitments');
assert(model.cash.projected30DayVariableSpend >= 0, 'projected variable spend');
assert(Math.abs(
  model.cash.projected30DayBalance - (
    model.cash.liquidBalance + model.income.nextExpected -
    model.cash.projected30DayCommitments - model.cash.projected30DayVariableSpend
  )
) < 0.01, '30-day reconciliation');

const learnedTransactions: ExpenseTransaction[] = Array.from({ length: 45 }, (_, index) => {
  const date = new Date(2026, 9, 28 + index, 12, 0, 0);
  return {
    id: `learned-${index}`,
    amount: index % 5 === 0 ? 320 : 180,
    type: 'expense',
    categoryId: 'cat_food',
    accountId: 'cash',
    date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
  };
});
const learnedModel = buildExpenseIntelligence({
  transactions: learnedTransactions,
  categories,
  accounts,
  savingsVaults: [],
  subscriptions: [],
  monthlyBudget: 10000,
  selectedMonth: '2026-12',
  currencyCode: 'INR',
  format: (value) => `₹${value}`,
  now,
});
assert(learnedModel.patterns.personalBaseline.everyday.samples >= 40, 'everyday range learns from history');
assert(
  learnedModel.patterns.personalBaseline.categoryBaselines.some((baseline) => baseline.weekday),
  'category weekday baseline is available'
);
assert(learnedModel.weeklySummary !== null, 'weekly learning summary needs enough history');

console.log('expense intelligence checks passed');
