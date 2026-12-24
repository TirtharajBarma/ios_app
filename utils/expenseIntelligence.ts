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
export type BudgetHealthStatus = 'on_track' | 'watch' | 'over';

export interface PersonalRange {
  typical: number;
  low: number;
  high: number;
  samples: number;
}

export interface CategoryPersonalBaseline {
  categoryId: string;
  name: string;
  weekday?: PersonalRange;
  paydayPhase?: PersonalRange;
  monthPosition?: PersonalRange;
}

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
  budgetHealth: {
    status: BudgetHealthStatus;
    planTotal: number;
    spentToDate: number;
    plannedCommitments: number;
    projectedMonthEnd: number;
    projectedOverage: number;
    remainingRoom: number;
    projectedExhaustionDay: number | null;
    daysUntilExhausted: number | null;
  };
  habit: {
    everydayStreak: number;
    everydayTarget: number;
    lastCompletedDay: number;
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
    projected30DayCommitments: number;
    projected30DayVariableSpend: number;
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
    /** Remaining allowance for today after today's recorded spending. */
    today: number;
    /** A full-day pace to use from tomorrow onward. */
    dailyPace: number;
    /** Allowance available at the start of today, before today's spending. */
    dayStartAllowance: number;
    spentToday: number;
    daysIncludingToday: number;
    daysAfterToday: number;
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
    personalBaseline: {
      everyday: PersonalRange;
      categoryBaselines: CategoryPersonalBaseline[];
      todaySpike?: {
        categoryId: string;
        name: string;
        current: number;
        baseline: PersonalRange;
        context: 'weekday' | 'payday' | 'month';
      };
    };
  };
  weeklySummary: {
    currentWeekVariable: number;
    previousWeekVariable: number;
    deltaPercent: number;
    tone: 'positive' | 'watch' | 'steady';
    topCategory?: { name: string; current: number; previous: number; deltaPercent: number };
  } | null;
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

const percentile = (values: number[], fraction: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * Math.min(1, Math.max(0, fraction));
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
};

const personalRange = (values: number[]): PersonalRange | undefined => {
  const clean = values.filter((value) => Number.isFinite(value) && value > 0);
  if (clean.length < 3) return undefined;
  return {
    typical: roundMoney(median(clean)),
    low: roundMoney(percentile(clean, 0.25)),
    high: roundMoney(percentile(clean, 0.75)),
    samples: clean.length,
  };
};

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

