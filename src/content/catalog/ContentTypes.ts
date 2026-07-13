export type CultivationPath = "SWORD" | "BODY" | "MAGIC";

export type ItemEffectData =
  | { type: "ENERGY"; amount: number }
  | { type: "KNOWLEDGE"; amount: string }
  | { type: "RANK"; amount: number };

export interface ItemDefinitionData {
  id: string;
  name: string;
  unit: string;
  price: string;
  description: string;
  effect: ItemEffectData;
}

export interface RoomExitDefinition {
  direction: string;
  target: string;
}

export interface RoomActorDefinition {
  id: string;
  name: string;
  description: string;
  dialogue?: string;
}

export interface RoomDefinition {
  id: string;
  areaId: string;
  name: string;
  description: string;
  aura: number;
  danger: number;
  exits: RoomExitDefinition[];
  npcs: RoomActorDefinition[];
  objects: RoomActorDefinition[];
}

export interface RealmDefinition {
  id: string;
  name: string;
  order: number;
  stages: string[];
  breakthrough: {
    cultivation: string;
    mind: number;
    body: number;
  } | null;
}

export interface TechniqueDefinition {
  id: string;
  name: string;
  path: CultivationPath;
  realmRequired: string;
  efficiency: number;
  description: string;
}

export interface MartialArtDefinition {
  id: string;
  name: string;
  path: CultivationPath;
  realmRequired: string;
  techniqueRequired?: string;
  energyCost: number;
  power: number;
  description: string;
}

export type QuestEventType = "VISIT" | "TALK" | "PRACTICE" | "MEDITATE";

export interface QuestStepDefinition {
  id: string;
  type: QuestEventType;
  target?: string;
  amount: number;
  text: string;
}

export interface QuestRewardDefinition {
  mundane?: string;
  spiritStone?: string;
  cultivation?: string;
  items?: Array<{ itemId: string; quantity: number }>;
}

export interface QuestDefinition {
  id: string;
  title: string;
  category: "NORMAL" | "LONG";
  description: string;
  startRoom?: string;
  steps: QuestStepDefinition[];
  rewards: QuestRewardDefinition;
}

export interface AcademyCourseDefinition {
  id: string;
  name: string;
  energyCost: number;
  knowledgeReward: string;
  description: string;
}

export interface GameContentData {
  schemaVersion: 1;
  defaultRoomId: string;
  items: ItemDefinitionData[];
  rooms: RoomDefinition[];
  realms: RealmDefinition[];
  techniques: TechniqueDefinition[];
  martialArts: MartialArtDefinition[];
  enemies: EnemyDefinition[];
  expeditions: ExpeditionDefinition[];
  companyIndustries: CompanyIndustryDefinition[];
  legacyAliases: LegacyAliasDefinition[];
  quests: QuestDefinition[];
  academyCourses: AcademyCourseDefinition[];
}

export interface RoomExtensionDefinition {
  roomId: string;
  exits?: RoomExitDefinition[];
  npcs?: RoomActorDefinition[];
  objects?: RoomActorDefinition[];
}

/** 可由 TypeScript 对象或 JSON 文件直接导入的增量内容包。 */
export interface ContentPackData {
  schemaVersion: 1;
  packId: string;
  name: string;
  description?: string;
  items?: ItemDefinitionData[];
  rooms?: RoomDefinition[];
  roomExtensions?: RoomExtensionDefinition[];
  realms?: RealmDefinition[];
  techniques?: TechniqueDefinition[];
  martialArts?: MartialArtDefinition[];
  enemies?: EnemyDefinition[];
  expeditions?: ExpeditionDefinition[];
  companyIndustries?: CompanyIndustryDefinition[];
  legacyAliases?: LegacyAliasDefinition[];
  quests?: QuestDefinition[];
  academyCourses?: AcademyCourseDefinition[];
}

export interface LoadedContentPack {
  id: string;
  name: string;
  description?: string;
}

export interface EnemyDefinition {
  id: string;
  name: string;
  realmId: string;
  maxHealth: number;
  attack: number;
  spiritualPower: number;
  defense: number;
  speed: number;
  martialArtId?: string;
  description: string;
}

export interface ExpeditionStageDefinition {
  id: string;
  name: string;
  unlockMinute: number;
  danger: number;
  enemyId?: string;
  rewards: Array<{ itemId: string; quantity: number; chance: number }>;
  description: string;
}

export interface ExpeditionDefinition {
  id: string;
  name: string;
  entryRoomId: string;
  realmRequired: string;
  durationMinutes: number;
  description: string;
  stages: ExpeditionStageDefinition[];
}

export interface CompanyIndustryDefinition {
  id: string;
  name: string;
  minimumCapital: string;
  cycleMinutes: number;
  baseReturnBps: number;
  riskBps: number;
  description: string;
}

export interface LegacyAliasDefinition {
  type: "ITEM" | "CURRENCY" | "EDUCATION";
  legacyId: string;
  targetId: string;
}
