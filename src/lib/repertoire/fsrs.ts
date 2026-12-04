import { DefaultScheduler, Rating } from "ts-fsrs";

/** FSRS-7 with the default 90% target retention; fuzz spreads reviews of cards learned together. */
const makeScheduler = () => DefaultScheduler({ desiredRetention: 0.9, enableFuzz: true });

// Typed from the actual call, so the overload (and its card shape) matches what we use.
type Scheduler = Awaited<ReturnType<typeof makeScheduler>>;
/** The card type `review` takes. */
type SchedulerCard = Parameters<Scheduler["review"]>[0]["card"];

/** A ts-fsrs card as stored in the database: plain JSON, dates as ISO strings. */
export type StoredCard = Record<string, unknown>;

export type Grade = "again" | "hard" | "good" | "easy";

const RATING = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;

let schedulerPromise: Promise<Scheduler> | null = null;

function scheduler(): Promise<Scheduler> {
  schedulerPromise ??= makeScheduler();
  return schedulerPromise;
}

const DATE_FIELDS = ["dueAt", "lastReviewAt"];

/** JSON round-trips turn dates into strings; ts-fsrs rejects cards without real Date fields. */
export function reviveCard(stored: StoredCard): SchedulerCard {
  const card: Record<string, unknown> = { ...stored };
  for (const f of DATE_FIELDS) {
    if (typeof card[f] === "string") card[f] = new Date(card[f] as string);
  }
  return card as SchedulerCard;
}

export function storeCard(card: object): StoredCard {
  return JSON.parse(JSON.stringify(card)) as StoredCard;
}

export function dueAtOf(card: StoredCard): number {
  return new Date(card.dueAt as string | Date).getTime();
}

/** Grade a card (a new one when `stored` is null) and return its next state and due time. */
export async function reviewCard(
  stored: StoredCard | null,
  grade: Grade,
  now: Date,
): Promise<{ state: StoredCard; dueAt: number; rating: number }> {
  const s = await scheduler();
  const card = stored ? reviveCard(stored) : s.newCard({ now });
  const result = s.review({ card, grade: RATING[grade], now });
  const state = storeCard(result.card);
  return { state, dueAt: dueAtOf(state), rating: RATING[grade] };
}
