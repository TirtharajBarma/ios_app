import type { ExpenseAccount, ExpenseCategory, ExpenseTransaction, SavingsVault } from '@/types/expense';
import type { Subscription } from '@/types/subscription';
import { isFixedCommitmentCategory } from '@/utils/coachInsight';
import { convertCurrency } from '@/utils/currency';
import { getSubscriptionActivePrice, toLocalDateString } from '@/utils/date';

const DAY_MS = 86_400_000;
const MONTH_KEYS = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

export type OutlookRisk = 'clear' | 'watch' | 'danger';
export type OutlookConfidence = 'starting' | 'emerging' | 'confident';

export interface IntelligenceRecommendation {
  id: string;
  priority: number;
  severity: OutlookRisk | 'opportunity';
  kind: 'forecast' | 'income' | 'habit' | 'goal' | 'buffer' | 'positive';
  title: string;
  body: string;
  categoryId?: string;
}

export interface ExpenseIntelligenceInput {
  transactions: ExpenseTransaction[];
  categories: ExpenseCategory[];
  accounts: ExpenseAccount[];
  savingsVaults: SavingsVault[];
  subscriptions: Subscription[];
  monthlyBudget: number;
  categoryBudgets?: Record<string, number>;
  selectedMonth: string;
  currencyCode?: string;
  format: (amount: number) => string;
  now?: Date;
}

export interface ExpenseIntelligenceModel {
  monthKey: string;
  isCurrentMonth: boolean;
  confidence: OutlookConfidence;
  observedDays: number;
  observedMonths: number;
  currentMonth: {
    spent: number;
    variableSpent: number;
    fixedSpent: number;
    income: number;
    daysElapsed: number;
    daysRemaining: number;
    budget: number;
    projectedSpend: number;
  };
  income: {
    currentMonth: number;
    typicalMonthly: number;
    observedMonths: number;
    nextExpected: number;
    nextExpectedDate?: string;
  };
  commitments: {
    upcoming: number;
    subscriptions: number;
    fixedCategories: number;
    cardDues: number;
    afterPayday: number;
    nextMonthFixed: number;
  };
  upcomingItems: {
    id: string;
    label: string;
    amount: number;
    date?: string;
    kind: 'subscription' | 'card' | 'regular';
  }[];
  afterPaydayItems: {
    id: string;
    label: string;
    amount: number;
    date?: string;
    kind: 'subscription' | 'card' | 'regular';
  }[];
  cash: {
    liquidBalance: number;
    bufferTarget: number;
    bufferRemaining: number;
    projected30DayBalance: number;
    risk: OutlookRisk;
    bufferBreakdown: {
      fixedMonthly: number;
      recurringMonthly: number;
      leanEverydayMonthly: number;
      usualVariableMonthly: number;
      halfVariableMonthly: number;
    };
  };
  safeToSpend: {
    today: number;
    remainingThisMonth: number;
  };
  goals: {
    totalTarget: number;
    totalSaved: number;
    monthlyTarget: number;
    progressPercent: number;
    needsAttention: boolean;
  };
  receivables: {
    owedToYou: number;
    youOwe: number;
    pendingPeopleCount: number;
    topBorrower?: { name: string; amount: number };
  };
  microHabit: {
    label: string;
    count: number;
    total14d: number;
    monthlyPace: number;
  } | null;
  safeSweep: {
    amount: number;
    vaultId: string;
    vaultName: string;
    reason: string;
  } | null;
  patterns: {
    dailyRate: number;
    recentDailyRate: number;
    longTermDailyRate: number;
    weekendRatio: number;
    topCategoryTrend?: { categoryId: string; name: string; percent: number; current: number; previous: number };
  };
  spendingPath: {
    day: number;
    actual: number;
    usual: number;
    forecast: number | null;
    dayVariable: number;
    dayFixed: number;
  }[];
  recommendations: IntelligenceRecommendation[];
}

interface DayBucket {
  total: number;
  variable: number;
  fixed: number;
}

interface MonthBucket {
  variable: number;
  fixed: number;
  fixedNoSub: number;
  income: number;
  daysInMonth: number;
}

const roundMoney = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

const parseDateOnly = (value?: string): Date | null => {
  const raw = String(value || '').slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.getFullYear() === Number(match[1]) &&
    date.getMonth() === Number(match[2]) - 1 &&
    date.getDate() === Number(match[3])
    ? date
    : null;
};

const dayNumber = (date: Date): number =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

const monthKeyOfDate = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

const daysInMonth = (year: number, monthIndex: number): number =>
  new Date(year, monthIndex + 1, 0).getDate();

const parseMonthKey = (value: string, fallback: Date): string => {
  const raw = String(value || '').trim().toLowerCase();
  const numeric = raw.match(/^(\d{4})-(\d{1,2})$/);
  if (numeric) {
    const month = Math.min(12, Math.max(1, Number(numeric[2])));
    return `${numeric[1]}-${String(month).padStart(2, '0')}`;
  }
  const year = raw.match(/\b(\d{4})\b/)?.[1] || String(fallback.getFullYear());
  const monthIndex = MONTH_KEYS.findIndex((month) => raw.includes(month));
  return `${year}-${String(monthIndex >= 0 ? monthIndex + 1 : fallback.getMonth() + 1).padStart(2, '0')}`;
};

