export type CultivationPath =
  | "SWORD"
  | "BODY"
  | "MAGIC"
  | "ALCHEMY"
  | "ARTIFACT"
  | "FORMATION"
  | "TALISMAN"
  | "BEAST"
  | "GHOST"
  | "TECHNOLOGY";

export type ItemQuality = "MUNDANE" | "SPIRIT" | "MYSTIC" | "EARTH" | "HEAVEN" | "DAO";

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

export interface TechniqueCombatBonuses {
  attack?: number;
  defense?: number;
  maxHealth?: number;
  spiritualPower?: number;
  speed?: number;
  skillPower?: number;
}

export interface ActiveTechniqueRules {
  spiritualPowerCost: number;
  cooldownMinutes: number;
  durationMinutes: number;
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
  quality?: ItemQuality;
  stackLimit?: number;
  binding?: "NONE" | "ON_PICKUP" | "ON_EQUIP";
  expiresAfterMinutes?: number;
  unique?: boolean;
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
  entryConditions?: RuleCondition[];
  activeTime?: "ANY" | "DAY" | "NIGHT";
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
  kind?: "PRIMARY" | "ACTIVE" | "PASSIVE";
  activation?: ActiveTechniqueRules;
  combatBonuses?: TechniqueCombatBonuses;
  effects?: RuleEffect[];
}

export type ContentCurrency =
  | "MUNDANE"
  | "SPIRIT_STONE"
  | "NETWORK_CREDIT"
  | "SECT_CONTRIBUTION"
  | "MERIT"
  | "INSPIRATION";

export interface CaveDwellingLevelDefinition {
  level: number;
  name: string;
  cost: { currency: ContentCurrency; amount: string };
  cultivationEfficiencyBps: number;
}

export interface CaveDwellingDefinition {
  id: string;
  name: string;
  realmRequired: string;
  levels: CaveDwellingLevelDefinition[];
  description: string;
}

export interface SeasonDefinition {
  id: string;
  name: string;
  current: boolean;
  startingPoints: number;
  winPoints: number;
  lossPoints: number;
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

export type QuestEventType =
  | "VISIT"
  | "TALK"
  | "PRACTICE"
  | "MEDITATE"
  | "INTERACT"
  | "CRAFT"
  | "COMBAT"
  | "CHOOSE"
  | "EVENT";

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
  category:
    | "NORMAL"
    | "LONG"
    | "BRANCH"
    | "GROUP"
    | "SECT"
    | "PRODUCTION"
    | "DAILY"
    | "WEEKLY"
    | "WORLD";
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
  dialogues?: DialogueDefinition[];
  lootTables?: LootTableDefinition[];
  recipes?: RecipeDefinition[];
  craftingProfessions?: CraftingProfessionDefinition[];
  encounters?: EncounterDefinition[];
  dynamicEvents?: DynamicEventDefinition[];
  worldEvents?: WorldEventDefinition[];
  sectFacilities?: SectFacilityDefinition[];
  daoheartEvents?: DaoheartEventDefinition[];
  tribulations?: TribulationDefinition[];
  localizations?: LocalizationResourceDefinition[];
  caveDwellings?: CaveDwellingDefinition[];
  seasons?: SeasonDefinition[];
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
  packVersion?: string;
  gameVersion?: string;
  name: string;
  description?: string;
  dependencies?: PackDependency[];
  optionalDependencies?: PackDependency[];
  loadAfter?: string[];
  conflicts?: PackConflict[];
  author?: string;
  license?: string;
  contentFiles?: string[];
  checksum?: string;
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
  dialogues?: DialogueDefinition[];
  lootTables?: LootTableDefinition[];
  recipes?: RecipeDefinition[];
  craftingProfessions?: CraftingProfessionDefinition[];
  encounters?: EncounterDefinition[];
  dynamicEvents?: DynamicEventDefinition[];
  worldEvents?: WorldEventDefinition[];
  sectFacilities?: SectFacilityDefinition[];
  daoheartEvents?: DaoheartEventDefinition[];
  tribulations?: TribulationDefinition[];
  localizations?: LocalizationResourceDefinition[];
  caveDwellings?: CaveDwellingDefinition[];
  seasons?: SeasonDefinition[];
}

