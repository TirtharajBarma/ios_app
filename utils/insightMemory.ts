import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@/utils/storage';

export type InsightFeedbackAction =
  | 'shown'
  | 'opened'
  | 'dismissed'
  | 'accepted'
  | 'completed'
  | 'ignored'
  | 'not_useful';

export interface InsightFeedbackEvent {
  id: string;
  action: InsightFeedbackAction;
  recordedAt: number;
  kind?: string;
  monthKey?: string;
}

export interface InsightMemory {
  events: InsightFeedbackEvent[];
}

export const INSIGHT_MEMORY_STORAGE_KEY = '@expense_insight_memory_v1';

const MAX_EVENTS = 120;
const DAY_MS = 86_400_000;
const EMPTY_MEMORY: InsightMemory = { events: [] };
const VALID_ACTIONS = new Set<InsightFeedbackAction>([
  'shown',
  'opened',
  'dismissed',
  'accepted',
  'completed',
  'ignored',
  'not_useful',
]);

const normalise = (value: unknown): InsightMemory => {
  if (!value || typeof value !== 'object') return EMPTY_MEMORY;
  const events = Array.isArray((value as { events?: unknown }).events)
    ? (value as { events: unknown[] }).events
        .filter((event): event is InsightFeedbackEvent => {
          if (!event || typeof event !== 'object') return false;
          const candidate = event as Partial<InsightFeedbackEvent>;
          return Boolean(
            candidate.id &&
              VALID_ACTIONS.has(candidate.action as InsightFeedbackAction) &&
              typeof candidate.recordedAt === 'number'
          );
        })
        .slice(-MAX_EVENTS)
    : [];
  return { events };
};

export async function loadInsightMemory(): Promise<InsightMemory> {
  try {
    const raw = await AsyncStorage.getItem(INSIGHT_MEMORY_STORAGE_KEY);
    return raw ? normalise(JSON.parse(raw)) : EMPTY_MEMORY;
  } catch {
    return EMPTY_MEMORY;
  }
}

async function saveInsightMemory(memory: InsightMemory): Promise<void> {
  try {
    await AsyncStorage.setItem(INSIGHT_MEMORY_STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Local persistence is an enhancement; insight rendering must never fail if
    // the platform storage adapter is unavailable.
  }
}

export function isInsightSuppressed(
  memory: InsightMemory,
  id: string,
  now: number = Date.now()
): boolean {
  const dismissals = memory.events.filter(
    (event) =>
      event.id === id &&
      (event.action === 'dismissed' || event.action === 'not_useful')
  );
  if (dismissals.length === 0) return false;

  const lastDismissal = dismissals[dismissals.length - 1];
  const repeated = dismissals.filter(
    (event) => now - event.recordedAt <= 30 * DAY_MS
  ).length >= 2;
  const suppressionWindow = repeated ? 30 * DAY_MS : 7 * DAY_MS;
  return now - lastDismissal.recordedAt < suppressionWindow;
}

/**
 * Small local feedback loop for recommendations. It remembers what the user
 * opens or dismisses, without sending financial data anywhere.
 */
export function useInsightMemory() {
  const [memory, setMemory] = useState<InsightMemory>(EMPTY_MEMORY);
  const memoryRef = useRef<InsightMemory>(EMPTY_MEMORY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;
    loadInsightMemory().then((loaded) => {
      if (!alive) return;
      memoryRef.current = loaded;
      setMemory(loaded);
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  const record = useCallback(
    (event: Omit<InsightFeedbackEvent, 'recordedAt'>) => {
      if (!event.id) return;
      const next = normalise({
        events: [
          ...memoryRef.current.events,
          { ...event, recordedAt: Date.now() },
        ],
      });
      memoryRef.current = next;
      setMemory(next);
      void saveInsightMemory(next);
    },
    []
  );

  const isSuppressed = useCallback(
    (id: string) => isInsightSuppressed(memory, id),
    [memory]
  );

  return { memory, ready, record, isSuppressed };
}
