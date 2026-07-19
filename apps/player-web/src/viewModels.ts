import type { CommandResultPayload } from "@cultivation-mud/access-protocol";

export interface EntryRequirementView {
  type: "REALM" | "ITEM" | "QUEST";
  value: string;
  label: string;
}

export interface SceneView {
  id: string;
  areaId: string;
  name: string;
  description: string;
  aura: number;
  danger: number;
  activeTime: "ANY" | "DAY" | "NIGHT";
  entryConditions?: EntryRequirementView[];
  exits: Array<{
    direction: string;
    targetId: string;
    targetName: string;
    requirements?: EntryRequirementView[];
  }>;
  npcs: Array<{ id: string; name: string; description: string }>;
  objects: Array<{ id: string; name: string; description: string }>;
}

export interface MapView {
  currentRoomId?: string;
  rooms: Array<{
    id: string;
    areaId: string;
    name: string;
    aura: number;
    danger: number;
    current: boolean;
    entryConditions?: EntryRequirementView[];
    exits: Array<{
      direction: string;
      targetId: string;
      requirements?: EntryRequirementView[];
    }>;
  }>;
}

export interface CharacterView {
  character: {
    id: string;
    name: string;
    publicId: string;
    energy: number;
    knowledge: string;
    rank: number;
  };
  wallets: Array<{ currency: string; label: string; balance: string }>;
}

export interface InventoryItemView {
  itemId: string;
  name: string;
  unit: string;
  quantity: number;
  known: boolean;
  category: string;
  quality?: string;
  instanceId?: string;
  bound?: boolean;
  expiresAt?: string | null;
}

export interface InventoryView {
  items: InventoryItemView[];
}

export interface EquipmentView {
  equipment: Array<{
    slot: string;
    itemId: string;
    name: string;
    quality: string;
    effect: string;
    bonuses: Record<string, number>;
  }>;
}

export interface QuestPeriodView {
  kind: "DAILY" | "WEEKLY" | "SEASONAL";
  periodKey: string;
  label: string;
  startsAt: string;
  endsAt: string;
  refreshAt: string | null;
  timezone: string;
  seasonId?: string;
  availability: "OPEN" | "UPCOMING" | "CLOSED";
}

export interface QuestHistorySummaryView {
  completedPeriods: number;
  previous?: {
    periodKey: string;
    label: string;
    status: "COMPLETED" | "EXPIRED" | "ABANDONED";
    completedAt: string | null;
  };
}

export interface QuestView {
  id: string;
  title: string;
  category: string;
  description: string;
  startRoom?: string;
  startRoomName?: string;
  status: string;
  steps: Array<{
    id: string;
    text: string;
    current: number;
    required: number;
    complete: boolean;
  }>;
  rewards: unknown;
  period?: QuestPeriodView;
  history?: QuestHistorySummaryView;
}

export interface QuestListView {
  serverNow: string;
  timeZone: string;
  quests: QuestView[];
}

export interface CombatLogView {
  combat: {
    id: string;
    type: string;
    status: string;
    title: string;
    rounds: number;
    winnerId: string | null;
    winnerName: string | null;
    participants: Array<{ id: string; name: string }>;
    createdAt: string;
    resolvedAt: string | null;
  };
  entries: Array<{
    id: string;
    round: number;
    categories: Array<"damage" | "healing" | "status" | "resource" | "system">;
    text: string;
  }>;
  recent: Array<{ id: string; type: string; status: string; createdAt: string }>;
}

export interface SessionView {
  sessions: Array<{
    id: string;
    deviceName: string;
    remoteAddress: string;
    expiresAt: string;
    lastUsedAt: string;
    createdAt: string;
    current: boolean;
  }>;
}

export function resultData<T>(
  result: CommandResultPayload | undefined,
  view: string,
): T | null {
  if (!result || result.view !== view || !result.data || typeof result.data !== "object") {
    return null;
  }
  return result.data as T;
}
