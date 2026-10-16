// Wire/storage contract only. Event definitions and prose belong in lib/garden-stories.ts.
export type ObservationPlace = 'beds' | 'pond' | 'meadow' | 'door' | 'bridge';
export type StorySource = 'plant' | 'water' | 'harvest' | 'cleanup' | 'feed' | 'pet' | 'observe';
/** Emitted only after a rule accepted a real action. Coordinates/animation are never evidence. */
export interface GardenFact { source: StorySource; place: ObservationPlace; objectId?: string }
export interface WitnessOccurrence extends GardenFact { sourceId: string; at: number; branch: string }
export interface WitnessMemory {
  storyEventId: string; version: number; memberId: string; occurrences: WitnessOccurrence[];
}
export interface PersonalStories { memories: WitnessMemory[]; lastAt?: number }
export interface Stories { version: 1; members: Record<string, PersonalStories> }
export interface Observation { id: string; text: string }
export const emptyStories = (): Stories => ({ version: 1, members: {} });
/** Missing old-save state means no witnessed facts. Never infer a witness from shared logs. */
export function normalizeStories(value: Stories | undefined): Stories {
  if (!value) return emptyStories();
  // Keep a future schema intact; this server will neither evaluate nor expose it.
  if (value.version === 1) value.members ??= {};
  return value;
}
/** Allowlist projection: private policy/receipts and the partner's facts never cross the API. */
export function personalStories(value: Stories | undefined, who: string): Stories {
  const mine = value?.version === 1 ? value.members[who] : undefined;
  return { version: 1, members: mine ? { [who]: { memories: structuredClone(mine.memories) } } : {} };
}