export interface LoadedContentPack {
  id: string;
  version: string;
  name: string;
  description?: string;
  checksum?: string;
  author?: string;
  license?: string;
  enabled: boolean;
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

export interface PackDependency {
  packId: string;
  version: string;
}

export interface PackConflict {
  packId: string;
  version?: string;
}

export interface RuleCondition {
  type:
    | "REALM"
    | "ITEM"
    | "ROOM"
    | "TIME"
    | "DAOHEART"
    | "HISTORY"
    | "ATTRIBUTE";
  key?: string;
  operator?: "EQ" | "NE" | "GTE" | "LTE" | "HAS";
  value: string | number | boolean;
}

export interface RuleEffect {
  type:
    | "RESOURCE"
    | "STATUS"
    | "DAOHEART"
    | "ITEM"
    | "CULTIVATION"
    | "QUEST"
    | "HISTORY";
  key: string;
  amount?: string | number;
  durationMinutes?: number;
}

export interface DialogueChoiceDefinition {
  id: string;
  text: string;
  conditions?: RuleCondition[];
  effects?: RuleEffect[];
  nextNodeId?: string;
}

export interface DialogueNodeDefinition {
  id: string;
  text: string;
  choices: DialogueChoiceDefinition[];
}

export interface DialogueDefinition {
  id: string;
  npcId: string;
  startNodeId: string;
  nodes: DialogueNodeDefinition[];
}

export interface LootEntryDefinition {
  itemId: string;
  quantityMin: number;
  quantityMax: number;
  chance: number;
}

export interface LootTableDefinition {
  id: string;
  rolls: number;
  entries: LootEntryDefinition[];
}

export interface CraftingProfessionDefinition {
  id: string;
  name: string;
  category:
    | "ALCHEMY"
    | "ARTIFACT"
    | "TALISMAN"
    | "FORMATION"
    | "HERBALISM"
    | "COOKING"
    | "CULTIVATION_PROGRAMMING";
  description: string;
}

export interface RecipeDefinition {
  id: string;
  name: string;
  professionId: string;
  durationMinutes: number;
  inputs: Array<{ itemId: string; quantity: number }>;
  outputs: Array<{ itemId: string; quantity: number }>;
  toolItemId?: string;
  roomTags?: string[];
  proficiencyRequired?: number;
  description: string;
}

export interface EncounterDefinition {
  id: string;
  name: string;
  enemyIds: string[];
  lootTableId?: string;
  realmRequired: string;
  description: string;
}

export interface EventChoiceDefinition {
  id: string;
  text: string;
  conditions?: RuleCondition[];
  effects: RuleEffect[];
}

export interface DynamicEventDefinition {
  id: string;
  name: string;
  scope: "CHARACTER" | "ROOM" | "CITY";
  trigger: { roomId?: string; activeTime?: "ANY" | "DAY" | "NIGHT"; chance: number };
  durationMinutes: number;
  choices: EventChoiceDefinition[];
  description: string;
}

export interface WorldEventDefinition {
  id: string;
  name: string;
  durationMinutes: number;
  phases: Array<{ id: string; name: string; startsAfterMinutes: number; description: string }>;
  rewards?: QuestRewardDefinition;
  description: string;
}

export interface SectFacilityDefinition {
  id: string;
  name: string;
  maxLevel: number;
  costs: Array<{ level: number; currency: string; amount: string }>;
  effects: RuleEffect[];
  description: string;
}

export interface DaoheartEventDefinition {
  id: string;
  name: string;
  choices: Array<{ id: string; text: string; tendencies: Record<string, number> }>;
  description: string;
}

export interface TribulationDefinition {
  id: string;
  name: string;
  fromRealmId: string;
  toRealmId: string;
  phases: Array<{ id: string; type: "LIGHTNING" | "INNER_DEMON" | "KARMA" | "BODY" | "DAOHEART"; difficulty: number }>;
  preparationItems?: string[];
  description: string;
}

export interface LocalizationResourceDefinition {
  id: string;
  locale: string;
  messages: Record<string, string>;
}
