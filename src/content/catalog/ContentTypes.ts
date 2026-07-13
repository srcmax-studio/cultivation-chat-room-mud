export type CultivationPath = "SWORD" | "BODY" | "MAGIC";

export type ItemCategory = "CONSUMABLE" | "EQUIPMENT" | "MATERIAL" | "KEY";
export type EquipmentSlot = "WEAPON" | "ARMOR" | "ACCESSORY" | "FOOTWEAR";

export interface EquipmentBonuses {
  attack?: number;
  defense?: number;
  maxHealth?: number;
  spiritualPower?: number;
  speed?: number;
  cultivationEfficiencyBps?: number;
}

export interface EquipmentDefinition {
  slot: EquipmentSlot;
  bonuses: EquipmentBonuses;
}

export type ItemEffectData =
  | { type: "NONE" }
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
  category?: ItemCategory;
  equipment?: EquipmentDefinition;
  purchasable?: boolean;
}

export interface ItemExtensionDefinition {
  itemId: string;
  description?: string;
  effect?: ItemEffectData;
  category?: ItemCategory;
  equipment?: EquipmentDefinition;
  purchasable?: boolean;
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

export interface RealmExtensionDefinition {
  realmId: string;
  breakthrough: RealmDefinition["breakthrough"];
}

export interface BreakthroughEventDefinition {
  id: string;
  fromRealmId: string;
  toRealmId: string;
  chanceModifier: number;
  successText: string;
  failureText: string;
}

export interface GlossaryDefinition {
  id: string;
  term: string;
  category: "WORLD" | "ORGANIZATION" | "CURRENCY" | "REALM" | "PLACE";
  description: string;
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
  breakthroughEvents: BreakthroughEventDefinition[];
  glossary: GlossaryDefinition[];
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
  itemExtensions?: ItemExtensionDefinition[];
  rooms?: RoomDefinition[];
  roomExtensions?: RoomExtensionDefinition[];
  realms?: RealmDefinition[];
  realmExtensions?: RealmExtensionDefinition[];
  techniques?: TechniqueDefinition[];
  martialArts?: MartialArtDefinition[];
  enemies?: EnemyDefinition[];
  expeditions?: ExpeditionDefinition[];
  companyIndustries?: CompanyIndustryDefinition[];
  legacyAliases?: LegacyAliasDefinition[];
  breakthroughEvents?: BreakthroughEventDefinition[];
  glossary?: GlossaryDefinition[];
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
