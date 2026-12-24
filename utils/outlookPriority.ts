import type { InsightFeedbackEvent } from './insightMemory';

export type OutlookState = 'danger' | 'watch' | 'calm';

export type OutlookSignalGroup =
  | 'risk'
  | 'recovery'
  | 'commitment'
  | 'change'
  | 'habit'
  | 'action'
  | 'positive'
  | 'learning'
  | 'goal'
  | 'forecast'
  | 'money';

export interface OutlookPriorityCandidate {
  id: string;
  group: OutlookSignalGroup;
  categoryId?: string;
  base: number;
  impact: number;
  confidence: number;
  actionability: number;
  freshness: number;
}

interface CandidateScore extends OutlookPriorityCandidate {
  score: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const stateGroups: Record<OutlookState, OutlookSignalGroup[]> = {
  danger: ['risk', 'recovery', 'commitment'],
  watch: ['risk', 'change', 'habit', 'recovery', 'action', 'positive'],
  calm: ['positive', 'learning', 'goal', 'forecast'],
};

const scoreCandidate = (
  candidate: OutlookPriorityCandidate,
  events: InsightFeedbackEvent[],
  now: number
): CandidateScore => {
  const related = events.filter((event) => event.id === candidate.id);
  const recentShown = related.filter(
    (event) => ['shown', 'opened', 'accepted'].includes(event.action) && now - event.recordedAt < 14 * DAY_MS
  ).length;
  const ignored = related.filter((event) => event.action === 'ignored').length;
  const accepted = related.filter((event) => event.action === 'accepted').length;
  const completed = related.filter((event) => event.action === 'completed').length;
  const lastShown = related
    .filter((event) => ['shown', 'opened', 'accepted'].includes(event.action))
    .reduce((latest, event) => Math.max(latest, event.recordedAt), 0);
  const daysSinceShown = lastShown > 0 ? (now - lastShown) / DAY_MS : 30;
  const freshness = lastShown > 0
    ? Math.min(12, Math.max(-12, (daysSinceShown - 2) * 1.5))
    : 8;
  const outcomeBoost = Math.min(12, completed * 8 + accepted * 2);
  const fatiguePenalty = Math.min(24, recentShown * 4 + ignored * 3);
  const score = candidate.base
    + candidate.impact * 0.35
    + candidate.confidence * 0.2
    + candidate.actionability * 0.2
    + candidate.freshness * 0.15
    + freshness
    + outcomeBoost
    - fatiguePenalty;

  return { ...candidate, score };
};

const canAdd = (
  candidate: CandidateScore,
  selected: CandidateScore[],
  usedCategories: Set<string>
): boolean => {
  if (candidate.categoryId && usedCategories.has(candidate.categoryId)) return false;
  if (selected.some((item) => item.id === candidate.id)) return false;
  return true;
};

/**
 * Selects a small, state-aware set of Outlook signals.
 *
 * The selector deliberately allows fewer than maxItems: an empty slot is
 * better than inventing a low-value recommendation on a quiet day.
 */
export const selectOutlookCandidates = (
  candidates: OutlookPriorityCandidate[],
  state: OutlookState,
  events: InsightFeedbackEvent[],
  maxItems = 4,
  now = Date.now()
): OutlookPriorityCandidate[] => {
  const ranked = candidates
    .map((candidate) => scoreCandidate(candidate, events, now))
    .sort((a, b) => b.score - a.score);
  const selected: CandidateScore[] = [];
  const usedCategories = new Set<string>();

  const addBestFromGroup = (group: OutlookSignalGroup): void => {
    const candidate = ranked.find(
      (item) => item.group === group && canAdd(item, selected, usedCategories)
    );
    if (!candidate) return;
    selected.push(candidate);
    if (candidate.categoryId) usedCategories.add(candidate.categoryId);
  };

  for (const group of stateGroups[state]) {
    if (selected.length >= maxItems) break;
    addBestFromGroup(group);
  }

  for (const candidate of ranked) {
    if (selected.length >= maxItems) break;
    if (!canAdd(candidate, selected, usedCategories)) continue;
    selected.push(candidate);
    if (candidate.categoryId) usedCategories.add(candidate.categoryId);
  }

  return selected.map(({ score: _score, ...candidate }) => candidate);
};