const formatMultiple = (current: number, baseline: number): string => {
  if (!(current > 0) || !(baseline > 0)) return '—';
  const ratio = current / baseline;
  return `${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}×`;
};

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
  const categoryDayAmounts = new Map<string, Map<number, number>>();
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
      if (!fixed) {
        const categoryDays = categoryDayAmounts.get(transaction.categoryId) || new Map<number, number>();
        categoryDays.set(transactionDay, (categoryDays.get(transactionDay) || 0) + expense);
        categoryDayAmounts.set(transaction.categoryId, categoryDays);
      }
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

  const currentCalendarDate = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const paydayPhaseForDate = (date: Date): 'after_payday' | 'mid_cycle' | 'late_cycle' | undefined => {
    if (salaryDay === undefined) return undefined;
    const monthDays = daysInMonth(date.getUTCFullYear(), date.getUTCMonth());
    const payday = Math.min(salaryDay, monthDays);
    const offset = (date.getUTCDate() - payday + monthDays) % monthDays;
    return offset < 7 ? 'after_payday' : offset < 15 ? 'mid_cycle' : 'late_cycle';
  };
  const monthPositionForDate = (date: Date): 'start' | 'middle' | 'end' => {
    const monthDays = daysInMonth(date.getUTCFullYear(), date.getUTCMonth());
    return date.getUTCDate() <= 7 ? 'start' : date.getUTCDate() > monthDays - 7 ? 'end' : 'middle';
  };
  const currentWeekday = currentCalendarDate.getUTCDay();
  const currentPaydayPhase = paydayPhaseForDate(currentCalendarDate);
  const currentMonthPosition = monthPositionForDate(currentCalendarDate);
  const everydayRange = personalRange([...dayBuckets.values()].map((bucket) => bucket.variable));
  const categoryBaselines: CategoryPersonalBaseline[] = [];

  for (const [categoryId, dayAmounts] of categoryDayAmounts) {
    const category = categoryById.get(categoryId);
    if (!category) continue;
    const weekdayValues: number[] = [];
    const paydayValues: number[] = [];
    const monthPositionValues: number[] = [];
    for (const [day, amount] of dayAmounts) {
      const date = new Date(day * DAY_MS);
      if (date.getUTCDay() === currentWeekday) weekdayValues.push(amount);
      if (currentPaydayPhase && paydayPhaseForDate(date) === currentPaydayPhase) paydayValues.push(amount);
      if (monthPositionForDate(date) === currentMonthPosition) monthPositionValues.push(amount);
    }
    const baseline = {
      categoryId,
      name: category.name,
      weekday: personalRange(weekdayValues),
      paydayPhase: personalRange(paydayValues),
      monthPosition: personalRange(monthPositionValues),
    };
    if (baseline.weekday || baseline.paydayPhase || baseline.monthPosition) {
      categoryBaselines.push(baseline);
    }
  }
  const todayCategorySpikes = categoryBaselines
    .map((baseline) => {
      const current = categoryDayAmounts.get(baseline.categoryId)?.get(today) || 0;
      const contextRange = baseline.weekday
        ? { range: baseline.weekday, context: 'weekday' as const }
        : baseline.paydayPhase
        ? { range: baseline.paydayPhase, context: 'payday' as const }
        : baseline.monthPosition
        ? { range: baseline.monthPosition, context: 'month' as const }
        : null;
      if (!contextRange || current < Math.max(100, contextRange.range.high * 1.5)) return null;
      return {
        categoryId: baseline.categoryId,
        name: baseline.name,
        current: roundMoney(current),
        baseline: contextRange.range,
        context: contextRange.context,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => (b.current - b.baseline.typical) - (a.current - a.baseline.typical))[0];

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
  let projectedExhaustionDay: number | null = null;
  if (isCurrentMonth && budget > 0) {
    let runningProjectedSpend = targetExpenses.spent + plannedCommitments;
    for (let offset = 1; offset <= daysRemaining; offset += 1) {
      runningProjectedSpend += spendForFutureDay(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12)
      );
      if (runningProjectedSpend > budget) {
        projectedExhaustionDay = daysElapsed + offset;
        break;
      }
    }
  }
  const budgetStatus: BudgetHealthStatus = !isCurrentMonth || budget <= 0
    ? 'on_track'
    : projectedSpend > budget
    ? 'over'
    : projectedSpend > budget * 0.9
    ? 'watch'
    : 'on_track';
  const everydayTarget = roundMoney(budget > 0 ? budget / targetDays : dailyRate);
  const lastCompletedDay = isCurrentMonth ? Math.max(0, daysElapsed - 1) : targetDays;
  let everydayStreak = 0;
  if (targetDailyVariable.size > 0 && everydayTarget > 0) {
    for (let day = lastCompletedDay; day >= 1 && everydayStreak < 14; day -= 1) {
      const everydaySpend = targetDailyVariable.get(day) || 0;
      if (everydaySpend <= everydayTarget) everydayStreak += 1;
      else break;
    }
  }
  const monthHeadroom = budget > 0
    ? budget - targetExpenses.spent - plannedCommitments
    : (typicalMonthly > 0
      ? typicalMonthly - targetExpenses.spent - plannedCommitments - bufferTarget - goalReserve
      : liquidBalance - bufferTarget - plannedCommitments - goalReserve);
  const safeRemaining = roundMoney(Math.max(0, monthHeadroom));
  // targetDailyTotals is keyed by day-of-month; `today` is an epoch day used
  // for the rolling-history maps above.
  const spentToday = roundMoney(isCurrentMonth ? targetDailyTotals.get(now.getDate()) || 0 : 0);
  const daysIncludingToday = isCurrentMonth ? Math.max(1, daysRemaining + 1) : 1;
  const daysAfterToday = isCurrentMonth ? Math.max(0, daysRemaining) : 0;
  const dayStartAllowance = roundMoney(
    Math.max(0, (monthHeadroom + spentToday) / daysIncludingToday)
  );
  const safeToday = roundMoney(Math.max(0, dayStartAllowance - spentToday));
  const dailyPace = daysAfterToday > 0 ? roundMoney(safeRemaining / daysAfterToday) : 0;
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

  const currentWeekStart = today - 6;
  const previousWeekStart = today - 13;
  let currentWeekVariable = 0;
  let previousWeekVariable = 0;
  const weeklyCategoryTotals = new Map<string, { current: number; previous: number }>();
  for (const [categoryId, dayAmounts] of categoryDayAmounts) {
    for (const [day, amount] of dayAmounts) {
      if (day >= currentWeekStart && day <= today) {
        currentWeekVariable += amount;
        const totals = weeklyCategoryTotals.get(categoryId) || { current: 0, previous: 0 };
        totals.current += amount;
        weeklyCategoryTotals.set(categoryId, totals);
      } else if (day >= previousWeekStart && day < currentWeekStart) {
        previousWeekVariable += amount;
        const totals = weeklyCategoryTotals.get(categoryId) || { current: 0, previous: 0 };
        totals.previous += amount;
        weeklyCategoryTotals.set(categoryId, totals);
      }
    }
  }
  const weeklyDeltaPercent = previousWeekVariable > 0
    ? Math.round(((currentWeekVariable - previousWeekVariable) / previousWeekVariable) * 100)
    : 0;
  const weeklyCategoryShift = [...weeklyCategoryTotals.entries()]
    .map(([categoryId, totals]) => {
      const category = categoryById.get(categoryId);
      if (!category || totals.previous <= 0) return null;
      const deltaPercent = Math.round(((totals.current - totals.previous) / totals.previous) * 100);
      return {
        name: category.name,
        current: roundMoney(totals.current),
        previous: roundMoney(totals.previous),
        deltaPercent,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .filter((item) => Math.abs(item.current - item.previous) >= 100)
    .sort((a, b) => Math.abs(b.current - b.previous) - Math.abs(a.current - a.previous))[0];
  const weeklySummary = confidence !== 'starting' && observedDays.size >= 14 && (currentWeekVariable + previousWeekVariable) > 0
    ? {
        currentWeekVariable: roundMoney(currentWeekVariable),
        previousWeekVariable: roundMoney(previousWeekVariable),
        deltaPercent: weeklyDeltaPercent,
        tone: weeklyDeltaPercent >= 12 ? 'watch' as const : weeklyDeltaPercent <= -12 ? 'positive' as const : 'steady' as const,
        topCategory: weeklyCategoryShift,
      }
    : null;
  const topCategoryBaseline = topCategoryTrend
    ? categoryBaselines.find((baseline) => baseline.categoryId === topCategoryTrend.categoryId)
    : undefined;
  const baselineContext = topCategoryBaseline?.weekday
    ? `\nUsual ${currentCalendarDate.toLocaleDateString('en-US', { weekday: 'short' })}: ${input.format(topCategoryBaseline.weekday.low)}–${input.format(topCategoryBaseline.weekday.high)}.`
    : topCategoryBaseline?.paydayPhase
    ? `\nUsual pay-cycle range: ${input.format(topCategoryBaseline.paydayPhase.low)}–${input.format(topCategoryBaseline.paydayPhase.high)}.`
    : '';

  const recommendations: IntelligenceRecommendation[] = [];
  if (isCurrentMonth && risk === 'danger') {
    recommendations.push({
      id: `outlook:danger:${monthKey}`,
      priority: 0,
      severity: 'danger',
      kind: 'buffer',
      title: 'Forecast at risk',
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
      title: 'Pace needs attention',
      body: budget > 0 && projectedSpend > budget
        ? `Month-end: ${input.format(projectedSpend)} (${formatMultiple(projectedSpend, budget)} plan).${projectedExhaustionDay ? ` Limit around day ${projectedExhaustionDay}.` : ''}\nFrom tomorrow: ${input.format(Math.max(0, dailyPace))}/day.`
        : `After planned commitments, about ${input.format(Math.max(0, projected30DayBalance))} may remain in 30 days. Keep your buffer intact.`,
    });
  }

  if (isCurrentMonth && budgetStatus === 'over' && risk === 'clear') {
    recommendations.push({
      id: `outlook:budget-over:${monthKey}`,
      priority: 1,
      severity: 'watch',
      kind: 'forecast',
      title: 'Plan runs over',
      body: `Month-end: ${input.format(projectedSpend)} (${formatMultiple(projectedSpend, budget)} plan).\nFrom tomorrow: ${input.format(Math.max(0, dailyPace))}/day.`,
    });
  }

  if (isCurrentMonth && typicalMonthly > 0 && currentMonthIncome === 0 && observedMonths >= 2 && expectedIncomeDate) {
    const salaryReferenceDate = salaryIsLate ? salaryDateThisMonth : expectedIncomeDate;
    recommendations.push({
      id: `outlook:income:${monthKey}`,
      priority: risk === 'clear' ? 2 : 1,
      severity: 'watch',
      kind: 'income',
      title: salaryIsLate ? 'Salary is late' : 'Salary not in yet',
      body: `You usually receive about ${input.format(typicalMonthly)} around ${salaryReferenceDate?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. Keep upcoming commitments reserved until it lands.`,
    });
  }

  if (isCurrentMonth && topCategoryTrend && confidence !== 'starting') {
    recommendations.push({
      id: `outlook:habit:${topCategoryTrend.categoryId}:${monthKey}`,
      priority: risk === 'clear' ? 3 : 2,
      severity: 'opportunity',
      kind: 'habit',
      title: `${topCategoryTrend.name} is ${formatMultiple(topCategoryTrend.current, topCategoryTrend.previous)} last month`,
      body: `${input.format(topCategoryTrend.current)} so far vs ${input.format(topCategoryTrend.previous)} last month.${baselineContext}`,
      categoryId: topCategoryTrend.categoryId,
    });
  }

  if (
    isCurrentMonth &&
    todayCategorySpikes &&
    confidence !== 'starting' &&
    topCategoryTrend?.categoryId !== todayCategorySpikes.categoryId
  ) {
    const contextLabel = todayCategorySpikes.context === 'weekday'
      ? currentCalendarDate.toLocaleDateString('en-US', { weekday: 'long' })
      : todayCategorySpikes.context === 'payday'
      ? 'this pay-cycle phase'
      : 'this part of the month';
    recommendations.push({
      id: `outlook:personal-spike:${todayCategorySpikes.categoryId}:${monthKey}:${today}`,
      priority: risk === 'clear' ? 3 : 2,
      severity: 'watch',
      kind: 'habit',
      title: `${todayCategorySpikes.name} is outside your usual range`,
      body: `You have spent ${input.format(todayCategorySpikes.current)} today versus your usual ${input.format(todayCategorySpikes.baseline.low)}–${input.format(todayCategorySpikes.baseline.high)} on ${contextLabel}.`,
      categoryId: todayCategorySpikes.categoryId,
    });
  }

  if (isCurrentMonth && budgetStatus === 'on_track' && everydayStreak >= 3 && confidence !== 'starting') {
    recommendations.push({
      id: `outlook:everyday-streak:${monthKey}:${everydayStreak}`,
      priority: 6,
      severity: 'opportunity',
      kind: 'habit',
      title: `${everydayStreak}-day calm everyday-spend streak`,
      body: `Your everyday spending stayed under ${input.format(everydayTarget)} on the last ${everydayStreak} completed days. Fixed bills are tracked separately, and your monthly plan is currently on track.`,
    });
  }

  if (goalsNeedAttention) {
    recommendations.push({
      id: `outlook:goal:${monthKey}`,
      priority: 4,
      severity: 'opportunity',
      kind: 'goal',
      title: 'Goal is behind',
      body: `${input.format(Math.max(0, expectedGoalDeposits - currentGoalDeposits))} is still needed to stay on your current goal pace.`,
    });
  }

  if (isCurrentMonth && risk === 'clear' && weekendRatio >= 1.35 && confidence !== 'starting') {
    recommendations.push({
      id: `outlook:weekend:${monthKey}`,
      priority: 5,
      severity: 'opportunity',
      kind: 'habit',
      title: 'Weekends cost more',
      body: `Weekends run ${formatMultiple(weekendRatio, 1)} your weekday pace. Try a small weekend cap.`,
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
    budgetHealth: {
      status: budgetStatus,
      planTotal: roundMoney(budget),
      spentToDate: roundMoney(targetExpenses.spent),
      plannedCommitments: roundMoney(isCurrentMonth ? plannedCommitments : 0),
      projectedMonthEnd: projectedSpend,
      projectedOverage: roundMoney(Math.max(0, projectedSpend - budget)),
      remainingRoom: roundMoney(Math.max(0, budget - targetExpenses.spent - plannedCommitments)),
      projectedExhaustionDay,
      daysUntilExhausted: projectedExhaustionDay === null
        ? null
        : Math.max(0, projectedExhaustionDay - daysElapsed),
    },
    habit: {
      everydayStreak,
      everydayTarget,
      lastCompletedDay,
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
      projected30DayCommitments: roundMoney(obligationsNext30),
      projected30DayVariableSpend: roundMoney(variableNext30),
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
      dailyPace,
      dayStartAllowance,
      spentToday,
      daysIncludingToday,
      daysAfterToday,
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
      personalBaseline: {
        everyday: everydayRange || {
          typical: roundMoney(dailyRate),
          low: roundMoney(dailyRate),
          high: roundMoney(dailyRate),
          samples: 0,
        },
        categoryBaselines,
        todaySpike: todayCategorySpikes,
      },
    },
    weeklySummary,
    spendingPath,
    // Keep the full ranked set. Outlook applies the final state-aware cap
    // after it combines these with pending, receivables, habit, and goal signals.
    recommendations: recommendations.sort((a, b) => a.priority - b.priority),
  };
}
