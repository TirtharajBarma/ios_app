import { isInsightSuppressed, type InsightMemory } from '../utils/insightMemory';

const now = 1_800_000_000_000;
const assert = (condition: boolean, message: string) => {
  if (!condition) throw new Error(message);
};

const memory: InsightMemory = {
  events: [{ id: 'food-spike', action: 'not_useful', recordedAt: now - 2 * 86_400_000 }],
};

assert(isInsightSuppressed(memory, 'food-spike', now), 'not useful feedback suppresses repeats');
assert(!isInsightSuppressed(memory, 'goal', now), 'unrelated insights stay visible');
assert(!isInsightSuppressed(memory, 'food-spike', now + 8 * 86_400_000), 'single dismissal expires');

console.log('insight memory checks passed');
