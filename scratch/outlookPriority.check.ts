import { selectOutlookCandidates, type OutlookPriorityCandidate } from '../utils/outlookPriority';
import type { InsightFeedbackEvent } from '../utils/insightMemory';

const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

const candidates: OutlookPriorityCandidate[] = [
  { id: 'risk', group: 'risk', base: 100, impact: 100, confidence: 95, actionability: 90, freshness: 90 },
  { id: 'risk:food', group: 'change', categoryId: 'food', base: 90, impact: 80, confidence: 85, actionability: 70, freshness: 85 },
  { id: 'habit:food', group: 'habit', categoryId: 'food', base: 80, impact: 70, confidence: 80, actionability: 70, freshness: 80 },
  { id: 'recovery', group: 'recovery', base: 80, impact: 80, confidence: 90, actionability: 95, freshness: 85 },
  { id: 'commitment', group: 'commitment', base: 75, impact: 70, confidence: 100, actionability: 85, freshness: 90 },
];

const danger = selectOutlookCandidates(candidates, 'danger', [], 4, 1_800_000_000_000);
assert(danger.some((item) => item.id === 'risk'), 'danger keeps the urgent risk');
assert(danger.some((item) => item.id === 'recovery'), 'danger keeps a recovery action');
assert(danger.some((item) => item.id === 'commitment'), 'danger keeps an upcoming commitment');
assert(!danger.some((item) => item.id === 'risk:food' && item.categoryId === 'food' && danger.some((other) => other.id === 'habit:food')), 'duplicate categories are avoided');

const events: InsightFeedbackEvent[] = [
  { id: 'risk', action: 'ignored', recordedAt: 1_800_000_000_000 - 2_000 },
  { id: 'commitment', action: 'completed', recordedAt: 1_800_000_000_000 - 2_000 },
];
const ranked = selectOutlookCandidates(candidates, 'danger', events, 4, 1_800_000_000_000);
assert(ranked.some((item) => item.id === 'commitment'), 'completed actions remain useful candidates');

console.log('outlook priority checks passed');

