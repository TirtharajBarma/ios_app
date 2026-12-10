import type { ExpenseCategory, ExpenseTransaction } from '@/types/expense';

const DAY_MS = 86_400_000;

export interface PersonalInsight {
  id: string;
  priority: number;
  title: string;
  sub: string;
  categoryId?: string;
}

interface PersonalizationInput {
  transactions: ExpenseTransaction[];
  categories: ExpenseCategory[];
  now: Date;
  format: (amount: number) => string;
  fixedCategoryIds?: Set<string>;
}

interface SpendPoint {
  day: number;
  amount: number;
  categoryId: string;
  merchant?: string;
}

const median = (values: number[]): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

const dayNumber = (date: Date): number =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;

const transactionDay = (value: string): number | null => {
  const match = String(value).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, date));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== date
  ) return null;
  return utcDate.getTime() / DAY_MS;
};

const normalizedMerchant = (merchant?: string): string | undefined => {
  const value = merchant?.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return value || undefined;
};

const amountOf = (transaction: ExpenseTransaction): number =>
  transaction.split?.yourShare ?? transaction.amount;

const unusualAgainst = (history: number[], value: number): { baseline: number; percent: number } | null => {
  if (history.length < 4 || !(value > 0)) return null;
  const baseline = median(history);
  if (!(baseline > 0)) return null;
  const mad = median(history.map((item) => Math.abs(item - baseline)));
  const spread = mad > 0 ? mad / 0.6745 : baseline * 0.2;
  const threshold = Math.max(baseline * 1.6, baseline + spread * 3.5);
  if (value <= threshold || value - baseline < baseline * 0.25) return null;
  return {
    baseline,
    percent: Math.round(((value - baseline) / baseline) * 100),
  };
};

/**
 * Builds local, explainable habit signals from the user's own transactions.
 * No network calls, model calls, or fixed rupee thresholds are used.
 */
export function analyzePersonalSpending({
  transactions,
  categories,
  now,
  format,
  fixedCategoryIds,
}: PersonalizationInput): PersonalInsight[] {
  const today = dayNumber(now);
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const points: SpendPoint[] = transactions
    .filter((transaction) =>
      transaction.type === 'expense' &&
      transaction.categoryId !== 'cat_debt_repayment' &&
      !transaction.excludeFromBudget &&
      !transaction.subscriptionId &&
      !fixedCategoryIds?.has(transaction.categoryId) &&
      amountOf(transaction) > 0
    )
    .flatMap((transaction) => {
      const day = transactionDay(transaction.date);
      if (day === null || day > today || day < today - 120) return [];
      return [{
        day,
        amount: amountOf(transaction),
        categoryId: transaction.categoryId,
        merchant: normalizedMerchant(transaction.merchant),
      }];
    });

  if (points.length === 0) return [];

  const insights: PersonalInsight[] = [];
  const todayPoints = points.filter((point) => point.day === today);
  const historicalPoints = points.filter((point) => point.day < today);
  const dayTotals = new Map<number, number>();

  for (const point of historicalPoints) {
    dayTotals.set(point.day, (dayTotals.get(point.day) || 0) + point.amount);
  }

  const categoryHistoryById = new Map<string, number[]>();
  const merchantHistoryByKey = new Map<string, number[]>();
  for (const point of historicalPoints) {
    const categoryHistory = categoryHistoryById.get(point.categoryId) || [];
    categoryHistory.push(point.amount);
    categoryHistoryById.set(point.categoryId, categoryHistory);
    if (point.merchant) {
      const merchantHistory = merchantHistoryByKey.get(point.merchant) || [];
      merchantHistory.push(point.amount);
      merchantHistoryByKey.set(point.merchant, merchantHistory);
    }
  }

  const dailySpike = unusualAgainst([...dayTotals.values()].filter((amount) => amount > 0), todayPoints.reduce((sum, point) => sum + point.amount, 0));
  if (dailySpike) {
    const todayTotal = todayPoints.reduce((sum, point) => sum + point.amount, 0);
    insights.push({
      id: `habit:day-spike:${today}`,
      priority: 3,
      title: `Today's spending is ${dailySpike.percent}% above your usual spending day`,
      sub: `${format(todayTotal)} spent today versus your personal baseline of about ${format(dailySpike.baseline)}.`,
    });
  }

  const spikeCandidates = todayPoints
    .map((point) => {
      const merchantHistory = point.merchant ? merchantHistoryByKey.get(point.merchant) || [] : [];
      const categoryHistory = categoryHistoryById.get(point.categoryId) || [];
      const useMerchant = merchantHistory.length >= 4;
      const signal = unusualAgainst(useMerchant ? merchantHistory : categoryHistory, point.amount);
      if (!signal) return null;
      const label = point.merchant || categoryNames.get(point.categoryId) || 'This category';
      return {
        point,
        signal,
        label,
        scope: useMerchant ? 'your usual purchases here' : 'your usual purchases in this category',
      };
    })
    .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
    .sort((a, b) => b.signal.percent - a.signal.percent)[0];

  if (spikeCandidates) {
    insights.push({
      id: `habit:spike:${spikeCandidates.point.categoryId}:${today}`,
      priority: 3,
      title: `${spikeCandidates.label} is unusually high today`,
      sub: `${format(spikeCandidates.point.amount)} versus about ${format(spikeCandidates.signal.baseline)} from ${spikeCandidates.scope}.`,
      categoryId: spikeCandidates.point.categoryId,
    });
  }

  const trendByCategory = new Map<string, { current: number; previous: number; currentDays: Set<number>; previousDays: Set<number> }>();
  for (const point of points) {
    const trend = trendByCategory.get(point.categoryId) || {
      current: 0,
      previous: 0,
      currentDays: new Set<number>(),
      previousDays: new Set<number>(),
    };
    if (point.day >= today - 29) {
      trend.current += point.amount;
      trend.currentDays.add(point.day);
    }
    else if (point.day >= today - 59) {
      trend.previous += point.amount;
      trend.previousDays.add(point.day);
    }
    trendByCategory.set(point.categoryId, trend);
  }

  const trends = [...trendByCategory.entries()]
    .map(([categoryId, trend]) => {
      if (trend.previousDays.size < 3 || trend.currentDays.size < 3) return null;
      const previousPerActiveDay = trend.previous / trend.previousDays.size;
      const currentPerActiveDay = trend.current / trend.currentDays.size;
      if (!(previousPerActiveDay > 0) || currentPerActiveDay <= previousPerActiveDay) return null;
      const percent = Math.round(((currentPerActiveDay - previousPerActiveDay) / previousPerActiveDay) * 100);
      if (percent < 25) return null;
      return { categoryId, trend, percent };
    })
    .filter((trend): trend is NonNullable<typeof trend> => trend !== null)
    .sort((a, b) => b.percent - a.percent)
    .slice(0, 2);

  for (const trend of trends) {
    const name = categoryNames.get(trend.categoryId) || 'This category';
    insights.push({
      id: `habit:trend:${trend.categoryId}:${today}`,
      priority: 6,
      title: `${name} spending is up ${trend.percent}% versus your recent pattern`,
      sub: `${format(trend.trend.current)} in the last 30 days versus ${format(trend.trend.previous)} in the 30 days before that.`,
      categoryId: trend.categoryId,
    });
  }

  return insights.sort((a, b) => a.priority - b.priority).slice(0, 3);
}
