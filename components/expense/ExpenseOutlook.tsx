import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated as RNAnimated,
  Easing as RNEasing,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { useFocusEffect, useRouter, useScrollToTop } from 'expo-router';
import * as Haptics from 'expo-haptics';
import {
  AlertTriangle,
  ArrowDownRight,
  Award,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock3,
  Minus,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Upload,
  WalletCards,
  X,
} from 'lucide-react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { AppText, LiquidGlassSegmentedControl, PressableScale, SwipeDownSheet } from '@/components/ui';
import { AnimatedAmountText } from '@/components/motion/AnimatedAmountText';
import { AddTransactionModal } from './AddTransactionModal';
import { ReviewPendingModal } from './ReviewPendingModal';
import { AccountsListModal } from './AccountsListModal';
import { expenseColors } from '@/constants/expenseColors';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { isFixedCommitmentCategory } from '@/utils/coachInsight';
import {
  buildExpenseIntelligence,
  type ExpenseIntelligenceModel,
} from '@/utils/expenseIntelligence';
import { useInsightMemory } from '@/utils/insightMemory';
import {
  selectOutlookCandidates,
  type OutlookPriorityCandidate,
  type OutlookSignalGroup,
  type OutlookState,
} from '@/utils/outlookPriority';
import { handleTabFocus } from '@/services/navigation/tabTracker';
import type { ExpenseCategory, ExpenseTransaction } from '@/types/expense';

const PAGE_M = 20;
const MAX_CONTENT_W = 640;
const CARD_RADIUS = 24;

const TONE = {
  clear: '#A9DFBF',
  watch: '#F4C56A',
  danger: '#F48B8B',
  peach: '#F8B195',
  blue: '#90CAF9',
} as const;

type MathExplainKey =
  | 'safeToday'
  | 'cash30'
  | 'freeCash'
  | 'buffer'
  | 'paceDelta'
  | 'billsTotal';

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const formatCompact = (amount: number, symbol: string = '₹', currencyCode: string = 'INR'): string => {
  if (!amount || Number.isNaN(amount)) return `${symbol}0`;
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const strip = (s: string) => (s.endsWith('.0') ? s.slice(0, -2) : s);
  const isINR = currencyCode.toUpperCase() === 'INR';

  if (isINR) {
    if (abs >= 10_000_000) return `${sign}${symbol}${strip((abs / 10_000_000).toFixed(1))}Cr`;
    if (abs >= 100_000) return `${sign}${symbol}${strip((abs / 100_000).toFixed(1))}L`;
  } else {
    if (abs >= 1_000_000) return `${sign}${symbol}${strip((abs / 1_000_000).toFixed(1))}M`;
  }
  if (abs >= 1_000) return `${sign}${symbol}${strip((abs / 1_000).toFixed(1))}k`;
  return `${sign}${symbol}${Math.round(abs).toLocaleString(isINR ? 'en-IN' : 'en-US')}`;
};

const formatMultiple = (current: number, baseline: number): string => {
  if (!(current > 0) || !(baseline > 0)) return '—';
  const ratio = current / baseline;
  return `${ratio >= 10 ? ratio.toFixed(0) : ratio.toFixed(1)}×`;
};

const timeGreeting = (hour: number, firstName: string): string => {
  let phrase = 'Up late';
  if (hour >= 5 && hour < 12) phrase = 'Good morning';
  else if (hour >= 12 && hour < 17) phrase = 'Good afternoon';
  else if (hour >= 17 && hour < 22) phrase = 'Good evening';
  return firstName ? `${phrase}, ${firstName}` : phrase;
};

const monthShortLabel = (monthKey: string): string => {
  const date = new Date(`${monthKey}-01T12:00:00`);
  return Number.isNaN(date.getTime())
    ? monthKey
    : date.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
};

const statusText = (risk: ExpenseIntelligenceModel['cash']['risk']): string => {
  if (risk === 'danger') return 'Buffer low';
  if (risk === 'watch') return 'Tight month';
  return 'On track';
};

const formatDueShort = (date?: string): string => {
  if (!date) return 'This cycle';
  const parsed = new Date(`${date}T12:00:00`);
  return Number.isNaN(parsed.getTime())
    ? 'Soon'
    : parsed.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
};

const formatShortDate = (iso?: string): string => {
  if (!iso) return 'next payday';
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime())
    ? 'next payday'
    : parsed.toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
};

const parseYmd = (raw?: string): Date | null => {
  const match = String(raw || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12);
  return date.getFullYear() === Number(match[1]) &&
    date.getMonth() === Number(match[2]) - 1 &&
    date.getDate() === Number(match[3])
    ? date
    : null;
};

const variableAmount = (tx: ExpenseTransaction, categoryById: Map<string, ExpenseCategory>): number => {
  if (
    tx.type !== 'expense' ||
    tx.categoryId === 'cat_debt_repayment' ||
    tx.excludeFromBudget ||
    (tx.vaultId && !tx.goalFundedAmount)
  ) {
    return 0;
  }
  const amount = Math.max(0, (tx.split?.yourShare ?? tx.amount ?? 0) - (tx.goalFundedAmount || 0));
  if (amount <= 0) return 0;
  const category = categoryById.get(tx.categoryId);
  const isFixed = Boolean(tx.subscriptionId || isFixedCommitmentCategory(category));
  return isFixed ? 0 : amount;
};

interface LearnedPatterns {
  flexiblePath: { day: number; actual: number; usual: number; forecast: number | null }[];
  topFlexCat?: { id: string; name: string; amount: number; sharePct: number };
  firstHalfSharePct: number;
  calmDaysCount: number;
  recent7Daily: number;
  prior23Daily: number;
}

function computeLearnedPatterns(
  transactions: ExpenseTransaction[],
  categories: ExpenseCategory[],
  model: ExpenseIntelligenceModel,
  now: Date
): LearnedPatterns {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const [targetYear, targetMonth] = model.monthKey.split('-').map(Number);
  const targetDays = model.spendingPath.length || new Date(targetYear, targetMonth, 0).getDate();

  const dailyFlexible = new Map<number, number>();
  const flexByCat = new Map<string, number>();
  let totalFlexInMonth = 0;
  let firstHalfSpend = 0;
  let recent7Total = 0;
  let prior23Total = 0;

  const todayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  const sevenDaysAgo = new Date(todayNoon.getTime() - 6 * 86_400_000);
  const thirtyDaysAgo = new Date(todayNoon.getTime() - 29 * 86_400_000);

  for (const tx of transactions) {
    const date = parseYmd(tx.date);
    if (!date || date > todayNoon) continue;
    const varAmt = variableAmount(tx, categoryById);
    if (varAmt <= 0) continue;

    const txMonthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    if (txMonthKey === model.monthKey) {
      const d = date.getDate();
      dailyFlexible.set(d, (dailyFlexible.get(d) || 0) + varAmt);
      flexByCat.set(tx.categoryId, (flexByCat.get(tx.categoryId) || 0) + varAmt);
      totalFlexInMonth += varAmt;
      if (d <= 15) firstHalfSpend += varAmt;
    }

    if (date >= sevenDaysAgo) recent7Total += varAmt;
    else if (date >= thirtyDaysAgo) prior23Total += varAmt;
  }

  let running = 0;
  const usualRate = model.patterns.dailyRate;
  const flexiblePath = Array.from({ length: targetDays }, (_, idx) => {
    const day = idx + 1;
    running += dailyFlexible.get(day) || 0;
    const isObserved = day <= model.currentMonth.daysElapsed;
    return {
      day,
      actual: isObserved ? running : 0,
      usual: usualRate * day,
      forecast: isObserved ? null : running + usualRate * (day - model.currentMonth.daysElapsed),
    };
  });

  let topFlexCat: LearnedPatterns['topFlexCat'];
  if (totalFlexInMonth > 0) {
    let bestId = '';
    let bestAmt = 0;
    for (const [catId, amt] of flexByCat.entries()) {
      if (amt > bestAmt) {
        bestId = catId;
        bestAmt = amt;
      }
    }
    const cat = categoryById.get(bestId);
    if (cat && bestAmt > 0) {
      topFlexCat = {
        id: bestId,
        name: cat.name,
        amount: bestAmt,
        sharePct: Math.round((bestAmt / totalFlexInMonth) * 100),
      };
    }
  }

  let calmDaysCount = 0;
  for (let day = 1; day <= model.currentMonth.daysElapsed; day += 1) {
    if ((dailyFlexible.get(day) || 0) === 0) calmDaysCount += 1;
  }

  const firstHalfSharePct =
    totalFlexInMonth > 0 ? Math.round((firstHalfSpend / totalFlexInMonth) * 100) : 50;

  return {
    flexiblePath,
    topFlexCat,
    firstHalfSharePct,
    calmDaysCount,
    recent7Daily: recent7Total / 7,
    prior23Daily: prior23Total / 23,
  };
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = ((p0.x + p1.x) / 2).toFixed(1);
    const midY = ((p0.y + p1.y) / 2).toFixed(1);
    if (i === 0) {
      d += ` L ${midX} ${midY}`;
    } else {
      d += ` Q ${p0.x.toFixed(1)} ${p0.y.toFixed(1)} ${midX} ${midY}`;
    }
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

/** Tight SVG dashed underline (-----) directly sized to the text inside it */
const DashedExplainTrigger: React.FC<{
  dashColor?: string;
  onExplain: () => void;
  onTap?: () => void;
  children: React.ReactNode;
}> = ({ dashColor = 'rgba(255,255,255,0.38)', onExplain, onTap, children }) => {
  const [textWidth, setTextWidth] = useState(0);

  const triggerExplain = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    onExplain();
  };

  return (
    <TouchableOpacity
      activeOpacity={0.75}
      delayLongPress={200}
      onLongPress={triggerExplain}
      onPress={onTap ?? triggerExplain}
      style={styles.dashedWrap}
      accessibilityHint="Hold to see calculation"
    >
      <View
        style={styles.dashedInner}
        onLayout={(e) => {
          const w = Math.round(e.nativeEvent.layout.width);
          if (w > 4 && w !== textWidth) setTextWidth(w);
        }}
      >
        {children}
      </View>
      {textWidth > 0 ? (
        <Svg width={textWidth} height={3} style={styles.dashedSvg}>
          <Line
            x1="0"
            y1="1.5"
            x2={textWidth}
            y2="1.5"
            stroke={dashColor}
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
        </Svg>
      ) : null}
    </TouchableOpacity>
  );
};