const amountOf = (transaction: ExpenseTransaction): number =>
  Math.max(0, transaction.split?.yourShare ?? transaction.amount ?? 0);

const isSalaryIncome = (transaction: ExpenseTransaction): boolean =>
  transaction.type === 'income' &&
  (transaction.categoryId === 'cat_salary' || !transaction.categoryId) &&
  ![
    'cat_refund',
    'cat_bonus',
    'cat_other_inc',
    'cat_split_return',
    'cat_debt_repayment',
  ].includes(transaction.categoryId) &&
  !transaction.settledTxId?.startsWith('split_settle:') &&
  !transaction.settledTxId?.startsWith('debt_settle:');

const budgetExpenseAmount = (transaction: ExpenseTransaction): number => {
  if (
    transaction.type !== 'expense' ||
    transaction.categoryId === 'cat_debt_repayment' ||
    transaction.excludeFromBudget ||
    (transaction.vaultId && !transaction.goalFundedAmount)
  ) return 0;
  return Math.max(0, amountOf(transaction) - (transaction.goalFundedAmount || 0));
};

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

const activeSubscriptionPrice = (subscription: Subscription, currencyCode: string): number => {
  const price = getSubscriptionActivePrice(subscription);
  return subscription.currency && subscription.currency.toUpperCase() !== currencyCode.toUpperCase()
    ? convertCurrency(price, subscription.currency, currencyCode)
    : price;
};

const monthlyEquivalent = (subscription: Subscription, currencyCode: string): number => {
  const price = activeSubscriptionPrice(subscription, currencyCode);
  const cycle = String(subscription.billingCycle || '').toLowerCase();
  if (cycle.includes('week')) return price * 52 / 12;
  if (cycle.includes('year')) return price / 12;
  if (cycle.includes('quarter')) return price / 3;
  if (cycle.includes('custom')) return price / Math.max(1, subscription.customIntervalMonths || 1);
  return price;
};

const addToMonth = (map: Map<string, MonthBucket>, key: string, field: keyof MonthBucket, value: number): void => {
  const [year, month] = key.split('-').map(Number);
  const current = map.get(key) || {
    variable: 0,
    fixed: 0,
    fixedNoSub: 0,
    income: 0,
    daysInMonth: daysInMonth(year, month - 1),
  };
  if (field === 'variable' || field === 'fixed' || field === 'fixedNoSub' || field === 'income') current[field] += value;
  map.set(key, current);
};

const futureDateForDay = (now: Date, day: number): Date => {
  const candidate = new Date(now.getFullYear(), now.getMonth(), Math.min(day, daysInMonth(now.getFullYear(), now.getMonth())), 12);
  if (candidate <= now) {
    return new Date(now.getFullYear(), now.getMonth() + 1, Math.min(day, daysInMonth(now.getFullYear(), now.getMonth() + 1)), 12);
  }
  return candidate;
};

const incomeMonthKey = (transaction: ExpenseTransaction, date: Date): string =>
  transaction.allocatedMonth ? parseMonthKey(transaction.allocatedMonth, date) : monthKeyOfDate(date);