/** Animated radial ring: monthly budget plan used */
const HeroPlanRing: React.FC<{
  spentRatio: number;
  ringColor: string;
  centerTop: string;
  centerSub: string;
}> = ({ spentRatio, ringColor, centerTop, centerSub }) => {
  const size = 90;
  const center = size / 2;
  const outerR = 37;
  const outerCirc = 2 * Math.PI * outerR;

  const progressAnim = useState(() => new RNAnimated.Value(0))[0];
  const [sweep, setSweep] = useState(0);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!alive) return;
        if (reduced) {
          setSweep(1);
          return;
        }
        progressAnim.setValue(0);
        let last = 0;
        const id = progressAnim.addListener(({ value }) => {
          const now = Date.now();
          if (now - last >= 28 || value >= 0.99) {
            last = now;
            setSweep(value);
          }
        });
        RNAnimated.timing(progressAnim, {
          toValue: 1,
          duration: 720,
          easing: RNEasing.out(RNEasing.cubic),
          useNativeDriver: false,
        }).start(() => {
          progressAnim.removeListener(id);
          if (alive) setSweep(1);
        });
      })
      .catch(() => setSweep(1));
    return () => {
      alive = false;
      progressAnim.removeAllListeners();
    };
  }, [progressAnim, spentRatio]);

  const outerDash = clamp(spentRatio, 0, 1) * outerCirc * sweep;

  return (
    <View style={styles.ringWrap}>
      <Svg width={size} height={size}>
        <G rotation="-90" origin={`${center}, ${center}`}>
          <Circle
            cx={center}
            cy={center}
            r={outerR}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={7}
            fill="none"
          />
          <Circle
            cx={center}
            cy={center}
            r={outerR}
            stroke={ringColor}
            strokeWidth={7}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${outerDash} ${outerCirc}`}
          />
        </G>
      </Svg>
      <View style={styles.ringCenter}>
        <AppText style={styles.ringValue}>{centerTop}</AppText>
        <AppText style={styles.ringLabel}>{centerSub}</AppText>
      </View>
    </View>
  );
};

interface SignalItem {
  id: string;
  tag: 'Watch' | 'Tip' | 'Win';
  tone: string;
  title: string;
  meta: string;
  ratio?: number;
  categoryId?: string;
  onPress: () => void;
}

const priorityForSignal = (item: SignalItem): OutlookPriorityCandidate => {
  const id = item.id;
  let group: OutlookSignalGroup = 'action';
  let base = 45;
  let impact = 45;
  let confidence = 70;
  let actionability = 65;
  let freshness = 60;

  if (id === 'pending:impact') {
    group = 'commitment';
    base = 88;
    impact = 85;
    confidence = 100;
    actionability = 95;
    freshness = 95;
  } else if (id.startsWith('outlook:danger')) {
    group = 'risk';
    base = 100;
    impact = 100;
    confidence = 92;
    actionability = 88;
    freshness = 90;
  } else if (id.startsWith('outlook:watch') || id.startsWith('outlook:budget-over')) {
    group = 'risk';
    base = 92;
    impact = 92;
    confidence = 90;
    actionability = 86;
    freshness = 88;
  } else if (id.startsWith('outlook:personal-spike') || id.startsWith('outlook:habit') || id.startsWith('warn:cat')) {
    group = 'change';
    base = 78;
    impact = 78;
    confidence = 82;
    actionability = 72;
    freshness = 84;
  } else if (id.startsWith('outlook:income')) {
    group = 'forecast';
    base = 78;
    impact = 82;
    confidence = 86;
    actionability = 72;
    freshness = 86;
  } else if (id.startsWith('outlook:goal') || id === 'win:goal') {
    group = 'goal';
    base = 68;
    impact = 68;
    confidence = 88;
    actionability = 82;
    freshness = 62;
  } else if (id.startsWith('outlook:positive')) {
    group = 'positive';
    base = 62;
    impact = 54;
    confidence = 82;
    actionability = 58;
    freshness = 62;
  } else if (id.startsWith('learning:weekly')) {
    group = 'learning';
    base = 62;
    impact = 60;
    confidence = 80;
    actionability = 55;
    freshness = 78;
  } else if (id.startsWith('habit:micro')) {
    group = 'habit';
    base = 66;
    impact = 62;
    confidence = 78;
    actionability = 74;
    freshness = 82;
  } else if (id === 'tip:receivables') {
    group = 'money';
    base = 64;
    impact = 74;
    confidence = 100;
    actionability = 80;
    freshness = 74;
  } else if (id.startsWith('tip:sweep') || id === 'tip:daily' || id.startsWith('action:recovery')) {
    group = id.startsWith('action:recovery') ? 'recovery' : 'action';
    base = 74;
    impact = 76;
    confidence = 86;
    actionability = 92;
    freshness = 76;
  } else if (id === 'win:cooldown' || id === 'win:buffer') {
    group = 'positive';
    base = 58;
    impact = 54;
    confidence = 94;
    actionability = 62;
    freshness = 66;
  }

  return {
    id,
    group,
    categoryId: item.categoryId,
    base,
    impact,
    confidence,
    actionability,
    freshness,
  };
};

const TrajectoryCard: React.FC<{
  model: ExpenseIntelligenceModel;
  patterns: LearnedPatterns;
  sym: string;
  currencyCode: string;
  onExplainPace: (paceInfo: {
    actual: number;
    usual: number;
    deltaPct: number;
    mode: 'month';
    fixedOnDay?: number;
  }) => void;
}> = ({ model, patterns, sym, currencyCode, onExplainPace }) => {
  const path = model.spendingPath;

  const [chartWidth, setChartWidth] = useState(300);
  const chartHeight = 164;
  const padTop = 20;
  const padBottom = 18;
  const padX = 4;

  const lineRevealAnim = useState(() => new RNAnimated.Value(0))[0];
  const [lineSweep, setLineSweep] = useState(0);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!alive) return;
        if (reduced) {
          setLineSweep(1);
          return;
        }
        lineRevealAnim.setValue(0);
        let lastLine = 0;
        const lId = lineRevealAnim.addListener(({ value }) => {
          const now = Date.now();
          if (now - lastLine >= 28 || value >= 0.99) {
            lastLine = now;
            setLineSweep(value);
          }
        });
        RNAnimated.timing(lineRevealAnim, {
          toValue: 1,
          duration: 620,
          easing: RNEasing.out(RNEasing.cubic),
          useNativeDriver: false,
        }).start(() => {
          lineRevealAnim.removeListener(lId);
          if (alive) setLineSweep(1);
        });
      })
      .catch(() => setLineSweep(1));
    return () => {
      alive = false;
      lineRevealAnim.removeAllListeners();
    };
  }, [lineRevealAnim, model.monthKey]);

  const todayIdx = clamp(model.currentMonth.daysElapsed - 1, 0, Math.max(0, path.length - 1));
  const contextKey = `${model.monthKey}:${model.currentMonth.daysElapsed}`;
  const [inspected, setInspected] = useState<{ key: string; idx: number } | null>(null);
  const lastHapticIdx = useRef<number | null>(null);
  const touchOriginRef = useRef<{ x: number; y: number } | null>(null);

  const inspectedIdx = inspected && inspected.key === contextKey ? inspected.idx : null;
  const activeIdx = inspectedIdx ?? todayIdx;
  const isInspecting = inspectedIdx !== null;

  const hasBudget = model.currentMonth.budget > 0;
  const salaryTarget =
    model.income.currentMonth > 0
      ? model.income.currentMonth
      : model.income.typicalMonthly > 0
      ? model.income.typicalMonthly
      : model.income.nextExpected;
  const totalMoneyTarget = Math.max(0, model.cash.liquidBalance);

  const maxSeriesValue = useMemo(
    () =>
      Math.max(
        1,
        hasBudget ? model.currentMonth.budget * 1.08 : 0,
        salaryTarget > 0 ? salaryTarget * 1.08 : 0,
        totalMoneyTarget > 0 ? totalMoneyTarget * 1.08 : 0,
        ...path.map((p) => Math.max(p.usual, p.actual, p.forecast || 0))
      ),
    [path, hasBudget, model.currentMonth.budget, salaryTarget, totalMoneyTarget]
  );

  const usableW = Math.max(1, chartWidth - padX * 2);
  const usableH = Math.max(1, chartHeight - padTop - padBottom);

  const pointAt = useCallback(
    (value: number, index: number) => ({
      x: path.length <= 1 ? padX : padX + (index / (path.length - 1)) * usableW,
      y: padTop + (1 - clamp(value / maxSeriesValue, 0, 1)) * usableH,
    }),
    [path.length, usableW, usableH, maxSeriesValue]
  );

  const observedCoords = useMemo(
    () =>
      path
        .map((p, index) => ({ value: p.actual, index }))
        .filter((p) => p.index < model.currentMonth.daysElapsed)
        .map((p) => pointAt(p.value, p.index)),
    [path, model.currentMonth.daysElapsed, pointAt]
  );

  const usualCoords = useMemo(
    () => path.map((p, index) => pointAt(p.usual, index)),
    [path, pointAt]
  );

  const forecastCoords = useMemo(
    () =>
      path
        .map((p, index) => ({ value: p.forecast ?? p.actual, index }))
        .filter((p) => p.index >= Math.max(0, model.currentMonth.daysElapsed - 1))
        .map((p) => pointAt(p.value, p.index)),
    [path, model.currentMonth.daysElapsed, pointAt]
  );

  const observedPath = useMemo(() => buildSmoothPath(observedCoords), [observedCoords]);
  const usualPath = useMemo(() => buildSmoothPath(usualCoords), [usualCoords]);
  const forecastPath = useMemo(() => buildSmoothPath(forecastCoords), [forecastCoords]);

  const areaPath = useMemo(() => {
    if (observedCoords.length < 2) return '';
    const first = observedCoords[0];
    const last = observedCoords[observedCoords.length - 1];
    const baselineY = chartHeight - padBottom;
    return `${observedPath} L ${last.x.toFixed(1)} ${baselineY} L ${first.x.toFixed(1)} ${baselineY} Z`;
  }, [observedCoords, observedPath]);

  const activeEntry = path[activeIdx];
  const isActiveObserved = activeIdx < model.currentMonth.daysElapsed;
  const activeValue = activeEntry
    ? isActiveObserved
      ? activeEntry.actual
      : (activeEntry.forecast ?? activeEntry.actual)
    : 0;
  const activePoint = activeEntry ? pointAt(activeValue, activeIdx) : null;
  const expectedAtActive = hasBudget ? model.currentMonth.budget : activeEntry?.usual || 0;
  const paceDelta =
    expectedAtActive > 0
      ? Math.round(((activeValue - expectedAtActive) / expectedAtActive) * 100)
      : 0;

  const handleTouchAtX = useCallback(
    (locationX: number) => {
      if (path.length <= 1) return;
      const ratio = clamp((locationX - padX) / Math.max(1, usableW), 0, 1);
      const nextIdx = Math.round(ratio * (path.length - 1));
      if (lastHapticIdx.current !== nextIdx) {
        lastHapticIdx.current = nextIdx;
        Haptics.selectionAsync().catch(() => {});
      }
      setInspected({ key: contextKey, idx: nextIdx });
    },
    [path.length, usableW, contextKey]
  );

  const onChartLayout = (e: LayoutChangeEvent) => {
    const measured = Math.round(e.nativeEvent.layout.width);
    if (measured > 40 && measured !== chartWidth) {
      setChartWidth(measured);
    }
  };

  const deltaColor =
    paceDelta > 15
      ? TONE.watch
      : paceDelta < -5
      ? TONE.clear
      : expenseColors.textSecondary;

  const totalSplit = Math.max(1, model.currentMonth.fixedSpent + model.currentMonth.variableSpent);
  const fixedShare = Math.round((model.currentMonth.fixedSpent / totalSplit) * 100);
  const lifestyleShare = 100 - fixedShare;

  const learnedLine = useMemo(() => {
    const weekendPct = Math.round((model.patterns.weekendRatio - 1) * 100);
    const longTerm = model.patterns.longTermDailyRate;
    const recentVsLongTerm = longTerm > 0
      ? Math.round(((patterns.recent7Daily - longTerm) / longTerm) * 100)
      : 0;
    if (model.weeklySummary && Math.abs(model.weeklySummary.deltaPercent) >= 20 && model.confidence !== 'starting') {
      return `Flexible spend is ${formatMultiple(model.weeklySummary.currentWeekVariable, model.weeklySummary.previousWeekVariable)} last week.`;
    }
    if (Math.abs(recentVsLongTerm) >= 20 && model.confidence !== 'starting') {
      return `Last 7 days: ${formatMultiple(patterns.recent7Daily, longTerm)} your usual pace.`;
    }
    if (patterns.topFlexCat && patterns.topFlexCat.sharePct >= 35) {
      return `${patterns.topFlexCat.name} leads your everyday spending.`;
    }
    if (Math.abs(weekendPct) >= 25 && model.confidence !== 'starting') {
      return `Weekends run ${formatMultiple(model.patterns.weekendRatio, 1)} your weekday pace.`;
    }
    if (model.currentMonth.daysElapsed >= 16 && patterns.firstHalfSharePct >= 65) {
      return 'Most everyday spending happened before the 15th.';
    }
    return `Your everyday average is ${formatCompact(model.patterns.dailyRate, sym, currencyCode)} a day.`;
  }, [patterns, model, sym, currencyCode]);

  const yForValue = useCallback(
    (val: number) => padTop + (1 - clamp(val / maxSeriesValue, 0, 1)) * usableH,
    [maxSeriesValue, usableH]
  );

  const refLines = useMemo(() => {
    const items: {
      key: 'total' | 'salary' | 'budget';
      label: string;
      y: number;
      stroke: string;
      textColor: string;
      labelTop: number;
    }[] = [];
    if (totalMoneyTarget > 0) {
      items.push({
        key: 'total',
        label: formatCompact(totalMoneyTarget, sym, currencyCode),
        y: yForValue(totalMoneyTarget),
        stroke: 'rgba(147, 197, 253, 0.58)',
        textColor: '#93C5FD',
        labelTop: 0,
      });
    }
    if (salaryTarget > 0) {
      items.push({
        key: 'salary',
        label: formatCompact(salaryTarget, sym, currencyCode),
        y: yForValue(salaryTarget),
        stroke: 'rgba(169, 223, 191, 0.58)',
        textColor: TONE.clear,
        labelTop: 0,
      });
    }
    if (hasBudget) {
      items.push({
        key: 'budget',
        label: formatCompact(model.currentMonth.budget, sym, currencyCode),
        y: yForValue(model.currentMonth.budget),
        stroke: 'rgba(255, 255, 255, 0.36)',
        textColor: 'rgba(255, 255, 255, 0.72)',
        labelTop: 0,
      });
    }
    items.sort((a, b) => a.y - b.y);
    const maxTop = chartHeight - padBottom - 14;
    for (let i = 0; i < items.length; i++) {
      let desired = clamp(items[i].y - 7.5, 2, maxTop);
      if (i > 0 && desired < items[i - 1].labelTop + 14) {
        desired = Math.min(maxTop, items[i - 1].labelTop + 14);
      }
      items[i].labelTop = desired;
    }
    return items;
  }, [totalMoneyTarget, salaryTarget, hasBudget, model.currentMonth.budget, sym, currencyCode, yForValue, chartHeight]);

  return (
    <View style={styles.sectionCard}>
      {/* Fixed Header: flex:1 title + top-right month badge */}
      <View style={styles.paceHeader}>
        <View style={styles.paceTitleWrap}>
          <AppText style={styles.cardHeading} numberOfLines={1}>
            Spending pace
          </AppText>
          <AppText style={styles.paceSubCopy} numberOfLines={2}>
            {hasBudget
              ? 'Cumulative spend vs budget cap, salary & total money'
              : 'Cumulative spend vs salary, total money & normal month'}
          </AppText>
        </View>

        <View style={styles.paceMonthPill}>
          <AppText style={styles.paceMonthPillText} numberOfLines={1}>
            {monthShortLabel(model.monthKey)}
          </AppText>
        </View>
      </View>

      {activeEntry ? (
        <View style={styles.inlineReadout}>
          <View style={styles.inlineReadoutLeft}>
            <AppText style={styles.inlineDay}>
              {activeIdx === todayIdx
                ? 'Today'
                : isActiveObserved
                ? `Day ${activeEntry.day}`
                : `Day ${activeEntry.day} est`}
            </AppText>
            <AppText style={styles.inlineValue}>{formatCompact(activeValue, sym, currencyCode)}</AppText>
            <AppText style={styles.inlineUsual} numberOfLines={1}>
              {hasBudget
                ? `/ ${formatCompact(expectedAtActive, sym, currencyCode)} cap`
                : `/ ${formatCompact(expectedAtActive, sym, currencyCode)} norm`}
            </AppText>
          </View>
          <View style={styles.inlineReadoutRight}>
            {expectedAtActive > 0 ? (
              <DashedExplainTrigger
                dashColor={`${deltaColor}88`}
                onExplain={() =>
                  onExplainPace({
                    actual: activeValue,
                    usual: expectedAtActive,
                    deltaPct: paceDelta,
                    mode: 'month',
                    fixedOnDay: activeEntry.dayFixed,
                  })
                }
              >
                <AppText style={[styles.inlineDelta, { color: deltaColor }]}>
                  {formatMultiple(activeValue, expectedAtActive)}
                </AppText>
              </DashedExplainTrigger>
            ) : null}
            {isInspecting ? (
              <TouchableOpacity
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setInspected(null);
                }}
              >
                <AppText style={styles.inlineReset}>Today</AppText>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      <View
        style={[styles.chartWrap, { height: chartHeight }]}
        onLayout={onChartLayout}
        onStartShouldSetResponder={(evt) => {
          touchOriginRef.current = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
          return true;
        }}
        onMoveShouldSetResponder={(evt) => {
          const origin = touchOriginRef.current;
          if (!origin) return false;
          return Math.abs(evt.nativeEvent.pageX - origin.x) > Math.abs(evt.nativeEvent.pageY - origin.y);
        }}
        onResponderTerminationRequest={(evt) => {
          const origin = touchOriginRef.current;
          if (!origin) return true;
          return Math.abs(evt.nativeEvent.pageY - origin.y) > Math.abs(evt.nativeEvent.pageX - origin.x) + 4;
        }}
        onResponderGrant={(evt) => handleTouchAtX(evt.nativeEvent.locationX)}
        onResponderMove={(evt) => handleTouchAtX(evt.nativeEvent.locationX)}
        onResponderRelease={() => {
          lastHapticIdx.current = null;
          touchOriginRef.current = null;
        }}
        onResponderTerminate={() => {
          lastHapticIdx.current = null;
          touchOriginRef.current = null;
        }}
      >
        {refLines.map((line) => (
          <View
            key={`lbl-${line.key}`}
            pointerEvents="none"
            style={[styles.chartRefLabel, { top: line.labelTop }]}
          >
            <AppText style={[styles.chartRefLabelText, { color: line.textColor }]}>
              {line.label}
            </AppText>
          </View>
        ))}

        <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
          <Defs>
            <LinearGradient id="paceCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#F8B195" stopOpacity="0.22" />
              <Stop offset="1" stopColor="#F8B195" stopOpacity="0" />
            </LinearGradient>
            <ClipPath id="paceSweepClip">
              <Rect x="0" y="0" width={chartWidth * lineSweep} height={chartHeight} />
            </ClipPath>
          </Defs>

          <Line
            x1={padX}
            y1={chartHeight - padBottom}
            x2={chartWidth - padX}
            y2={chartHeight - padBottom}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />

          <G clipPath="url(#paceSweepClip)">
            {areaPath ? <Path d={areaPath} fill="url(#paceCurveGrad)" /> : null}
            {!hasBudget && usualPath ? (
              <Path
                d={usualPath}
                fill="none"
                stroke="#646A7A"
                strokeWidth="1.5"
                strokeDasharray="4 4"
                strokeLinecap="round"
              />
            ) : null}
            {refLines.map((line) => (
              <Line
                key={`line-${line.key}`}
                x1={padX + 46}
                y1={line.y}
                x2={chartWidth - padX}
                y2={line.y}
                stroke={line.stroke}
                strokeWidth="1.25"
                strokeDasharray="4 4"
              />
            ))}
            {observedPath ? (
              <Path
                d={observedPath}
                fill="none"
                stroke="#F8B195"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
            {forecastPath ? (
              <Path
                d={forecastPath}
                fill="none"
                stroke="#F8B195"
                strokeWidth="1.8"
                strokeDasharray="4 5"
                strokeLinecap="round"
                opacity="0.5"
              />
            ) : null}
          </G>

          {activePoint && lineSweep > 0.7 ? (
            <>
              <Line
                x1={activePoint.x}
                y1={padTop}
                x2={activePoint.x}
                y2={chartHeight - padBottom}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1"
              />
              <Circle cx={activePoint.x} cy={activePoint.y} r="7" fill="rgba(248,177,149,0.18)" />
              <Circle
                cx={activePoint.x}
                cy={activePoint.y}
                r="4"
                fill="#161820"
                stroke="#F8B195"
                strokeWidth="2.3"
              />
            </>
          ) : null}
        </Svg>
      </View>

      <View style={styles.chartAxisRow}>
        <AppText style={styles.chartAxisText}>Day 1</AppText>
        <AppText style={[styles.chartAxisText, { textAlign: 'center' }]}>
          {model.isCurrentMonth ? `Today (${model.currentMonth.daysElapsed})` : 'Day 15'}
        </AppText>
        <AppText style={[styles.chartAxisText, { textAlign: 'right' }]}>
          Day {path.length || 30}
        </AppText>
      </View>

      <View style={styles.chartKeyRow}>
        <View style={styles.chartKeyItem}>
          <View style={[styles.chartKeySolid, { backgroundColor: TONE.peach }]} />
          <AppText style={styles.chartKeyLabel} numberOfLines={1}>Spend</AppText>
        </View>
        {hasBudget ? (
          <View style={styles.chartKeyItem}>
            <View style={[styles.chartKeyDashed, { borderColor: 'rgba(255,255,255,0.45)' }]} />
            <AppText style={styles.chartKeyLabel} numberOfLines={1}>Budget</AppText>
          </View>
        ) : null}
        {salaryTarget > 0 ? (
          <View style={styles.chartKeyItem}>
            <View style={[styles.chartKeyDashed, { borderColor: TONE.clear }]} />
            <AppText style={styles.chartKeyLabel} numberOfLines={1}>Salary</AppText>
          </View>
        ) : null}
        {totalMoneyTarget > 0 ? (
          <View style={styles.chartKeyItem}>
            <View style={[styles.chartKeyDashed, { borderColor: '#93C5FD' }]} />
            <AppText style={styles.chartKeyLabel} numberOfLines={1}>Total money</AppText>
          </View>
        ) : null}
      </View>

      {/* Essentials vs Everyday Split + Learned Pattern */}
      <View style={styles.learnedBlock}>
        <View style={styles.splitHeader}>
          <AppText style={styles.splitTitle}>Fixed vs. everyday split</AppText>
          <AppText style={styles.splitRatioText}>
            {fixedShare}% fixed · {lifestyleShare}% everyday
          </AppText>
        </View>
        <View style={styles.splitBarTrack}>
          {fixedShare > 0 ? (
            <View style={[styles.splitBarSeg, { width: `${fixedShare}%`, backgroundColor: TONE.blue }]} />
          ) : null}
          {lifestyleShare > 0 ? (
            <View style={[styles.splitBarSeg, { width: `${lifestyleShare}%`, backgroundColor: TONE.peach }]} />
          ) : null}
        </View>
        <AppText style={styles.learnedText}>{learnedLine}</AppText>
      </View>
    </View>
  );
};

export const ExpenseOutlook: React.FC = () => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const userName = useSettingsStore((state) => state.userName);
  const pendingTransactions = useSettingsStore((state) => state.pendingTransactions);
  const insightMemory = useInsightMemory();
  const [deviceNow, setDeviceNow] = useState(() => new Date());
  const [heroMode, setHeroMode] = useState<'today' | 'month30'>('today');
  const [showAllBills, setShowAllBills] = useState(false);

  const [mathSheetKey, setMathSheetKey] = useState<MathExplainKey | null>(null);
  const [paceExplainInfo, setPaceExplainInfo] = useState<{
    actual: number;
    usual: number;
    deltaPct: number;
    mode: 'month';
    fixedOnDay?: number;
  } | null>(null);
  const [showSimulator, setShowSimulator] = useState(false);
  const [simDailyCap, setSimDailyCap] = useState(100);
  const [showGoalsSheet, setShowGoalsSheet] = useState(false);
  const [showManageGoalsModal, setShowManageGoalsModal] = useState(false);
  const [showPendingModal, setShowPendingModal] = useState(false);
  const [showCushionDetails, setShowCushionDetails] = useState(false);
  const [showAddTxModal, setShowAddTxModal] = useState(false);

  const { width } = useWindowDimensions();
  const contentWidth = Math.min(MAX_CONTENT_W, Math.max(280, width - PAGE_M * 2));

  const enterOpacity = useSharedValue(0);
  const enterTranslate = useSharedValue(10);
  const enterStyle = useAnimatedStyle(() => ({
    opacity: enterOpacity.value,
    transform: [{ translateY: enterTranslate.value }],
  }));

  const heroFlip = useSharedValue(1);
  const heroFlipStyle = useAnimatedStyle(() => ({
    opacity: heroFlip.value,
    transform: [{ translateY: (1 - heroFlip.value) * 6 }],
  }));

  const {
    selectedMonth,
    transactions,
    categories,
    accounts,
    savingsVaults,
    monthlyBudget,
    categoryBudgets,
    currencyCode,
    currencySymbol,
    formatAmount,
    setSmartSearchQuery,
  } = useExpenseStore(
    useShallow((state) => ({
      selectedMonth: state.selectedMonth,
      transactions: state.transactions,
      categories: state.categories,
      accounts: state.accounts,
      savingsVaults: state.savingsVaults,
      monthlyBudget: state.monthlyBudget,
      categoryBudgets: state.categoryBudgets,
      currencyCode: state.currencyCode,
      currencySymbol: state.currencySymbol,
      formatAmount: state.formatAmount,
      setSmartSearchQuery: state.setSmartSearchQuery,
    }))
  );
  const { subscriptions, isLoaded: isSubsLoaded, loadSubscriptions } = useSubscriptionStore();
  const sym = currencySymbol || '₹';
  const code = currencyCode || 'INR';

  const model = useMemo(
    () =>
      buildExpenseIntelligence({
        transactions,
        categories,
        accounts,
        savingsVaults,
        subscriptions,
        monthlyBudget,
        categoryBudgets,
        selectedMonth,
        currencyCode,
        format: formatAmount,
      }),
    [
      transactions,
      categories,
      accounts,
      savingsVaults,
      subscriptions,
      monthlyBudget,
      categoryBudgets,
      selectedMonth,
      currencyCode,
      formatAmount,
    ]
  );

  const patterns = useMemo(
    () => computeLearnedPatterns(transactions, categories, model, deviceNow),
    [transactions, categories, model, deviceNow]
  );

  useEffect(() => {
    const timer = setInterval(() => setDeviceNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (!mounted) return;
        if (reduced) {
          enterOpacity.value = 1;
          enterTranslate.value = 0;
          return;
        }
        enterOpacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
        enterTranslate.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) });
      })
      .catch(() => {
        enterOpacity.value = 1;
        enterTranslate.value = 0;
      });
    return () => {
      mounted = false;
    };
  }, [enterOpacity, enterTranslate]);

  const isFirstHeroRender = useRef(true);
  useEffect(() => {
    if (isFirstHeroRender.current) {
      isFirstHeroRender.current = false;
      return;
    }
    heroFlip.set(0.25);
    heroFlip.set(withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) }));
  }, [heroMode, heroFlip]);

  useFocusEffect(
    useCallback(() => {
      handleTabFocus('outlook', () => scrollRef.current?.scrollTo({ y: 0, animated: false }));
    }, [])
  );

  useFocusEffect(
    useCallback(() => {
      if (!isSubsLoaded) loadSubscriptions();
    }, [isSubsLoaded, loadSubscriptions])
  );

  useScrollToTop(scrollRef);

  const toggleHeroMode = () => {
    Haptics.selectionAsync().catch(() => {});
    setHeroMode((prev) => (prev === 'today' ? 'month30' : 'today'));
  };

  const openSimulator = useCallback(() => {
    const seed = Math.max(50, Math.round(model.safeToSpend.dailyPace / 25) * 25 || 100);
    setSimDailyCap(seed);
    setShowSimulator(true);
  }, [model.safeToSpend.dailyPace]);

  const firstName = userName?.trim().split(/\s+/)[0] || '';
  const greetingTitle = timeGreeting(deviceNow.getHours(), firstName);

  const hasModelData =
    model.observedDays >= 3 || model.currentMonth.spent > 0 || model.currentMonth.income > 0;
  const riskColor = TONE[model.cash.risk];

  const expectedIncomeDate = model.income.nextExpectedDate
    ? new Date(model.income.nextExpectedDate)
    : null;
  const daysUntilIncome =
    expectedIncomeDate && !Number.isNaN(expectedIncomeDate.getTime())
      ? Math.max(0, Math.ceil((expectedIncomeDate.getTime() - deviceNow.getTime()) / 86_400_000))
      : null;

  const paydayKicker =
    model.isCurrentMonth && daysUntilIncome !== null && model.income.nextExpected > 0
      ? daysUntilIncome === 0
        ? 'On-device AI · Payday today'
        : `On-device AI · Payday in ${daysUntilIncome}d`
      : `On-device AI · ${monthShortLabel(model.monthKey)}`;

  // Free cash right now = liquid cash minus ONLY this-cycle/before-payday bills (not next month's rent/EMI!)
  const afterBills = Math.max(0, model.cash.liquidBalance - model.commitments.upcoming);
  const projected30 = model.cash.projected30DayBalance;
  const bufferMultiple =
    model.cash.bufferTarget > 0 ? model.cash.liquidBalance / model.cash.bufferTarget : 0;

  const planTotal = model.currentMonth.budget;
  const outlookState: OutlookState = model.cash.risk === 'danger'
    ? 'danger'
    : model.cash.risk === 'watch' || model.budgetHealth.status === 'over'
    ? 'watch'
    : 'calm';
  const planPercent = planTotal > 0 ? Math.round((model.currentMonth.spent / planTotal) * 100) : 0;
  const spentRatio = planTotal > 0 ? clamp(model.currentMonth.spent / planTotal, 0, 1) : 0;
  const simulationDays = Math.max(0, model.safeToSpend.daysAfterToday);

  // This month's bills vs next salary's obligations (clearly separated!)
  const thisCycleBills = model.upcomingItems;
  const visibleBills = showAllBills ? thisCycleBills : thisCycleBills.slice(0, 3);
  const afterPaydayItems = model.afterPaydayItems;

  // Smart On-Device AI Signals (Watch, Tip, Win)
  const signals = useMemo<SignalItem[]>(() => {
    if (!hasModelData) return [];
    const items: SignalItem[] = [];

    const pendingExpenseTotal = pendingTransactions
      .filter((transaction) => transaction.status === 'pending' && transaction.type === 'expense')
      .reduce((total, transaction) => total + Math.max(0, transaction.amount || 0), 0);
    if (pendingExpenseTotal > 0) {
      const projectedWithPending = model.budgetHealth.projectedMonthEnd + pendingExpenseTotal;
      const wouldCrossPlan = planTotal > 0 && projectedWithPending > planTotal;
      items.push({
        id: 'pending:impact',
        tag: wouldCrossPlan ? 'Watch' : 'Tip',
        tone: wouldCrossPlan ? TONE.watch : TONE.peach,
        title: `${formatCompact(pendingExpenseTotal, sym, code)} waiting for review`,
        meta: planTotal > 0
          ? `If approved, your forecast becomes ${formatCompact(projectedWithPending, sym, code)}${wouldCrossPlan ? ' · above plan' : ' · still inside plan'}`
          : 'Review it to keep your forecast current',
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setShowPendingModal(true);
        },
      });
    }

    // Keep the model's ranked recommendations as the primary feed. The extra
    // signals below are only useful actions that do not replace the forecast.
    model.recommendations.forEach((recommendation) => {
      const isWatch = recommendation.severity === 'danger' || recommendation.severity === 'watch';
      const isWin = recommendation.kind === 'positive';
      items.push({
        id: recommendation.id,
        tag: isWatch ? 'Watch' : isWin ? 'Win' : 'Tip',
        tone: recommendation.severity === 'danger'
          ? TONE.danger
          : isWatch
          ? TONE.watch
          : isWin
          ? TONE.clear
          : TONE.peach,
        title: recommendation.title,
        meta: recommendation.body,
        categoryId: recommendation.categoryId,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          if (recommendation.categoryId) {
            const categoryName = categories.find((category) => category.id === recommendation.categoryId)?.name;
            setSmartSearchQuery(categoryName || recommendation.categoryId);
            router.push('/(tabs)/ledger' as any);
          } else if (recommendation.kind === 'income') {
            setMathSheetKey('cash30');
          } else if (recommendation.kind === 'goal') {
            setShowGoalsSheet(true);
          } else if (recommendation.kind === 'buffer') {
            setMathSheetKey('buffer');
          } else {
            openSimulator();
          }
        },
      });
    });

    if (outlookState === 'calm' && model.weeklySummary && Math.abs(model.weeklySummary.deltaPercent) >= 12) {
      const weekly = model.weeklySummary;
      items.push({
        id: `learning:weekly:${model.monthKey}`,
        tag: weekly.tone === 'watch' ? 'Watch' : 'Win',
        tone: weekly.tone === 'watch' ? TONE.watch : TONE.clear,
        title: `Flexible spend ${formatMultiple(weekly.currentWeekVariable, weekly.previousWeekVariable)} last week`,
        meta: weekly.topCategory
          ? `${weekly.topCategory.name}: ${formatCompact(weekly.topCategory.current, sym, code)} vs ${formatCompact(weekly.topCategory.previous, sym, code)}.`
          : `${formatCompact(weekly.currentWeekVariable, sym, code)} this week vs ${formatCompact(weekly.previousWeekVariable, sym, code)}.`,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setMathSheetKey('paceDelta');
          setPaceExplainInfo({
            actual: weekly.currentWeekVariable,
            usual: weekly.previousWeekVariable,
            deltaPct: weekly.deltaPercent,
            mode: 'month',
          });
        },
      });
    }

    if (outlookState !== 'calm' && model.safeToSpend.dailyPace > 0) {
      items.push({
        id: `action:recovery:${model.monthKey}`,
        tag: 'Watch',
        tone: outlookState === 'danger' ? TONE.danger : TONE.watch,
        title: `Keep to ${formatCompact(model.safeToSpend.dailyPace, sym, code)}/day`,
        meta: 'From tomorrow · Test a limit',
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          openSimulator();
        },
      });
    }

    // 1. Receivables owed back to you
    if (model.receivables.owedToYou > 0) {
      const topName = model.receivables.topBorrower?.name;
      items.push({
        id: 'tip:receivables',
        tag: 'Tip',
        tone: TONE.peach,
        title: `${formatCompact(model.receivables.owedToYou, sym, code)} owed to you`,
        meta: topName
          ? `Includes ${topName} · Collecting adds straight to free cash`
          : 'Tap to review or settle pending dues',
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          router.push('/receivables' as any);
        },
      });
    }

    // 2. Category spike alert
    if (
      model.isCurrentMonth &&
      model.patterns.topCategoryTrend &&
      !model.recommendations.some(
        (recommendation) => recommendation.kind === 'habit' && recommendation.categoryId === model.patterns.topCategoryTrend?.categoryId
      )
    ) {
      const t = model.patterns.topCategoryTrend;
      const mult = (t.current / Math.max(1, t.previous)).toFixed(1);
      items.push({
        id: `warn:cat:${t.categoryId}`,
        tag: 'Watch',
        tone: TONE.watch,
        title: `${t.name} jumped ${mult}×`,
        meta: `${formatCompact(t.current, sym, code)} vs ${formatCompact(t.previous, sym, code)} last month · Tap to inspect`,
        ratio: clamp(t.previous / Math.max(1, t.current), 0.1, 0.9),
        categoryId: t.categoryId,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setSmartSearchQuery(t.name);
          router.push('/(tabs)/ledger' as any);
        },
      });
    }

    // 3. Frequent small-spend habit pattern
    if (model.isCurrentMonth && model.microHabit) {
      const mh = model.microHabit;
      items.push({
        id: `habit:micro:${mh.label}`,
        tag: 'Watch',
        tone: TONE.watch,
        title: `${mh.label} · ${mh.count}× in 14d`,
        meta: `${formatCompact(mh.total14d, sym, code)} lately (~${formatCompact(mh.monthlyPace, sym, code)}/mo) · Tap to view`,
        categoryId: undefined,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setSmartSearchQuery(mh.label);
          router.push('/(tabs)/ledger' as any);
        },
      });
    }

    // 4. Smart goal sweep recommendation
    if (model.safeSweep) {
      const sweep = model.safeSweep;
      items.push({
        id: `tip:sweep:${sweep.vaultId}`,
        tag: 'Tip',
        tone: TONE.clear,
        title: `Safe to save ${formatCompact(sweep.amount, sym, code)}`,
        meta: `Move extra cash into ${sweep.vaultName} · Tap to deposit`,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setShowManageGoalsModal(true);
        },
      });
    }

    // 5. Actionable daily cap recommendation
    if (
      model.isCurrentMonth &&
      model.recommendations.length === 0 &&
      model.safeToSpend.dailyPace < model.patterns.dailyRate * 0.85
    ) {
      items.push({
        id: 'tip:daily',
        tag: 'Tip',
        tone: TONE.peach,
        title: `Try ${formatCompact(model.safeToSpend.dailyPace, sym, code)}/day from tomorrow`,
        meta: `Keeps your ${formatCompact(planTotal || model.cash.liquidBalance, sym, code)} plan safe`,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          openSimulator();
        },
      });
    }

    // 6. Recent 7-day pace cooldown reward!
    if (
      model.isCurrentMonth &&
      patterns.prior23Daily > 0 &&
      patterns.recent7Daily < patterns.prior23Daily * 0.85
    ) {
      const dropPct = Math.round(
        ((patterns.prior23Daily - patterns.recent7Daily) / patterns.prior23Daily) * 100
      );
      items.push({
        id: 'win:cooldown',
        tag: 'Win',
        tone: TONE.clear,
        title: `Pace cooled to ${formatMultiple(patterns.recent7Daily, patterns.prior23Daily)}`,
        meta: `${formatCompact(patterns.recent7Daily, sym, code)}/day lately vs ${formatCompact(patterns.prior23Daily, sym, code)}/day before`,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setMathSheetKey('paceDelta');
          setPaceExplainInfo({
            actual: Math.round(patterns.recent7Daily * 7),
            usual: Math.round(patterns.prior23Daily * 7),
            deltaPct: -dropPct,
            mode: 'month',
          });
        },
      });
    }

    // 7. Buffer reward
    if (model.cash.bufferTarget > 0 && bufferMultiple >= 1) {
      items.push({
        id: 'win:buffer',
        tag: 'Win',
        tone: TONE.clear,
        title: `Buffer ${bufferMultiple.toFixed(1)}× safe`,
        meta: `${formatCompact(model.cash.liquidBalance, sym, code)} covers essentials`,
        ratio: 1,
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setMathSheetKey('buffer');
        },
      });
    }

    // 8. Goal reward
    if (model.goals.totalTarget > 0 && model.goals.totalSaved > 0) {
      items.push({
        id: 'win:goal',
        tag: 'Win',
        tone: TONE.clear,
        title: `Goal ${model.goals.progressPercent}% saved`,
        meta: `${formatCompact(model.goals.totalSaved, sym, code)} of ${formatCompact(model.goals.totalTarget, sym, code)}`,
        ratio: clamp(model.goals.progressPercent / 100, 0.05, 1),
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setShowGoalsSheet(true);
        },
      });
    }

    if (outlookState === 'danger' && pendingExpenseTotal === 0 && model.upcomingItems[0]) {
      const nextCommitment = model.upcomingItems[0];
      items.push({
        id: `commitment:${nextCommitment.id}`,
        tag: 'Watch',
        tone: TONE.watch,
        title: `${nextCommitment.label} · ${formatCompact(nextCommitment.amount, sym, code)}`,
        meta: nextCommitment.date ? `Due ${formatDueShort(nextCommitment.date)}` : 'Upcoming commitment',
        onPress: () => {
          Haptics.selectionAsync().catch(() => {});
          setMathSheetKey('billsTotal');
        },
      });
    }

    const eligibleItems = items.filter((item) => !insightMemory.isSuppressed(item.id));
    const selectedIds = new Set(
      selectOutlookCandidates(
        eligibleItems.map(priorityForSignal),
        outlookState,
        insightMemory.memory.events,
        4
      ).map((candidate) => candidate.id)
    );

    return eligibleItems
      .filter((item) => selectedIds.has(item.id))
      .map((item) => ({
        ...item,
        onPress: () => {
          insightMemory.record({
            id: item.id,
            action: 'opened',
            kind: item.tag,
            monthKey: model.monthKey,
          });
          insightMemory.record({
            id: item.id,
            action: 'accepted',
            kind: item.tag,
            monthKey: model.monthKey,
          });
          item.onPress();
        },
      }));
  }, [
    hasModelData,
    model,
    pendingTransactions,
    categories,
    planTotal,
    bufferMultiple,
    outlookState,
    patterns.recent7Daily,
    patterns.prior23Daily,
    sym,
    code,
    router,
    setSmartSearchQuery,
    openSimulator,
    insightMemory,
  ]);

  const isTrueSubscription = useCallback(
    (subId?: string, label?: string): boolean => {
      if (!subId) return false;
      const linkedTx = transactions.find((t) => t.subscriptionId === subId);
      if (linkedTx) {
        const cat = categories.find((c) => c.id === linkedTx.categoryId);
        const catName = (cat?.name || '').toLowerCase();
        return linkedTx.categoryId === 'cat_subs' || catName.includes('subscript');
      }
      const sub = subscriptions.find((s) => s.id === subId);
      const nameLower = (label || sub?.name || '').toLowerCase();
      if (/\b(emi|loan|rent|mortgage|bill|utility|electricity|wifi)\b/.test(nameLower)) {
        return false;
      }
      return sub?.category !== 'finance';
    },
    [transactions, categories, subscriptions]
  );

  const handleBillPress = (
    id: string,
    kind: 'subscription' | 'card' | 'regular',
    label?: string
  ) => {
    Haptics.selectionAsync().catch(() => {});
    if (kind === 'subscription') {
      const subId = id.split(':')[1];
      if (subId && isTrueSubscription(subId, label)) {
        router.push(`/subscription/${subId}` as any);
        return;
      }
      const linkedTx = subId
        ? transactions
            .filter((t) => t.subscriptionId === subId)
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0]
        : undefined;
      if (linkedTx) {
        router.push(`/transaction/${linkedTx.id}` as any);
        return;
      }
      if (label) setSmartSearchQuery(label);
      router.push('/(tabs)/ledger' as any);
      return;
    }
    if (kind === 'card') {
      const accId = id.split(':')[1];
      if (accId) {
        router.push(`/account/${accId}` as any);
        return;
      }
    }
    router.push('/(tabs)/ledger' as any);
  };

  const activeMathContent = useMemo(() => {
    if (paceExplainInfo && mathSheetKey === 'paceDelta') {
      const diff = paceExplainInfo.actual - paceExplainInfo.usual;
      return {
        title: 'How I measure month pace',
        summary:
          diff >= 0
            ? `Your total spend is ${formatCompact(diff, sym, code)} above your target cap.`
            : `Your total spend sits ${formatCompact(Math.abs(diff), sym, code)} under your target cap.`,
        rows: [
          {
            label: 'Total spend',
            value: formatCompact(paceExplainInfo.actual, sym, code),
          },
          {
            label: 'Target cap / norm',
            value: formatCompact(paceExplainInfo.usual, sym, code),
          },
          {
            label: 'Difference',
            value: formatMultiple(paceExplainInfo.actual, paceExplainInfo.usual),
            highlight: true,
          },
        ],
        ctaLabel: 'Test a daily limit',
        onCta: () => {
          setMathSheetKey(null);
          setPaceExplainInfo(null);
          openSimulator();
        },
      };
    }

    if (!mathSheetKey) return null;

    if (mathSheetKey === 'safeToday') {
      const leftInPlan = model.safeToSpend.remainingThisMonth;
      const daysIncludingToday = model.safeToSpend.daysIncludingToday;
      const daysAfterToday = model.safeToSpend.daysAfterToday;
      if (planTotal > 0) {
        return {
          title: 'How I got your daily allowance',
          summary: 'Today is separated from the pace you can use from tomorrow, so one purchase does not distort both numbers.',
          rows: [
            { label: 'Monthly plan', value: formatCompact(planTotal, sym, code) },
            { label: '− Spent so far', value: `−${formatCompact(model.currentMonth.spent, sym, code)}` },
            {
              label: '− Bills left this month',
              value: `−${formatCompact(model.commitments.subscriptions + model.commitments.fixedCategories, sym, code)}`,
            },
            { label: '= Plan room left', value: formatCompact(leftInPlan, sym, code) },
            {
              label: `Start-of-day allowance ÷ ${daysIncludingToday} days incl today`,
              value: formatCompact(model.safeToSpend.dayStartAllowance, sym, code),
            },
            {
              label: '− Spent today',
              value: `−${formatCompact(model.safeToSpend.spentToday, sym, code)}`,
            },
            {
              label: '= Remaining for today',
              value: `${formatCompact(model.safeToSpend.today, sym, code)} today`,
              highlight: true,
            },
            {
              label: daysAfterToday > 0 ? `Tomorrow onward ÷ ${daysAfterToday} days` : 'Tomorrow onward',
              value: daysAfterToday > 0 ? `${formatCompact(model.safeToSpend.dailyPace, sym, code)} / day` : '—',
            },
          ],
          ctaLabel: 'Test a different limit',
          onCta: () => {
            setMathSheetKey(null);
            openSimulator();
          },
        };
      }
      return {
        title: 'How I got your daily allowance',
        summary: 'With no budget set, I divide cash above your buffer across the month, then separate today from tomorrow’s pace.',
        rows: [
          { label: 'Cash in bank', value: formatCompact(model.cash.liquidBalance, sym, code) },
          { label: '− Safety buffer', value: `−${formatCompact(model.cash.bufferTarget, sym, code)}` },
          { label: '= Safe room', value: formatCompact(leftInPlan, sym, code) },
          { label: `Start-of-day allowance ÷ ${daysIncludingToday} days incl today`, value: formatCompact(model.safeToSpend.dayStartAllowance, sym, code) },
          { label: '− Spent today', value: `−${formatCompact(model.safeToSpend.spentToday, sym, code)}` },
          { label: '= Remaining for today', value: `${formatCompact(model.safeToSpend.today, sym, code)} today`, highlight: true },
          { label: daysAfterToday > 0 ? `Tomorrow onward ÷ ${daysAfterToday} days` : 'Tomorrow onward', value: daysAfterToday > 0 ? `${formatCompact(model.safeToSpend.dailyPace, sym, code)} / day` : '—' },
        ],
        ctaLabel: 'Set a monthly plan',
        onCta: () => {
          setMathSheetKey(null);
          router.push('/settings/budget' as any);
        },
      };
    }

    if (mathSheetKey === 'cash30') {
      const next30Outflows = model.cash.projected30DayCommitments;
      const approxVar30 = model.cash.projected30DayVariableSpend;
      return {
        title: 'Your 30-day cash outlook',
        summary: 'Your projected balance after next payday arrives and covers next month’s rent & bills.',
        rows: [
          { label: 'Cash in bank now', value: formatCompact(model.cash.liquidBalance, sym, code) },
          {
            label: `+ Payday (${formatShortDate(model.income.nextExpectedDate)})`,
            value: `+${formatCompact(model.income.nextExpected, sym, code)}`,
          },
          { label: '− Bills & next-month fixed', value: `−${formatCompact(next30Outflows, sym, code)}` },
          { label: '− Usual 30d everyday spend', value: `−${formatCompact(approxVar30, sym, code)}` },
          {
            label: '= Cash in 30 days',
            value: formatCompact(model.cash.projected30DayBalance, sym, code),
            highlight: true,
          },
        ],
      };
    }

    if (mathSheetKey === 'freeCash') {
      return {
        title: 'What Free cash means',
        summary: 'Cash in your accounts right now after setting aside only bills due before your next salary.',
        rows: [
          { label: 'Cash in bank (after card dues)', value: formatCompact(model.cash.liquidBalance, sym, code) },
          { label: '− Bills before payday', value: `−${formatCompact(model.commitments.upcoming, sym, code)}` },
          { label: '= Truly free right now', value: formatCompact(afterBills, sym, code), highlight: true },
        ],
      };
    }

    if (mathSheetKey === 'buffer') {
      return {
        title: 'What your Buffer means',
        summary: 'How many months of essential bills and normal spending your current cash can cover.',
        rows: [
          { label: 'Your cash on hand', value: formatCompact(model.cash.liquidBalance, sym, code) },
          {
            label: '÷ 1-month cushion',
            value: formatCompact(model.cash.bufferTarget, sym, code),
            isCushionTarget: true,
          },
          { label: '= Cushion', value: `${bufferMultiple.toFixed(1)}× covered`, highlight: true },
        ],
      };
    }

    if (mathSheetKey === 'billsTotal') {
      return {
        title: 'Bills due vs. covered by salary',
        summary: 'Only bills due this month come out of today’s cash. Next month’s bills & rent wait for your payday.',
        rows: [
          ...thisCycleBills.map((it) => ({
            label: `${it.label} (${formatDueShort(it.date)})`,
            value: formatCompact(it.amount, sym, code),
          })),
          {
            label: 'Due this cycle',
            value: formatCompact(model.commitments.upcoming, sym, code),
            highlight: true,
          },
        ],
      };
    }

    return null;
  }, [
    mathSheetKey,
    paceExplainInfo,
    model,
    planTotal,
    afterBills,
    bufferMultiple,
    thisCycleBills,
    sym,
    code,
    router,
    openSimulator,
  ]);

  const activeVaults = useMemo(
    () => savingsVaults.filter((v) => !v.isCompleted && (v.targetAmount || 0) > 0),
    [savingsVaults]
  );

  const simEndOfMonth =
    model.currentMonth.spent +
    simDailyCap * simulationDays +
    model.commitments.subscriptions +
    model.commitments.fixedCategories;
  const simDelta = planTotal > 0 ? planTotal - simEndOfMonth : 0;
  const safePreset = Math.max(0, Math.round(model.safeToSpend.dailyPace));

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top, 8) }]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scrollContent,
          Platform.OS === 'web' && styles.webScrollContent,
          { paddingBottom: Math.max(insets.bottom + 108, 132) },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <Animated.View style={[{ width: contentWidth }, enterStyle]}>
          {/* Clean Editorial Header */}
          <View style={styles.headerBlock}>
            <View style={styles.headerKickerRow}>
              <Sparkles size={13} color={TONE.peach} />
              <AppText style={styles.headerKickerText}>{paydayKicker}</AppText>
            </View>
            <AppText style={styles.headerTitle} numberOfLines={1} adjustsFontSizeToFit>
              {greetingTitle}
            </AppText>
            <AppText style={styles.headerSub} numberOfLines={1}>
              Here is what I learned from your spending.
            </AppText>
            {pendingTransactions && pendingTransactions.length > 0 ? (
              <PressableScale
                style={styles.pendingAlertPill}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setShowPendingModal(true);
                }}
              >
                <View style={styles.pendingAlertDot} />
                <AppText style={styles.pendingAlertText} numberOfLines={1}>
                  {pendingTransactions.length} unreviewed bank alert{pendingTransactions.length === 1 ? '' : 's'} · Review
                </AppText>
                <ChevronRight size={13} color={TONE.peach} />
              </PressableScale>
            ) : null}
          </View>

          {/* Hero Card */}
          <View style={styles.heroCard}>
            {hasModelData ? (
              <>
                <View style={styles.heroTopRow}>
                  <View style={styles.heroStatus}>
                    <View style={[styles.statusDot, { backgroundColor: riskColor }]} />
                    <AppText style={[styles.statusLabel, { color: riskColor }]}>
                      {model.isCurrentMonth ? statusText(model.cash.risk) : monthShortLabel(model.monthKey)}
                    </AppText>
                  </View>

                  {model.isCurrentMonth ? (
                    <LiquidGlassSegmentedControl<'today' | 'month30'>
                      compact
                      values={['today', 'month30']}
                      labels={{ today: 'Today', month30: '30-day' }}
                      selectedValue={heroMode}
                      onValueChange={(next) => {
                        if (next !== heroMode) {
                          toggleHeroMode();
                        }
                      }}
                      style={styles.heroSwitchGlass}
                    />
                  ) : null}
                </View>

                <View style={styles.heroMainRow}>
                  <View style={styles.heroFigureCol}>
                    <Animated.View style={heroFlipStyle}>
                      <AppText style={styles.heroSubLabel}>
                        {heroMode === 'today' && model.isCurrentMonth
                          ? 'Safe to spend'
                          : model.isCurrentMonth
                          ? '30-day cash'
                          : 'Flexible left'}
                      </AppText>

                      <View style={styles.heroAmountLine}>
                        <DashedExplainTrigger
                          dashColor={
                            heroMode === 'month30'
                              ? projected30 < 0
                                ? 'rgba(244,139,139,0.55)'
                                : 'rgba(169,223,191,0.55)'
                              : 'rgba(248,177,149,0.55)'
                          }
                          onTap={model.isCurrentMonth ? toggleHeroMode : () => setMathSheetKey('safeToday')}
                          onExplain={() =>
                            setMathSheetKey(
                              heroMode === 'month30' && model.isCurrentMonth ? 'cash30' : 'safeToday'
                            )
                          }
                        >
                          <AnimatedAmountText
                            value={
                              heroMode === 'today' && model.isCurrentMonth
                                ? model.safeToSpend.today
                                : model.isCurrentMonth
                                ? projected30
                                : model.safeToSpend.remainingThisMonth
                            }
                            format={(n) => formatCompact(n, sym, code)}
                            resetKey={`${model.monthKey}-${heroMode}`}
                            style={[
                              styles.heroNumber,
                              heroMode === 'month30' && {
                                color: projected30 < 0 ? TONE.danger : TONE.clear,
                              },
                            ]}
                          />
                        </DashedExplainTrigger>
                        {heroMode === 'today' && model.isCurrentMonth ? (
                          <AppText style={styles.heroUnit}>/day</AppText>
                        ) : null}
                      </View>

                      <AppText style={styles.heroHint}>
                        {heroMode === 'today' && model.isCurrentMonth
                          ? `${formatCompact(model.safeToSpend.remainingThisMonth, sym, code)} left · ${model.safeToSpend.daysIncludingToday} days incl today`
                          : `With ${formatShortDate(model.income.nextExpectedDate)} payday`}
                      </AppText>
                    </Animated.View>
                  </View>

                  {model.isCurrentMonth && planTotal > 0 ? (
                    <HeroPlanRing
                      spentRatio={spentRatio}
                      ringColor={
                        spentRatio >= 1
                          ? TONE.danger
                          : spentRatio >= 0.9
                          ? TONE.watch
                          : TONE.peach
                      }
                      centerTop={`${planPercent}%`}
                      centerSub="of plan"
                    />
                  ) : null}
                </View>

                <View style={styles.heroChipsRow}>
                  <View style={styles.heroChip}>
                    <AppText style={styles.heroChipLabel}>Free cash</AppText>
                    <DashedExplainTrigger onExplain={() => setMathSheetKey('freeCash')}>
                      <AppText style={styles.heroChipVal}>
                        {formatCompact(afterBills, sym, code)}
                      </AppText>
                    </DashedExplainTrigger>
                  </View>

                  <View style={styles.heroChip}>
                    <AppText style={styles.heroChipLabel}>Spent</AppText>
                    <AppText style={styles.heroChipVal}>
                      {formatCompact(model.currentMonth.spent, sym, code)}
                    </AppText>
                  </View>

                      <View style={styles.heroChip}>
                        <AppText style={styles.heroChipLabel}>Buffer</AppText>
                        {model.cash.bufferTarget > 0 ? (
                          <DashedExplainTrigger
                            dashColor={bufferMultiple >= 1 ? 'rgba(169,223,191,0.55)' : undefined}
                            onExplain={() => {
                              setShowCushionDetails(false);
                              setMathSheetKey('buffer');
                            }}
                          >
                            <AppText
                              style={[
                                styles.heroChipVal,
                                bufferMultiple >= 1 && { color: TONE.clear },
                              ]}
                            >
                              {`${bufferMultiple.toFixed(1)}×`}
                            </AppText>
                          </DashedExplainTrigger>
                        ) : (
                          <AppText style={styles.heroChipVal}>—</AppText>
                        )}
                      </View>
                </View>

                <AppText style={styles.holdCue}>
                  Hold any dashed number to see the math
                </AppText>
              </>
            ) : (
              <View style={styles.emptyHero}>
                <AppText style={styles.emptyTitle}>Still learning your baseline</AppText>
                <AppText style={styles.emptySub}>
                  Add a few days of spending or import a bank statement so I can learn your rhythm.
                </AppText>
                <View style={styles.emptyActions}>
                  <PressableScale
                    style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.glassButtonTouch : styles.primaryAction}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      router.push('/(tabs)/import' as any);
                    }}
                  >
                    {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                      <GlassView
                        style={[styles.primaryAction, styles.primaryActionGlass]}
                        isInteractive={true}
                        glassEffectStyle="regular"
                        colorScheme="dark"
                        tintColor={TONE.peach}
                      >
                        <Upload size={15} color="#14151B" />
                        <AppText style={styles.primaryActionText}>Import statement</AppText>
                      </GlassView>
                    ) : (
                      <>
                        <Upload size={15} color="#14151B" />
                        <AppText style={styles.primaryActionText}>Import statement</AppText>
                      </>
                    )}
                  </PressableScale>
                  <PressableScale
                    style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.glassButtonTouch : styles.secondaryAction}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setShowAddTxModal(true);
                    }}
                  >
                    {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                      <GlassView
                        style={[styles.secondaryAction, styles.secondaryActionGlass]}
                        isInteractive={true}
                        glassEffectStyle="regular"
                        colorScheme="dark"
                      >
                        <Plus size={15} color={expenseColors.textPrimary} />
                        <AppText style={styles.secondaryActionText}>Add entry</AppText>
                      </GlassView>
                    ) : (
                      <>
                        <Plus size={15} color={expenseColors.textPrimary} />
                        <AppText style={styles.secondaryActionText}>Add entry</AppText>
                      </>
                    )}
                  </PressableScale>
                </View>
              </View>
            )}
          </View>

          {hasModelData ? (
            <>
              {/* Trajectory & Essentials/Lifestyle Split */}
              <View style={styles.sectionGap} />
              <TrajectoryCard
                model={model}
                patterns={patterns}
                sym={sym}
                currencyCode={code}
                onExplainPace={(info) => {
                  setPaceExplainInfo(info);
                  setMathSheetKey('paceDelta');
                }}
              />

              {/* Signals: Watch, Tip, Win */}
              {signals.length > 0 ? (
                <>
                  <View style={styles.sectionGap} />
                  <View style={styles.sectionCard}>
                    <View style={styles.signalsHeaderRow}>
                      <AppText style={styles.cardHeading}>What I noticed</AppText>
                      <TouchableOpacity
                        style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.glassPillTouch : styles.simPill}
                        onPress={() => {
                          Haptics.selectionAsync().catch(() => {});
                          openSimulator();
                        }}
                        activeOpacity={0.8}
                      >
                        {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                          <GlassView
                            style={[styles.simPill, styles.simPillGlass]}
                            isInteractive={true}
                            glassEffectStyle="regular"
                            colorScheme="dark"
                            tintColor="rgba(248, 177, 149, 0.22)"
                          >
                            <SlidersHorizontal size={12} color={TONE.peach} />
                            <AppText style={styles.simPillText}>Test limit</AppText>
                          </GlassView>
                        ) : (
                          <>
                            <SlidersHorizontal size={12} color={TONE.peach} />
                            <AppText style={styles.simPillText}>Test limit</AppText>
                          </>
                        )}
                      </TouchableOpacity>
                    </View>

                    <View style={styles.signalsList}>
                      {signals.map((item, idx) => (
                        <PressableScale
                          key={item.id}
                          style={[styles.signalRow, idx > 0 && styles.rowHairline]}
                          onPress={item.onPress}
                        >
                          <View style={styles.signalIconCol}>
                            {item.tag === 'Watch' ? (
                              <AlertTriangle size={16} color={item.tone} />
                            ) : item.tag === 'Win' ? (
                              <Award size={16} color={item.tone} />
                            ) : (
                              <Sparkles size={16} color={item.tone} />
                            )}
                          </View>

                          <View style={styles.signalCopy}>
                            <AppText style={styles.signalTitle} numberOfLines={2}>
                              {item.title}
                            </AppText>
                            <AppText style={styles.signalMeta} numberOfLines={3}>
                              {item.meta}
                            </AppText>
                            {item.ratio !== undefined ? (
                              <View style={styles.miniBarTrack}>
                                <View
                                  style={[
                                    styles.miniBarFill,
                                    {
                                      width: `${Math.round(item.ratio * 100)}%`,
                                      backgroundColor: item.tone,
                                    },
                                  ]}
                                />
                              </View>
                            ) : null}
                          </View>

                          <View style={styles.signalRightCol}>
                            <View style={[styles.signalTag, { backgroundColor: `${item.tone}1C` }]}>
                              <AppText style={[styles.signalTagText, { color: item.tone }]}>
                                {item.tag}
                              </AppText>
                            </View>
                            <ChevronRight size={15} color={expenseColors.textMuted} />
                          </View>
                        </PressableScale>
                      ))}
                    </View>
                  </View>
                </>
              ) : null}

              {/* Payday-Smart Upcoming Card */}
              <View style={styles.sectionGap} />
              <View style={styles.sectionCard}>
                <View style={styles.billsHeader}>
                  <View style={styles.paceTitleWrap}>
                    <AppText style={styles.cardHeading}>Upcoming</AppText>
                    <AppText style={styles.paceSubCopy}>
                      Due before your next salary arrives
                    </AppText>
                  </View>
                  <DashedExplainTrigger
                    dashColor="rgba(248,177,149,0.55)"
                    onExplain={() => setMathSheetKey('billsTotal')}
                  >
                    <AppText style={styles.billsTotal}>
                      {formatCompact(model.commitments.upcoming, sym, code)}
                    </AppText>
                  </DashedExplainTrigger>
                </View>

                {visibleBills.length > 0 ? (
                  <View style={styles.billsList}>
                    {visibleBills.map((item, idx) => {
                      const subId = item.kind === 'subscription' ? item.id.split(':')[1] : undefined;
                      const isSub = item.kind === 'subscription' && isTrueSubscription(subId, item.label);
                      return (
                        <PressableScale
                          key={item.id}
                          style={[styles.billRow, idx > 0 && styles.rowHairline]}
                          onPress={() => handleBillPress(item.id, item.kind, item.label)}
                        >
                          <View style={styles.billIconCol}>
                            {item.kind === 'card' ? (
                              <WalletCards size={16} color={TONE.blue} />
                            ) : isSub ? (
                              <CalendarClock size={16} color={TONE.peach} />
                            ) : (
                              <Clock3 size={16} color={expenseColors.textSecondary} />
                            )}
                          </View>
                          <View style={styles.billCopy}>
                            <AppText style={styles.billLabel} numberOfLines={1}>
                              {item.label}
                            </AppText>
                            <AppText style={styles.billDate}>
                              {formatDueShort(item.date)}
                              {item.kind === 'subscription' ? (isSub ? ' · Subscription' : ' · Recurring') : ''}
                            </AppText>
                          </View>
                          <AppText style={styles.billAmount}>
                            {formatCompact(item.amount, sym, code)}
                          </AppText>
                          <ChevronRight size={14} color={expenseColors.textMuted} />
                        </PressableScale>
                      );
                    })}
                  </View>
                ) : (
                  <AppText style={styles.noBillsText}>
                    Nothing due before your next salary.
                  </AppText>
                )}

                {thisCycleBills.length > 3 ? (
                  <TouchableOpacity
                    style={styles.expandRow}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setShowAllBills((p) => !p);
                    }}
                    activeOpacity={0.75}
                  >
                    <AppText style={styles.expandText}>
                      {showAllBills ? 'Show less' : `Show all ${thisCycleBills.length}`}
                    </AppText>
                    {showAllBills ? (
                      <ChevronUp size={14} color={expenseColors.textSecondary} />
                    ) : (
                      <ChevronDown size={14} color={expenseColors.textSecondary} />
                    )}
                  </TouchableOpacity>
                ) : null}

                {/* Salary Arrival & Next-Cycle Coverage */}
                {(model.isCurrentMonth && model.income.nextExpected > 0) ||
                afterPaydayItems.length > 0 ||
                model.commitments.nextMonthFixed > 0 ? (
                  <View style={styles.nextCycleSection}>
                    {model.isCurrentMonth && model.income.nextExpected > 0 ? (
                      <View style={styles.paydayHeaderRow}>
                        <View style={styles.paydayLeft}>
                          <ArrowDownRight size={15} color={TONE.clear} />
                          <AppText style={styles.paydayTitle}>
                            Payday · {formatShortDate(model.income.nextExpectedDate)}
                          </AppText>
                        </View>
                        <AppText style={styles.paydayAmount}>
                          +{formatCompact(model.income.nextExpected, sym, code)}
                        </AppText>
                      </View>
                    ) : null}

                    {afterPaydayItems.length > 0 || model.commitments.nextMonthFixed > 0 ? (
                      <View style={styles.afterPaydayList}>
                        <AppText style={styles.afterPaydayEyebrow}>Covered after payday</AppText>

                        {afterPaydayItems.map((item, idx) => {
                          const subId = item.kind === 'subscription' ? item.id.split(':')[1] : undefined;
                          const isSub = item.kind === 'subscription' && isTrueSubscription(subId, item.label);
                          return (
                            <PressableScale
                              key={item.id}
                              style={[styles.afterBillRow, idx > 0 && styles.rowHairline]}
                              onPress={() => handleBillPress(item.id, item.kind, item.label)}
                            >
                              <View style={styles.billIconCol}>
                                {item.kind === 'card' ? (
                                  <WalletCards size={15} color={TONE.blue} />
                                ) : isSub ? (
                                  <CalendarClock size={15} color={TONE.peach} />
                                ) : (
                                  <Clock3 size={15} color={expenseColors.textSecondary} />
                                )}
                              </View>
                              <View style={styles.billCopy}>
                                <AppText style={styles.afterBillTitle} numberOfLines={1}>
                                  {item.label}
                                </AppText>
                                <AppText style={styles.afterBillMeta}>
                                  {formatDueShort(item.date)} · {isSub ? 'Subscription' : 'Recurring'}
                                </AppText>
                              </View>
                              <AppText style={styles.afterBillAmt}>
                                {formatCompact(item.amount, sym, code)}
                              </AppText>
                              <ChevronRight size={14} color={expenseColors.textMuted} />
                            </PressableScale>
                          );
                        })}

                        {model.commitments.nextMonthFixed > 0 ? (
                          <View
                            style={[
                              styles.afterBillRow,
                              afterPaydayItems.length > 0 && styles.rowHairline,
                            ]}
                          >
                            <View style={styles.billIconCol}>
                              <Clock3 size={15} color={expenseColors.textMuted} />
                            </View>
                            <View style={styles.billCopy}>
                              <AppText style={styles.afterBillTitle} numberOfLines={1}>
                                Next month fixed
                              </AppText>
                              <AppText style={styles.afterBillMeta}>
                                Rent & usual monthly essentials
                              </AppText>
                            </View>
                            <AppText style={styles.afterBillAmt}>
                              {formatCompact(model.commitments.nextMonthFixed, sym, code)}
                            </AppText>
                            <View style={styles.chevronSpacer} />
                          </View>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </>
          ) : null}
        </Animated.View>
      </ScrollView>

      {/* Sheet 1: Hold-to-Explain Math Sheet */}
      <SwipeDownSheet
        visible={Boolean(activeMathContent)}
        fitToContents
        containerStyle={styles.nativeSheetContainer}
        onClose={() => {
          setMathSheetKey(null);
          setPaceExplainInfo(null);
          setShowCushionDetails(false);
        }}
      >
        {activeMathContent ? (
          <View style={styles.sheetContentWrap}>
            <View style={styles.sheetTopHeaderRow}>
              <View style={styles.sheetHeaderRow}>
                <ShieldCheck size={17} color={TONE.peach} />
                <AppText style={styles.sheetEyebrow}>On-device AI math</AppText>
              </View>
              <TouchableOpacity
                style={styles.sheetCloseBtn}
                onPress={() => {
                  setMathSheetKey(null);
                  setPaceExplainInfo(null);
                  setShowCushionDetails(false);
                }}
                hitSlop={10}
              >
                <X size={16} color={expenseColors.textSecondary} />
              </TouchableOpacity>
            </View>
            <AppText style={styles.sheetTitle}>{activeMathContent.title}</AppText>
            <AppText style={styles.sheetSummary}>{activeMathContent.summary}</AppText>

            <View style={styles.mathCard}>
              {activeMathContent.rows.map((row: any, idx: number) => (
                <React.Fragment key={row.label + idx}>
                  <View
                    style={[
                      styles.mathRow,
                      idx > 0 && styles.rowHairline,
                      row.highlight && styles.mathRowHighlight,
                    ]}
                  >
                    <AppText
                      style={[styles.mathLabel, row.highlight && styles.mathLabelHighlight]}
                    >
                      {row.label}
                    </AppText>
                    {row.isCushionTarget ? (
                      <DashedExplainTrigger
                        dashColor="rgba(248,177,149,0.55)"
                        onExplain={() => setShowCushionDetails((prev) => !prev)}
                      >
                        <AppText style={[styles.mathValue, { color: TONE.peach }]}>
                          {row.value}
                        </AppText>
                      </DashedExplainTrigger>
                    ) : (
                      <AppText
                        style={[styles.mathValue, row.highlight && styles.mathValueHighlight]}
                      >
                        {row.value}
                      </AppText>
                    )}
                  </View>

                  {row.isCushionTarget && showCushionDetails ? (
                    <View style={styles.cushionSubBox}>
                      <AppText style={styles.cushionSubTitle}>
                        How your {formatCompact(model.cash.bufferTarget, sym, code)} 1-month cushion adds up
                      </AppText>
                      <View style={styles.cushionSubRow}>
                        <AppText style={styles.cushionSubLabel}>Rent & fixed bills</AppText>
                        <AppText style={styles.cushionSubVal}>
                          {formatCompact(model.cash.bufferBreakdown.fixedMonthly, sym, code)}
                        </AppText>
                      </View>
                      <View style={styles.cushionSubRow}>
                        <AppText style={styles.cushionSubLabel}>+ Subscriptions & EMIs</AppText>
                        <AppText style={styles.cushionSubVal}>
                          +{formatCompact(model.cash.bufferBreakdown.recurringMonthly, sym, code)}
                        </AppText>
                      </View>
                      <View style={styles.cushionSubRow}>
                        <AppText style={styles.cushionSubLabel} numberOfLines={1}>
                          + Basics (35% of {formatCompact(model.cash.bufferBreakdown.usualVariableMonthly, sym, code)} avg)
                        </AppText>
                        <AppText style={styles.cushionSubVal}>
                          +{formatCompact(model.cash.bufferBreakdown.leanEverydayMonthly, sym, code)}
                        </AppText>
                      </View>
                      <AppText style={styles.cushionSubFoot}>
                        Added together from your rent, recurring bills, and 35% of your usual monthly everyday spend so core living is covered.
                      </AppText>
                    </View>
                  ) : null}
                </React.Fragment>
              ))}
            </View>

            {mathSheetKey === 'buffer' && !showCushionDetails ? (
              <AppText style={styles.cushionTapHint}>
                Tap or hold the dashed {formatCompact(model.cash.bufferTarget, sym, code)} cushion above to see how it is calculated
              </AppText>
            ) : null}

            {activeMathContent.ctaLabel && activeMathContent.onCta ? (
              <PressableScale
                style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.sheetCtaTouch : styles.sheetCta}
                onPress={activeMathContent.onCta}
              >
                {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                  <GlassView
                    style={[styles.sheetCta, styles.sheetCtaGlass]}
                    isInteractive={true}
                    glassEffectStyle="regular"
                    colorScheme="dark"
                    tintColor={TONE.peach}
                  >
                    <AppText style={styles.sheetCtaText}>{activeMathContent.ctaLabel}</AppText>
                  </GlassView>
                ) : (
                  <AppText style={styles.sheetCtaText}>{activeMathContent.ctaLabel}</AppText>
                )}
              </PressableScale>
            ) : null}
          </View>
        ) : (
          <View />
        )}
      </SwipeDownSheet>

      <AddTransactionModal visible={showAddTxModal} onClose={() => setShowAddTxModal(false)} />
      <ReviewPendingModal visible={showPendingModal} onClose={() => setShowPendingModal(false)} />
      <AccountsListModal
        visible={showManageGoalsModal}
        initialTab="goals"
        onClose={() => setShowManageGoalsModal(false)}
      />

      {/* Sheet 2: Interactive Daily Cap Simulator */}
      <SwipeDownSheet
        visible={showSimulator}
        fitToContents
        containerStyle={styles.nativeSheetContainer}
        onClose={() => setShowSimulator(false)}
      >
        <View style={styles.sheetContentWrap}>
          <View style={styles.sheetTopHeaderRow}>
            <View style={styles.sheetHeaderRow}>
              <SlidersHorizontal size={16} color={TONE.peach} />
              <AppText style={styles.sheetEyebrow}>Test your daily limit</AppText>
            </View>
            <TouchableOpacity
              style={styles.sheetCloseBtn}
              onPress={() => setShowSimulator(false)}
              hitSlop={10}
            >
              <X size={16} color={expenseColors.textSecondary} />
            </TouchableOpacity>
          </View>
          <AppText style={styles.sheetTitle}>What if you spend less each day?</AppText>
          <AppText style={styles.sheetSummary}>
            Pick a daily budget for everyday buys from tomorrow for {simulationDays} days to see how your month finishes.
          </AppText>

          <View style={styles.simControlBox}>
            <TouchableOpacity
              style={styles.simStepBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSimDailyCap((v) => Math.max(0, v - 50));
              }}
            >
              <Minus size={18} color={expenseColors.textPrimary} />
            </TouchableOpacity>
            <View style={styles.simCenter}>
              <AppText style={styles.simCapValue} numberOfLines={1} adjustsFontSizeToFit>
                {`${formatCompact(simDailyCap, sym, code)}/day`}
              </AppText>
              <AppText style={styles.simCapSub} numberOfLines={1}>
                {`+${formatCompact(simDailyCap * simulationDays, sym, code)} over ${simulationDays} days`}
              </AppText>
            </View>
            <TouchableOpacity
              style={styles.simStepBtn}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSimDailyCap((v) => v + 50);
              }}
            >
              <Plus size={18} color={expenseColors.textPrimary} />
            </TouchableOpacity>
          </View>

          <View style={styles.simPresetsRow}>
            {[safePreset, 100, 200, 300]
              .filter((v, i, arr) => arr.indexOf(v) === i)
              .map((preset) => (
                <TouchableOpacity
                  key={preset}
                  style={[
                    styles.simPresetChip,
                    simDailyCap === preset && styles.simPresetChipActive,
                  ]}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSimDailyCap(preset);
                  }}
                >
                  <AppText
                    style={[
                      styles.simPresetText,
                      simDailyCap === preset && styles.simPresetTextActive,
                    ]}
                  >
                    {preset === safePreset ? `Safe ${formatCompact(preset, sym, code)}` : formatCompact(preset, sym, code)}
                  </AppText>
                </TouchableOpacity>
              ))}
          </View>

          <View style={styles.mathCard}>
            <View style={styles.mathRow}>
              <AppText style={styles.mathLabel}>Projected month total</AppText>
              <AppText style={styles.mathValue}>
                {formatCompact(simEndOfMonth, sym, code)}
              </AppText>
            </View>
            {planTotal > 0 ? (
              <View style={[styles.mathRow, styles.rowHairline]}>
                <AppText style={styles.mathLabelHighlight}>
                  {simDelta >= 0 ? 'Under your plan by' : 'Over your plan by'}
                </AppText>
                <AppText
                  style={[
                    styles.mathValueHighlight,
                    { color: simDelta >= 0 ? TONE.clear : TONE.watch },
                  ]}
                >
                  {formatCompact(Math.abs(simDelta), sym, code)}
                </AppText>
              </View>
            ) : null}
          </View>

          <PressableScale
            style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.sheetCtaTouch : styles.sheetCta}
            onPress={() => {
              setShowSimulator(false);
              router.push('/settings/budget' as any);
            }}
          >
            {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
              <GlassView
                style={[styles.sheetCta, styles.sheetCtaGlass]}
                isInteractive={true}
                glassEffectStyle="regular"
                colorScheme="dark"
                tintColor={TONE.peach}
              >
                <AppText style={styles.sheetCtaText}>Edit monthly budget</AppText>
              </GlassView>
            ) : (
              <AppText style={styles.sheetCtaText}>Edit monthly budget</AppText>
            )}
          </PressableScale>
        </View>
      </SwipeDownSheet>

      {/* Sheet 3: Savings Goals Sheet */}
      <SwipeDownSheet
        visible={showGoalsSheet}
        fitToContents
        containerStyle={styles.nativeSheetContainer}
        onClose={() => setShowGoalsSheet(false)}
      >
        <View style={styles.sheetContentWrap}>
          <View style={styles.sheetTopHeaderRow}>
            <View style={styles.sheetHeaderRow}>
              <Target size={16} color={TONE.clear} />
              <AppText style={[styles.sheetEyebrow, { color: TONE.clear }]}>Savings progress</AppText>
            </View>
            <TouchableOpacity
              style={styles.sheetCloseBtn}
              onPress={() => setShowGoalsSheet(false)}
              hitSlop={10}
            >
              <X size={16} color={expenseColors.textSecondary} />
            </TouchableOpacity>
          </View>
          <AppText style={styles.sheetTitle}>Your active goals</AppText>
          <AppText style={styles.sheetSummary}>
            {formatCompact(model.goals.totalSaved, sym, code)} saved across {activeVaults.length} goal{activeVaults.length === 1 ? '' : 's'} ({model.goals.progressPercent}% overall).
          </AppText>

          <View style={styles.mathCard}>
            {activeVaults.map((v, idx) => {
              const pct = clamp(Math.round((v.currentAmount / Math.max(1, v.targetAmount)) * 100), 0, 100);
              return (
                <View key={v.id} style={[styles.vaultRow, idx > 0 && styles.rowHairline]}>
                  <View style={styles.vaultTop}>
                    <View style={styles.vaultLeft}>
                      <View style={[styles.vaultDot, { backgroundColor: v.color || TONE.clear }]} />
                      <AppText style={styles.vaultName}>{v.name}</AppText>
                    </View>
                    <AppText style={styles.vaultPct}>{pct}%</AppText>
                  </View>
                  <AppText style={styles.vaultAmounts}>
                    {formatCompact(v.currentAmount, sym, code)} of {formatCompact(v.targetAmount, sym, code)}
                  </AppText>
                  <View style={styles.miniBarTrack}>
                    <View
                      style={[
                        styles.miniBarFill,
                        { width: `${pct}%`, backgroundColor: v.color || TONE.clear },
                      ]}
                    />
                  </View>
                </View>
              );
            })}
          </View>

          <PressableScale
            style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.sheetCtaTouch : styles.sheetCta}
            onPress={() => {
              setShowGoalsSheet(false);
              setShowManageGoalsModal(true);
            }}
          >
            {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
              <GlassView
                style={[styles.sheetCta, styles.sheetCtaGlass]}
                isInteractive={true}
                glassEffectStyle="regular"
                colorScheme="dark"
                tintColor={TONE.clear}
              >
                <AppText style={styles.sheetCtaText}>Manage or deposit to goals</AppText>
              </GlassView>
            ) : (
              <AppText style={styles.sheetCtaText}>Manage or deposit to goals</AppText>
            )}
          </PressableScale>
        </View>
      </SwipeDownSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: expenseColors.bgPrimary,
  },
  scrollContent: {
    alignItems: 'center',
    paddingTop: 6,
  },
  webScrollContent: {
    paddingTop: 48,
  },

  headerBlock: {
    paddingTop: 6,
    paddingBottom: 20,
  },
  headerKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerKickerText: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  headerTitle: {
    color: expenseColors.textPrimary,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.7,
    marginTop: 4,
  },
  headerSub: {
    color: expenseColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 3,
  },
  pendingAlertPill: {
    alignSelf: 'flex-start',
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(248, 177, 149, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(248, 177, 149, 0.28)',
  },
  pendingAlertDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: TONE.peach,
  },
  pendingAlertText: {
    color: TONE.peach,
    fontSize: 12,
    fontWeight: '600',
  },

  heroCard: {
    padding: 22,
    borderRadius: CARD_RADIUS,
    backgroundColor: '#161820',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    gap: 12,
  },
  heroStatus: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  heroSwitchGlass: {
    flexShrink: 0,
    alignSelf: 'center',
    alignItems: 'flex-end',
  },

  heroMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    gap: 14,
  },
  heroFigureCol: {
    flex: 1,
    minWidth: 0,
  },
  heroSubLabel: {
    color: expenseColors.textSecondary,
    fontSize: 13,
    fontWeight: '500',
  },
  heroAmountLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginTop: 4,
  },
  heroNumber: {
    color: TONE.peach,
    fontSize: 46,
    lineHeight: 50,
    fontWeight: '700',
    letterSpacing: -1.8,
    fontVariant: ['tabular-nums'],
  },
  heroUnit: {
    color: expenseColors.textSubtle,
    fontSize: 16,
    fontWeight: '500',
  },
  heroHint: {
    color: expenseColors.textSubtle,
    fontSize: 13,
    fontWeight: '500',
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },

  dashedWrap: {
    alignSelf: 'flex-start',
  },
  dashedInner: {
    alignSelf: 'flex-start',
  },
  dashedSvg: {
    marginTop: 1,
  },

  ringWrap: {
    width: 94,
    height: 94,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringValue: {
    color: expenseColors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  ringLabel: {
    color: expenseColors.textMuted,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },

  heroChipsRow: {
    flexDirection: 'row',
    marginTop: 22,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
    gap: 12,
  },
  heroChip: {
    flex: 1,
    minWidth: 0,
  },
  heroChipLabel: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    fontWeight: '500',
  },
  heroChipVal: {
    color: expenseColors.textPrimary,
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  holdCue: {
    color: expenseColors.textMuted,
    fontSize: 11,
    marginTop: 14,
  },

  emptyHero: {
    paddingVertical: 4,
  },
  emptyTitle: {
    color: expenseColors.textPrimary,
    fontSize: 21,
    lineHeight: 26,
    fontWeight: '700',
  },
  emptySub: {
    color: expenseColors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 8,
  },
  emptyActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 20,
  },
  glassButtonTouch: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  primaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: TONE.peach,
  },
  primaryActionGlass: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  primaryActionText: {
    color: '#14151B',
    fontSize: 13,
    fontWeight: '700',
  },
  secondaryAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  secondaryActionGlass: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  secondaryActionText: {
    color: expenseColors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },

  sectionGap: {
    height: 22,
  },
  sectionCard: {
    padding: 22,
    borderRadius: CARD_RADIUS,
    backgroundColor: expenseColors.bgCard,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  cardHeading: {
    color: expenseColors.textPrimary,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '600',
    letterSpacing: -0.3,
  },

  paceHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  paceTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  paceSubCopy: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 3,
  },
  paceMonthPill: {
    flexShrink: 0,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  paceMonthPillText: {
    color: expenseColors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },

  inlineReadout: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    gap: 8,
  },
  inlineReadoutLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: 7,
  },
  inlineDay: {
    color: TONE.peach,
    fontSize: 12,
    fontWeight: '600',
  },
  inlineValue: {
    color: expenseColors.textPrimary,
    fontSize: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  inlineUsual: {
    color: expenseColors.textMuted,
    fontSize: 13,
    fontVariant: ['tabular-nums'],
  },
  inlineReadoutRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inlineDelta: {
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  inlineReset: {
    color: TONE.peach,
    fontSize: 12,
    fontWeight: '600',
  },

  chartWrap: {
    height: 146,
    marginTop: 8,
    position: 'relative',
  },
  chartRefLabel: {
    position: 'absolute',
    left: 4,
    height: 14,
    justifyContent: 'center',
    zIndex: 2,
  },
  chartRefLabelText: {
    color: 'rgba(255, 255, 255, 0.58)',
    fontSize: 10,
    lineHeight: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  inlineFixedBadge: {
    color: TONE.blue,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  chartAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  chartAxisText: {
    flex: 1,
    color: expenseColors.textMuted,
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  chartKeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 10,
  },
  chartKeyItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  chartKeyDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  chartKeySolid: {
    width: 11,
    height: 2.5,
    borderRadius: 2,
  },
  chartKeyDashed: {
    width: 11,
    height: 0,
    borderTopWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#646A7A',
  },
  chartKeyLabel: {
    color: expenseColors.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },

  learnedBlock: {
    marginTop: 18,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  splitHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  splitTitle: {
    color: expenseColors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  splitRatioText: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  splitBarTrack: {
    flexDirection: 'row',
    height: 7,
    borderRadius: 99,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.06)',
    gap: 2,
    marginTop: 10,
  },
  splitBarSeg: {
    height: '100%',
  },
  learnedText: {
    color: expenseColors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 10,
  },

  signalsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  glassPillTouch: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  simPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(248,177,149,0.1)',
  },
  simPillGlass: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  simPillText: {
    color: TONE.peach,
    fontSize: 12,
    fontWeight: '600',
  },
  signalsList: {
    marginTop: 10,
  },
  signalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 16,
  },
  rowHairline: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  signalIconCol: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signalCopy: {
    flex: 1,
    minWidth: 0,
  },
  signalTitle: {
    color: expenseColors.textPrimary,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
  },
  signalMeta: {
    color: expenseColors.textSubtle,
    fontSize: 13,
    lineHeight: 22,
    marginTop: 9,
    fontVariant: ['tabular-nums'],
  },
  signalRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    width: 78,
  },
  signalTag: {
    minWidth: 52,
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  signalTagText: {
    fontSize: 11,
    fontWeight: '600',
  },
  miniBarTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(255,255,255,0.07)',
    overflow: 'hidden',
    marginTop: 8,
  },
  miniBarFill: {
    height: '100%',
    borderRadius: 99,
  },

  billsHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  billsTotal: {
    color: TONE.peach,
    fontSize: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  billsList: {
    marginTop: 12,
  },
  billRow: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
  },
  billIconCol: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  billCopy: {
    flex: 1,
    minWidth: 0,
  },
  billLabel: {
    color: expenseColors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  billDate: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    marginTop: 2,
  },
  billAmount: {
    color: expenseColors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  noBillsText: {
    color: expenseColors.textSubtle,
    fontSize: 13,
    marginTop: 14,
  },
  expandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingTop: 14,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.06)',
  },
  expandText: {
    color: expenseColors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },

  nextCycleSection: {
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.07)',
  },
  paydayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(169,223,191,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(169,223,191,0.18)',
  },
  paydayLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  paydayTitle: {
    color: expenseColors.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  paydayAmount: {
    color: TONE.clear,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  afterPaydayList: {
    marginTop: 14,
  },
  afterPaydayEyebrow: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 4,
  },
  afterBillRow: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
  },
  afterBillTitle: {
    color: expenseColors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
  },
  afterBillMeta: {
    color: expenseColors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  afterBillAmt: {
    color: expenseColors.textSecondary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  chevronSpacer: {
    width: 14,
  },

  // Native @expo/ui Liquid Glass BottomSheet Styles
  nativeSheetContainer: {
    backgroundColor: '#171922',
    paddingTop: 28,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  sheetContentWrap: {
    width: '100%',
  },
  sheetTopHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  sheetCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  cushionSubBox: {
    marginBottom: 10,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(248,177,149,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(248,177,149,0.18)',
  },
  cushionSubTitle: {
    color: TONE.peach,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  cushionSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  cushionSubLabel: {
    flex: 1,
    marginRight: 10,
    color: expenseColors.textSecondary,
    fontSize: 12,
  },
  cushionSubVal: {
    color: expenseColors.textPrimary,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  cushionSubFoot: {
    color: expenseColors.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 6,
  },
  cushionTapHint: {
    color: expenseColors.textMuted,
    fontSize: 11,
    marginTop: 10,
  },

  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 6,
  },
  sheetEyebrow: {
    color: TONE.peach,
    fontSize: 12,
    fontWeight: '600',
  },
  sheetTitle: {
    color: expenseColors.textPrimary,
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '700',
    marginTop: 8,
  },
  sheetSummary: {
    color: expenseColors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  mathCard: {
    marginTop: 18,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
  },
  mathRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  mathRowHighlight: {
    paddingVertical: 14,
  },
  mathLabel: {
    flex: 1,
    color: expenseColors.textSecondary,
    fontSize: 13,
  },
  mathLabelHighlight: {
    color: expenseColors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  mathValue: {
    color: expenseColors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  mathValueHighlight: {
    color: TONE.peach,
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  sheetCtaTouch: {
    marginTop: 18,
    borderRadius: 14,
    overflow: 'hidden',
  },
  sheetCta: {
    marginTop: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: TONE.peach,
  },
  sheetCtaGlass: {
    marginTop: 0,
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  sheetCtaText: {
    color: '#14151B',
    fontSize: 14,
    fontWeight: '700',
  },

  simControlBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    padding: 14,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    gap: 12,
  },
  simStepBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  simCenter: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  simCapValue: {
    color: TONE.peach,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  simCapSub: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    marginTop: 3,
    fontVariant: ['tabular-nums'],
  },
  simPresetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  simPresetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  simPresetChipActive: {
    backgroundColor: 'rgba(248,177,149,0.18)',
  },
  simPresetText: {
    color: expenseColors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  simPresetTextActive: {
    color: TONE.peach,
  },

  vaultRow: {
    paddingVertical: 14,
  },
  vaultTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  vaultLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  vaultDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  vaultName: {
    color: expenseColors.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  vaultPct: {
    color: TONE.clear,
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  vaultAmounts: {
    color: expenseColors.textSubtle,
    fontSize: 12,
    marginTop: 4,
    fontVariant: ['tabular-nums'],
  },
});