export function buildExpenseIntelligence(input: ExpenseIntelligenceInput): ExpenseIntelligenceModel {
  const now = input.now || new Date();
  const today = dayNumber(now);
  const currentMonthKey = monthKeyOfDate(now);
  const monthKey = parseMonthKey(input.selectedMonth, now);
  const [targetYear, targetMonthNumber] = monthKey.split('-').map(Number);
  const targetMonthIndex = targetMonthNumber - 1;
  const isCurrentMonth = monthKey === currentMonthKey;
  const targetDays = daysInMonth(targetYear, targetMonthIndex);
  const daysElapsed = isCurrentMonth ? now.getDate() : targetDays;
  const daysRemaining = Math.max(0, targetDays - daysElapsed);
  const categoryById = new Map(input.categories.map((category) => [category.id, category]));
  const recentStart = today - 365;
  const dayBuckets = new Map<number, DayBucket>();
  const monthBuckets = new Map<string, MonthBucket>();
  const monthExpenseByCategory = new Map<string, Map<string, number>>();
  const salaryByMonth = new Map<string, number>();
  const salaryDays: number[] = [];
  const observedDays = new Set<number>();

  for (const transaction of input.transactions) {
    const date = parseDateOnly(transaction.date);
    if (!date) continue;
    const transactionDay = dayNumber(date);
    const transactionMonth = monthKeyOfDate(date);
    const expense = budgetExpenseAmount(transaction);
    if (expense > 0 && transactionDay <= today && transactionDay >= recentStart) {
      const category = categoryById.get(transaction.categoryId);
      const fixed = Boolean(transaction.subscriptionId || isFixedCommitmentCategory(category));
      const bucket = dayBuckets.get(transactionDay) || { total: 0, variable: 0, fixed: 0 };
      bucket.total += expense;
      if (fixed) bucket.fixed += expense;
      else bucket.variable += expense;
      dayBuckets.set(transactionDay, bucket);
      observedDays.add(transactionDay);
      // Subscription-linked charges are already represented by the separate
      // subscription forecast. Keep them out of the category baseline so a
      // recurring charge is not reserved twice as a fixed category expense.
      if (!transaction.subscriptionId) {
        const categoryMonths = monthExpenseByCategory.get(transaction.categoryId) || new Map<string, number>();
        categoryMonths.set(transactionMonth, (categoryMonths.get(transactionMonth) || 0) + expense);
        monthExpenseByCategory.set(transaction.categoryId, categoryMonths);
        if (fixed) addToMonth(monthBuckets, transactionMonth, 'fixedNoSub', expense);
      }
      addToMonth(monthBuckets, transactionMonth, fixed ? 'fixed' : 'variable', expense);
    }

    if (isSalaryIncome(transaction) && transactionDay <= today && transactionDay >= recentStart) {
      const income = Math.max(0, transaction.amount || 0);
      if (income > 0) {
        const salaryMonth = incomeMonthKey(transaction, date);
        salaryByMonth.set(salaryMonth, (salaryByMonth.get(salaryMonth) || 0) + income);
        salaryDays.push(date.getDate());
        addToMonth(monthBuckets, salaryMonth, 'income', income);
        observedDays.add(transactionDay);
      }
    }
  }

  const completeMonths = [...monthBuckets.entries()]
    .filter(([key]) => key !== currentMonthKey)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-6);
  const observedMonths = salaryByMonth.size;
  const typicalMonthly = median([...salaryByMonth.values()].filter((value) => value > 0));
  const salaryDay = salaryDays.length >= 2 ? Math.round(median(salaryDays)) : undefined;
  const historySpan = observedDays.size > 0 ? Math.max(...observedDays) - Math.min(...observedDays) + 1 : 0;
  const confidence: OutlookConfidence = historySpan >= 90 && observedDays.size >= 45
    ? 'confident'
    : historySpan >= 30 && observedDays.size >= 14
    ? 'emerging'
    : 'starting';

  const targetDailyTotals = new Map<number, number>();
  const targetDailyVariable = new Map<number, number>();
  const targetDailyFixed = new Map<number, number>();
  const targetExpenses = input.transactions.reduce((result, transaction) => {
    const date = parseDateOnly(transaction.date);
    if (!date || dayNumber(date) > today || monthKeyOfDate(date) !== monthKey) return result;
    const expense = budgetExpenseAmount(transaction);
    if (expense <= 0) return result;
    const dom = date.getDate();
    targetDailyTotals.set(dom, (targetDailyTotals.get(dom) || 0) + expense);
    const category = categoryById.get(transaction.categoryId);
    const fixed = Boolean(transaction.subscriptionId || isFixedCommitmentCategory(category));
    result.spent += expense;
    if (fixed) {
      result.fixed += expense;
      targetDailyFixed.set(dom, (targetDailyFixed.get(dom) || 0) + expense);
    } else {
      result.variable += expense;
      targetDailyVariable.set(dom, (targetDailyVariable.get(dom) || 0) + expense);
    }
    return result;
  }, { spent: 0, variable: 0, fixed: 0 });

  const currentMonthIncome = input.transactions.reduce((total, transaction) => {
    const date = parseDateOnly(transaction.date);
    return date && dayNumber(date) <= today && incomeMonthKey(transaction, date) === monthKey && isSalaryIncome(transaction)
      ? total + Math.max(0, transaction.amount || 0)
      : total;
  }, 0);

  const currentDayRates = (days: number): number => {
    const start = today - days + 1;
    const total = [...dayBuckets.entries()]
      .filter(([day]) => day >= start && day <= today)
      .reduce((value, [, bucket]) => value + bucket.variable, 0);
    return total / Math.max(1, days);
  };
  const recentDailyRate = currentDayRates(14);
  const mediumDailyRate = currentDayRates(30);
  const longTermDailyRate = currentDayRates(90);
  const completeMonthDailyRates = completeMonths
    .map(([, bucket]) => bucket.variable / Math.max(1, bucket.daysInMonth))
    .filter((value) => value > 0);
  const completeMonthSpendRates = completeMonths
    .map(([, bucket]) => (bucket.variable + bucket.fixed) / Math.max(1, bucket.daysInMonth))
    .filter((value) => value > 0);
  const historicalDailyRate = median(completeMonthDailyRates);
  const dailyRate = confidence === 'confident'
    ? (recentDailyRate * 0.5) + (mediumDailyRate * 0.3) + ((historicalDailyRate || longTermDailyRate) * 0.2)
    : confidence === 'emerging'
    ? (recentDailyRate * 0.65) + (mediumDailyRate * 0.35)
    : (recentDailyRate || mediumDailyRate || historicalDailyRate || longTermDailyRate);
  const usualDailySpend = median(completeMonthSpendRates) || dailyRate;

  // Compare average variable spend per calendar day, not per transaction. A
  // day with three small purchases should not look more expensive than a day
  // with one large purchase merely because it has more rows.
  const variableByWeekday = Array.from({ length: 7 }, () => [] as number[]);
  for (const [day, bucket] of dayBuckets) {
    variableByWeekday[new Date(day * DAY_MS).getUTCDay()].push(bucket.variable);
  }
  const weekdayRate = variableByWeekday.map((values) => values.length >= 3 ? sum(values) / values.length : 0);
  const averageWeekday = sum(weekdayRate.slice(1, 6).filter(Boolean)) / Math.max(1, weekdayRate.slice(1, 6).filter(Boolean).length);
  const averageWeekend = sum([weekdayRate[0], weekdayRate[6]].filter(Boolean)) / Math.max(1, [weekdayRate[0], weekdayRate[6]].filter(Boolean).length);
  const weekendRatio = averageWeekday > 0 && averageWeekend > 0 ? averageWeekend / averageWeekday : 1;

  const spendForFutureDay = (date: Date): number => {
    const dayRate = weekdayRate[date.getDay()];
    return dayRate > 0 ? (dayRate * 0.6) + (dailyRate * 0.4) : dailyRate;
  };
  let remainingVariableForecast = 0;
  if (isCurrentMonth) {
    for (let offset = 1; offset <= daysRemaining; offset += 1) {
      remainingVariableForecast += spendForFutureDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12));
    }
  }

  const targetCategoryTotals = new Map<string, number>();
  const currentMonthCategoryTotals = new Map<string, number>();
  const previousSameDaysCategoryTotals = new Map<string, number>();
  const comparisonPreviousMonthKey = monthKeyOfDate(new Date(now.getFullYear(), now.getMonth() - 1, 1, 12));
  for (const transaction of input.transactions) {
    const date = parseDateOnly(transaction.date);
    if (!date || dayNumber(date) > today || monthKeyOfDate(date) !== monthKey) continue;
    const expense = budgetExpenseAmount(transaction);
    if (expense > 0) targetCategoryTotals.set(transaction.categoryId, (targetCategoryTotals.get(transaction.categoryId) || 0) + expense);
  }
  for (const transaction of input.transactions) {
    const date = parseDateOnly(transaction.date);
    if (!date) continue;
    const transactionDay = dayNumber(date);
    const expense = budgetExpenseAmount(transaction);
    if (expense <= 0) continue;
    const transactionMonth = monthKeyOfDate(date);
    if (transactionMonth === currentMonthKey && transactionDay <= today) {
      currentMonthCategoryTotals.set(transaction.categoryId, (currentMonthCategoryTotals.get(transaction.categoryId) || 0) + expense);
    } else if (transactionMonth === comparisonPreviousMonthKey && date.getDate() <= now.getDate()) {
      previousSameDaysCategoryTotals.set(transaction.categoryId, (previousSameDaysCategoryTotals.get(transaction.categoryId) || 0) + expense);
    }
  }

  const salaryDateThisMonth = salaryDay !== undefined
    ? new Date(now.getFullYear(), now.getMonth(), Math.min(salaryDay, targetDays), 12)
    : undefined;
  const salaryIsLate = Boolean(salaryDateThisMonth && salaryDateThisMonth.getTime() + 3 * DAY_MS < now.getTime());
  const expectedIncomeDate = isCurrentMonth && salaryDay !== undefined
    ? salaryIsLate ? futureDateForDay(now, salaryDay) : salaryDateThisMonth
    : undefined;
  const nextExpectedIncome = isCurrentMonth && typicalMonthly > 0 && expectedIncomeDate && expectedIncomeDate.getTime() <= now.getTime() + 30 * DAY_MS
    ? typicalMonthly
    : 0;

  const todayDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const next30End = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30, 12);
  const endOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), daysInMonth(now.getFullYear(), now.getMonth()), 12);
  // Bills due on or before the end of the current month belong to this cycle;
  // next-month items (e.g. Jan 7 EMI) or items after an earlier mid-month payday
  // belong to the post-payday cycle.
  const hasMidMonthPayday = Boolean(
    expectedIncomeDate &&
    expectedIncomeDate > todayDate &&
    expectedIncomeDate < endOfCurrentMonth &&
    nextExpectedIncome > 0
  );
  const currentCycleCutoff = hasMidMonthPayday && expectedIncomeDate
    ? new Date(expectedIncomeDate.getTime() - DAY_MS)
    : endOfCurrentMonth;

  const postedSubscriptionCharges = new Set(
    input.transactions
      .filter((transaction) => transaction.subscriptionId)
      .map((transaction) => `${transaction.subscriptionId}:${transaction.date.slice(0, 10)}`)
  );
  let upcomingSubscriptionTotal = 0;
  let subscriptionsNextCycle = 0;
  const upcomingItems: ExpenseIntelligenceModel['upcomingItems'] = [];
  const afterPaydayItems: ExpenseIntelligenceModel['afterPaydayItems'] = [];
  if (isCurrentMonth) {
    for (const subscription of input.subscriptions) {
      if (subscription.isPaused || subscription.isTrial || !subscription.nextBillingDate) continue;
      const dueDateString = toLocalDateString(subscription.nextBillingDate).slice(0, 10);
      const due = parseDateOnly(dueDateString);
      if (!due || due < todayDate) continue;
      const hasPostedCharge = postedSubscriptionCharges.has(`${subscription.id}:${dueDateString}`);
      if (hasPostedCharge) continue;
      const price = activeSubscriptionPrice(subscription, input.currencyCode || 'INR');
      if (due <= currentCycleCutoff) {
        upcomingSubscriptionTotal += price;
        upcomingItems.push({
          id: `subscription:${subscription.id}:${dueDateString}`,
          label: subscription.name,
          amount: roundMoney(price),
          date: dueDateString,
          kind: 'subscription',
        });
      } else if (due <= next30End) {
        subscriptionsNextCycle += price;
        afterPaydayItems.push({
          id: `subscription:${subscription.id}:${dueDateString}`,
          label: subscription.name,
          amount: roundMoney(price),
          date: dueDateString,
          kind: 'subscription',
        });
      }
    }
  }

  let pendingFixedCategories = 0;
  let nextMonthFixedCategories = 0;
  const previousMonthDate = new Date(targetYear, targetMonthIndex - 1, 1, 12);
  const previousMonthKey = monthKeyOfDate(previousMonthDate);
  const nextMonthStartsWithin30 = isCurrentMonth && new Date(now.getFullYear(), now.getMonth() + 1, 1, 12) <= next30End;
  for (const category of input.categories) {
    if (!isFixedCommitmentCategory(category)) continue;
    const catNameLower = (category.name || '').toLowerCase();
    if (category.id === 'cat_subs' || (catNameLower === 'subscription' && upcomingSubscriptionTotal > 0)) {
      continue;
    }
    const explicitBudget = Math.max(0, input.categoryBudgets?.[category.id] || 0);
    const previous = monthExpenseByCategory.get(category.id)?.get(previousMonthKey) || 0;
    const expected = Math.max(explicitBudget, previous);
    const alreadySpent = targetCategoryTotals.get(category.id) || 0;
    if (isCurrentMonth && expected > alreadySpent) pendingFixedCategories += expected - alreadySpent;
    if (nextMonthStartsWithin30) {
      const currentMonthTotal = monthExpenseByCategory.get(category.id)?.get(currentMonthKey) || 0;
      nextMonthFixedCategories += Math.max(explicitBudget, currentMonthTotal || previous);
    }
  }

  let cardDuesCurrentCycle = 0;
  let cardDuesAfterPayday = 0;
  if (isCurrentMonth) {
    for (const account of input.accounts) {
      if (account.type !== 'credit' || account.isArchived || !account.dueDay) continue;
      let dueDate = new Date(now.getFullYear(), now.getMonth(), Math.min(account.dueDay, targetDays), 12);
      if (dueDate < todayDate) {
        dueDate = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(account.dueDay, daysInMonth(now.getFullYear(), now.getMonth() + 1)), 12);
      }
      const billed = Math.max(0, (account.dueAmount || 0) - (account.unbilledDue || 0));
      if (dueDate <= next30End && billed > 0) {
        const date = `${dueDate.getFullYear()}-${String(dueDate.getMonth() + 1).padStart(2, '0')}-${String(dueDate.getDate()).padStart(2, '0')}`;
        if (dueDate <= currentCycleCutoff) {
          cardDuesCurrentCycle += billed;
          upcomingItems.push({
            id: `card:${account.id}:${date}`,
            label: account.name,
            amount: roundMoney(billed),
            date,
            kind: 'card',
          });
        } else {
          cardDuesAfterPayday += billed;
          afterPaydayItems.push({
            id: `card:${account.id}:${date}`,
            label: account.name,
            amount: roundMoney(billed),
            date,
            kind: 'card',
          });
        }
      }
    }
  }
  if (pendingFixedCategories > 0) {
    upcomingItems.push({
      id: `regular:${monthKey}`,
      label: 'Fixed bills left this month',
      amount: roundMoney(pendingFixedCategories),
      kind: 'regular',
    });
  }
  const plannedCommitments = roundMoney(upcomingSubscriptionTotal + pendingFixedCategories);
  const upcomingCommitments = roundMoney(upcomingSubscriptionTotal + pendingFixedCategories + cardDuesCurrentCycle);
  const afterPaydayCommitments = roundMoney(subscriptionsNextCycle + cardDuesAfterPayday + nextMonthFixedCategories);
  const cardDues = roundMoney(cardDuesCurrentCycle + cardDuesAfterPayday);

  const bankCash = input.accounts
    .filter((account) => !account.isArchived)
    .reduce((total, account) => account.type === 'credit'
      ? total + Math.max(0, account.balance || 0)
      : total + (account.balance || 0), 0);
  const outstandingCardDues = input.accounts
    .filter((account) => account.type === 'credit' && !account.isArchived)
    .reduce((total, account) => total + Math.max(0, account.dueAmount || 0), 0);
  // Match the ledger's live balance: available cash less outstanding card
  // liabilities. Card dues are shown as commitments but are not deducted a
  // second time in the 30-day projection below.
  const liquidBalance = roundMoney(bankCash - outstandingCardDues);
  const recurringMonthly = roundMoney(input.subscriptions
    .filter((subscription) => !subscription.isPaused && !subscription.isTrial)
    .reduce((total, subscription) => total + monthlyEquivalent(subscription, input.currencyCode || 'INR'), 0));
  const historicalFixedMonthly = roundMoney(median(completeMonths.map(([, bucket]) => bucket.fixedNoSub).filter((value) => value > 0)));
  const fixedMonthlyForBuffer = roundMoney(Math.max(historicalFixedMonthly, pendingFixedCategories));
  const variableMonthly = median(completeMonths.map(([, bucket]) => bucket.variable).filter((value) => value > 0)) || dailyRate * 30;
  // Lean survival everyday floor (~35% of normal everyday spend) added cleanly to rent + bills/EMIs.
  const leanEverydayMonthly = roundMoney(variableMonthly * 0.35);
  const bufferTarget = roundMoney(fixedMonthlyForBuffer + recurringMonthly + leanEverydayMonthly);

  const goalTarget = sum(input.savingsVaults.filter((vault) => !vault.isCompleted).map((vault) => Math.max(0, vault.targetAmount || 0)));
  const goalSaved = sum(input.savingsVaults.filter((vault) => !vault.isCompleted).map((vault) => Math.max(0, vault.currentAmount || 0)));
  const goalMonthlyTarget = sum(input.savingsVaults.filter((vault) => !vault.isCompleted).map((vault) => Math.max(0, vault.monthlyTarget || 0)));
  const goalProgressPercent = goalTarget > 0 ? Math.min(100, Math.round((goalSaved / goalTarget) * 100)) : 0;
  const currentGoalDeposits = input.transactions
    .filter((transaction) => transaction.type === 'vault_deposit' && transaction.date.slice(0, 7) === monthKey)
    .reduce((total, transaction) => total + Math.max(0, transaction.amount || 0), 0);
  const expectedGoalDeposits = isCurrentMonth ? goalMonthlyTarget * (daysElapsed / targetDays) : goalMonthlyTarget;
  const goalReserve = isCurrentMonth ? Math.max(0, goalMonthlyTarget - currentGoalDeposits) : 0;

  const variableNext30 = sum(Array.from({ length: 30 }, (_, index) => spendForFutureDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + index + 1, 12))));
  const obligationsNext30 = isCurrentMonth
    ? Math.max(0, plannedCommitments + subscriptionsNextCycle + nextMonthFixedCategories)
    : 0;
  const projected30DayBalance = isCurrentMonth
    ? roundMoney(liquidBalance + nextExpectedIncome - obligationsNext30 - variableNext30)
    : 0;
  const budget = Math.max(0, input.monthlyBudget || sum(Object.values(input.categoryBudgets || {}).filter((value) => value > 0)));
  // Card dues affect cash flow, but are not new spending if their purchases
  // are already in the ledger. Do not let them inflate the budget forecast.
  const projectedSpend = roundMoney(targetExpenses.spent + remainingVariableForecast + (isCurrentMonth ? plannedCommitments : 0));
  const monthHeadroom = budget > 0
    ? budget - targetExpenses.spent - plannedCommitments
    : (typicalMonthly > 0
      ? typicalMonthly - targetExpenses.spent - plannedCommitments - bufferTarget - goalReserve
      : liquidBalance - bufferTarget - plannedCommitments - goalReserve);
  const safeRemaining = roundMoney(Math.max(0, monthHeadroom));
  const daysRemainingInclusive = isCurrentMonth ? Math.max(1, daysRemaining + 1) : 1;
  const safeToday = roundMoney(safeRemaining / daysRemainingInclusive);
  const risk: OutlookRisk = !isCurrentMonth || (confidence === 'starting' && liquidBalance <= 0 && budget <= 0)
    ? 'clear'
    : projected30DayBalance < 0 || (bufferTarget > 0 && projected30DayBalance < bufferTarget * 0.5)
    ? 'danger'
    : (budget > 0 && projectedSpend > budget * 1.03) || (bufferTarget > 0 && projected30DayBalance < bufferTarget)
    ? 'watch'
    : 'clear';

  const goalsNeedAttention = isCurrentMonth && goalMonthlyTarget > 0 && currentGoalDeposits + 0.01 < expectedGoalDeposits && risk !== 'danger';

  let actualCumulative = 0;
  const spendingPath = Array.from({ length: targetDays }, (_, index) => {
    const day = index + 1;
    const dayTotal = targetDailyTotals.get(day) || 0;
    actualCumulative += dayTotal;
    const usual = roundMoney(usualDailySpend * day);
    const isObserved = day <= daysElapsed;
    return {
      day,
      actual: isObserved ? roundMoney(actualCumulative) : 0,
      usual,
      forecast: isObserved ? null : roundMoney(actualCumulative + usualDailySpend * (day - daysElapsed)),
      dayVariable: isObserved ? roundMoney(targetDailyVariable.get(day) || 0) : 0,
      dayFixed: isObserved ? roundMoney(targetDailyFixed.get(day) || 0) : 0,
    };
  });

  // Unsettled receivables & debts owed by/to friends
  let owedToYou = 0;
  let youOwe = 0;
  const borrowerTotals = new Map<string, number>();
  for (const tx of input.transactions) {
    if (tx.type === 'debt_lend' && !tx.isSettled) {
      const amt = Math.max(0, tx.amount || 0);
      if (amt > 0) {
        owedToYou += amt;
        const person = (tx.borrowerOrLender || tx.merchant || 'Friend').trim();
        borrowerTotals.set(person, (borrowerTotals.get(person) || 0) + amt);
      }
    } else if (tx.type === 'debt_borrow' && !tx.isSettled) {
      youOwe += Math.max(0, tx.amount || 0);
    } else if (tx.split && !tx.split.settled) {
      if (tx.split.friends?.length) {
        for (const f of tx.split.friends) {
          if (!f.settled && f.amount > 0) {
            owedToYou += f.amount;
            const person = (f.name || 'Friend').trim();
            borrowerTotals.set(person, (borrowerTotals.get(person) || 0) + f.amount);
          }
        }
      } else if (tx.split.friendsShare > 0) {
        owedToYou += tx.split.friendsShare;
        const person = (tx.split.friendNames || 'Split').trim();
        borrowerTotals.set(person, (borrowerTotals.get(person) || 0) + tx.split.friendsShare);
      }
    }
  }
  let topBorrower: { name: string; amount: number } | undefined;
  for (const [name, amount] of borrowerTotals.entries()) {
    if (!topBorrower || amount > topBorrower.amount) {
      topBorrower = { name, amount: roundMoney(amount) };
    }
  }
  const receivables = {
    owedToYou: roundMoney(owedToYou),
    youOwe: roundMoney(youOwe),
    pendingPeopleCount: borrowerTotals.size,
    topBorrower,
  };

  // Detect recurring small discretionary micro-habit in last 14 days
  const habitStart = today - 13;
  const habitBuckets = new Map<string, { label: string; count: number; total: number }>();
  for (const tx of input.transactions) {
    const date = parseDateOnly(tx.date);
    if (!date) continue;
    const txDay = dayNumber(date);
    if (txDay < habitStart || txDay > today) continue;
    const cat = categoryById.get(tx.categoryId);
    if (tx.subscriptionId || isFixedCommitmentCategory(cat)) continue;
    const amt = budgetExpenseAmount(tx);
    if (amt <= 0 || amt > 600) continue;
    const rawLabel = (tx.merchant || cat?.name || '').trim();
    if (!rawLabel || rawLabel.toLowerCase() === 'expense') continue;
    const key = rawLabel.toLowerCase();
    const cur = habitBuckets.get(key) || { label: rawLabel, count: 0, total: 0 };
    cur.count += 1;
    cur.total += amt;
    habitBuckets.set(key, cur);
  }
  const topMicroHabit = [...habitBuckets.values()]
    .filter((h) => h.count >= 4 && h.total >= 150)
    .sort((a, b) => b.total - a.total)[0];
  const microHabit = topMicroHabit
    ? {
        label: topMicroHabit.label,
        count: topMicroHabit.count,
        total14d: roundMoney(topMicroHabit.total),
        monthlyPace: Math.round((topMicroHabit.total / 14) * 30),
      }
    : null;

  // Smart safe goal sweep when cash sits comfortably above safety buffer + pre-payday needs
  let safeSweep: ExpenseIntelligenceModel['safeSweep'] = null;
  const primaryGoal = input.savingsVaults.find((v) => !v.isCompleted && v.targetAmount > v.currentAmount);
  if (isCurrentMonth && primaryGoal) {
    const reserveNeeded = bufferTarget + upcomingCommitments + variableMonthly * 0.25;
    const surplusAboveReserve = liquidBalance - reserveNeeded;
    const goalRemaining = Math.max(0, primaryGoal.targetAmount - primaryGoal.currentAmount);
    const suggested = Math.min(goalRemaining, Math.floor(Math.max(0, surplusAboveReserve) / 500) * 500);
    if (suggested >= 500) {
      safeSweep = {
        amount: suggested,
        vaultId: primaryGoal.id,
        vaultName: primaryGoal.name,
        reason: expectedIncomeDate
          ? 'Extra cash above your safety cushion and upcoming bills'
          : 'Surplus cash safe to lock into your goal',
      };
    }
  }

  const trendCandidates = [...monthExpenseByCategory.keys()]
    .map((categoryId) => {
      const category = categoryById.get(categoryId);
      if (!category || isFixedCommitmentCategory(category)) return null;
      const current = currentMonthCategoryTotals.get(categoryId) || 0;
      const previous = previousSameDaysCategoryTotals.get(categoryId) || 0;
      if (current <= 0 || previous <= 0) return null;
      const percent = Math.round(((current / Math.max(1, now.getDate())) - (previous / Math.max(1, now.getDate()))) / Math.max(0.01, previous / Math.max(1, now.getDate())) * 100);
      return percent >= 25 && (current - previous) >= 150
        ? { categoryId, name: category.name, percent, current, previous }
        : null;
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => (b.current - b.previous) - (a.current - a.previous));
  const topCategoryTrend = trendCandidates[0];

  const recommendations: IntelligenceRecommendation[] = [];
  if (isCurrentMonth && risk === 'danger') {
    recommendations.push({
      id: `outlook:danger:${monthKey}`,
      priority: 0,
      severity: 'danger',
      kind: 'buffer',
      title: 'Your forecast is entering the danger zone',
      body: bufferTarget > 0
        ? `At this pace, about ${input.format(Math.max(0, bufferTarget - projected30DayBalance))} of your safety buffer is exposed. Keep variable spending near ${input.format(Math.max(0, safeToday))} a day.`
        : `Your projected balance may turn negative in the next 30 days. Keep variable spending near ${input.format(Math.max(0, safeToday))} a day.`,
    });
  } else if (isCurrentMonth && risk === 'watch') {
    recommendations.push({
      id: `outlook:watch:${monthKey}`,
      priority: 1,
      severity: 'watch',
      kind: 'forecast',
      title: 'Your current pace needs attention',
      body: budget > 0 && projectedSpend > budget
        ? `This pace projects about ${input.format(projectedSpend - budget)} above your monthly plan. Your safer daily allowance is about ${input.format(Math.max(0, safeToday))}.`
        : `After planned commitments, about ${input.format(Math.max(0, projected30DayBalance))} may remain in 30 days. Keep your buffer intact.`,
    });
  }

  if (isCurrentMonth && typicalMonthly > 0 && currentMonthIncome === 0 && observedMonths >= 2 && expectedIncomeDate) {
    const salaryReferenceDate = salaryIsLate ? salaryDateThisMonth : expectedIncomeDate;
    recommendations.push({
      id: `outlook:income:${monthKey}`,
      priority: risk === 'clear' ? 2 : 1,
      severity: 'watch',
      kind: 'income',
      title: salaryIsLate ? 'Your usual salary is late' : 'Your usual salary has not appeared yet',
      body: `You usually receive about ${input.format(typicalMonthly)} around ${salaryReferenceDate?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. Keep upcoming commitments reserved until it lands.`,
    });
  }

  if (isCurrentMonth && topCategoryTrend && confidence !== 'starting') {
    recommendations.push({
      id: `outlook:habit:${topCategoryTrend.categoryId}:${monthKey}`,
      priority: risk === 'clear' ? 3 : 2,
      severity: 'opportunity',
      kind: 'habit',
      title: `${topCategoryTrend.name} is running ${topCategoryTrend.percent}% above its pace`,
      body: `You have spent ${input.format(topCategoryTrend.current)} so far versus ${input.format(topCategoryTrend.previous)} in the same number of days last month.`,
      categoryId: topCategoryTrend.categoryId,
    });
  }

  if (goalsNeedAttention) {
    recommendations.push({
      id: `outlook:goal:${monthKey}`,
      priority: 4,
      severity: 'opportunity',
      kind: 'goal',
      title: 'Your savings goal is behind this month',
      body: `${input.format(Math.max(0, expectedGoalDeposits - currentGoalDeposits))} is still needed to stay on your current goal pace.`,
    });
  }

  if (isCurrentMonth && risk === 'clear' && weekendRatio >= 1.35 && confidence !== 'starting') {
    recommendations.push({
      id: `outlook:weekend:${monthKey}`,
      priority: 5,
      severity: 'opportunity',
      kind: 'habit',
      title: 'Weekends are your strongest spending pattern',
      body: `Your average weekend variable spend is about ${Math.round(weekendRatio * 100)}% of your weekday pace. A small weekend cap would protect your buffer.`,
    });
  }

  if (recommendations.length === 0 && isCurrentMonth && confidence !== 'starting') {
    recommendations.push({
      id: `outlook:positive:${monthKey}`,
      priority: 8,
      severity: 'opportunity',
      kind: 'positive',
      title: 'Your spending is inside its learned range',
      body: `You have about ${input.format(safeRemaining)} of flexible room left this month while keeping your current plan intact.`,
    });
  }

  return {
    monthKey,
    isCurrentMonth,
    confidence,
    observedDays: observedDays.size,
    observedMonths,
    currentMonth: {
      spent: roundMoney(targetExpenses.spent),
      variableSpent: roundMoney(targetExpenses.variable),
      fixedSpent: roundMoney(targetExpenses.fixed),
      income: roundMoney(currentMonthIncome),
      daysElapsed,
      daysRemaining,
      budget: roundMoney(budget),
      projectedSpend,
    },
    income: {
      currentMonth: roundMoney(currentMonthIncome),
      typicalMonthly: roundMoney(typicalMonthly),
      observedMonths,
      nextExpected: roundMoney(nextExpectedIncome),
      nextExpectedDate: expectedIncomeDate?.toISOString(),
    },
    commitments: {
      upcoming: roundMoney(upcomingCommitments),
      subscriptions: roundMoney(upcomingSubscriptionTotal),
      fixedCategories: roundMoney(pendingFixedCategories),
      cardDues: roundMoney(cardDues),
      afterPayday: roundMoney(afterPaydayCommitments),
      nextMonthFixed: roundMoney(nextMonthFixedCategories),
    },
    upcomingItems: upcomingItems.sort((a, b) => (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31')),
    afterPaydayItems: afterPaydayItems.sort((a, b) => (a.date || '9999-12-31').localeCompare(b.date || '9999-12-31')),
    cash: {
      liquidBalance,
      bufferTarget,
      bufferRemaining: roundMoney(Math.max(0, liquidBalance - bufferTarget)),
      projected30DayBalance,
      risk,
      bufferBreakdown: {
        fixedMonthly: fixedMonthlyForBuffer,
        recurringMonthly,
        leanEverydayMonthly,
        usualVariableMonthly: roundMoney(variableMonthly),
        halfVariableMonthly: roundMoney(variableMonthly * 0.5),
      },
    },
    safeToSpend: {
      today: safeToday,
      remainingThisMonth: safeRemaining,
    },
    goals: {
      totalTarget: roundMoney(goalTarget),
      totalSaved: roundMoney(goalSaved),
      monthlyTarget: roundMoney(goalMonthlyTarget),
      progressPercent: goalProgressPercent,
      needsAttention: goalsNeedAttention,
    },
    receivables,
    microHabit,
    safeSweep,
    patterns: {
      dailyRate: roundMoney(dailyRate),
      recentDailyRate: roundMoney(recentDailyRate),
      longTermDailyRate: roundMoney(historicalDailyRate || longTermDailyRate),
      weekendRatio: roundMoney(weekendRatio),
      topCategoryTrend,
    },
    spendingPath,
    recommendations: recommendations.sort((a, b) => a.priority - b.priority).slice(0, 3),
  };
}
