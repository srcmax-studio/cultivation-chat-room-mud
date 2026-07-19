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

export type ContentSchemaVersion = 1 | 2;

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

export interface GatheringToolDefinition {
  professionIds: string[];
  tier: number;
  yieldBonusBps?: number;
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
  gatheringTool?: GatheringToolDefinition;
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

export const MAX_ROOM_ENTRY_CONDITIONS = 8;

export interface RoomEntryCondition {
  type: "REALM" | "ITEM" | "QUEST";
  value: string;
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
  entryConditions?: RoomEntryCondition[];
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

export interface SeasonPlacementDefinition {
  matches: number;
  winPoints: number;
  lossPoints: number;
}

export interface SeasonDivisionDefinition {
  id: string;
  name: string;
  minimumPoints: number;
}

export interface SeasonDecayDefinition {
  graceHours: number;
  intervalHours: number;
  pointsPerInterval: number;
  minimumPoints: number;
}

export interface SeasonInheritanceDefinition {
  carryBps: number;
  minimumPoints: number;
  maximumPoints: number;
}

export interface SeasonRewardDefinition {
  currencies?: Array<{ currency: ContentCurrency; amount: string }>;
  items?: Array<{ itemId: string; quantity: number }>;
}

export interface SeasonRewardTierDefinition {
  id: string;
  name: string;
  minimumPoints: number;
  rewards: SeasonRewardDefinition;
}

export interface SeasonDefinition {
  id: string;
  name: string;
  current: boolean;
  startingPoints: number;
  winPoints: number;
  lossPoints: number;
  startsAt?: string;
  endsAt?: string;
  placement?: SeasonPlacementDefinition;
  divisions?: SeasonDivisionDefinition[];
  decay?: SeasonDecayDefinition;
  inheritance?: SeasonInheritanceDefinition;
  questIds?: string[];
  worldEventIds?: string[];
  worldBossIds?: string[];
  rewardTiers?: SeasonRewardTierDefinition[];
  rollbackCompensation?: SeasonRewardDefinition;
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

export type QuestSchedulePeriod = "DAILY" | "WEEKLY" | "SEASONAL";

/**
 * 可重复任务的全服周期定义。周期边界按 IANA 时区计算；绑定赛季后，
 * 任务只会在该赛季处于运行态时开放。
 */
export interface QuestScheduleDefinition {
  period: QuestSchedulePeriod;
  timezone: string;
  seasonId?: string;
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
  schedule?: QuestScheduleDefinition;
  steps: QuestStepDefinition[];
  rewards: QuestRewardDefinition;
}

export interface QuestStepExtensionDefinition {
  stepId: string;
  type?: QuestEventType;
  target?: string | null;
  amount?: number;
  text?: string;
}

export interface QuestExtensionDefinition {
  questId: string;
  title?: string;
  description?: string;
  schedule?: QuestScheduleDefinition;
  stepExtensions?: QuestStepExtensionDefinition[];
}

export interface AcademyCourseDefinition {
  id: string;
  name: string;
  energyCost: number;
  knowledgeReward: string;
  description: string;
}

export interface GameContentData {
  schemaVersion: ContentSchemaVersion;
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
  gatheringZones?: GatheringZoneDefinition[];
  alchemyProperties?: AlchemyPropertyDefinition[];
  affixPools?: AffixPoolDefinition[];
  formations?: FormationDefinition[];
  dailyCommissions?: DailyCommissionDefinition[];
  productionOrders?: ProductionOrderDefinition[];
  materialSources?: MaterialSourceDefinition[];
  shopEconomies?: ShopEconomyDefinition[];
  equipmentSets?: EquipmentSetDefinition[];
  sectRoles?: SectRoleDefinition[];
  sectLevels?: SectLevelDefinition[];
  sectTasks?: SectTaskDefinition[];
  sectResearch?: SectResearchDefinition[];
  teamRaids?: TeamRaidDefinition[];
  worldBosses?: WorldBossDefinition[];
  multiplayerEvents?: MultiplayerEventDefinition[];
}

export interface RoomExtensionDefinition {
  roomId: string;
  exits?: RoomExitDefinition[];
  npcs?: RoomActorDefinition[];
  objects?: RoomActorDefinition[];
  entryConditions?: RoomEntryCondition[];
}

/** 可由 TypeScript 对象或 JSON 文件直接导入的增量内容包。 */
export interface ContentPackData {
  schemaVersion: ContentSchemaVersion;
  $schema?: string;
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
  expeditionExtensions?: ExpeditionExtensionDefinition[];
  companyIndustries?: CompanyIndustryDefinition[];
  legacyAliases?: LegacyAliasDefinition[];
  breakthroughEvents?: BreakthroughEventDefinition[];
  glossary?: GlossaryDefinition[];
  quests?: QuestDefinition[];
  questExtensions?: QuestExtensionDefinition[];
  academyCourses?: AcademyCourseDefinition[];
  dialogues?: DialogueDefinition[];
  lootTables?: LootTableDefinition[];
  recipes?: RecipeDefinition[];
  craftingProfessions?: CraftingProfessionDefinition[];
  craftingProfessionExtensions?: CraftingProfessionExtensionDefinition[];
  encounters?: EncounterDefinition[];
  dynamicEvents?: DynamicEventDefinition[];
  worldEvents?: WorldEventDefinition[];
  sectFacilities?: SectFacilityDefinition[];
  daoheartEvents?: DaoheartEventDefinition[];
  tribulations?: TribulationDefinition[];
  localizations?: LocalizationResourceDefinition[];
  caveDwellings?: CaveDwellingDefinition[];
  seasons?: SeasonDefinition[];
  gatheringZones?: GatheringZoneDefinition[];
  alchemyProperties?: AlchemyPropertyDefinition[];
  affixPools?: AffixPoolDefinition[];
  formations?: FormationDefinition[];
  dailyCommissions?: DailyCommissionDefinition[];
  productionOrders?: ProductionOrderDefinition[];
  materialSources?: MaterialSourceDefinition[];
  shopEconomies?: ShopEconomyDefinition[];
  equipmentSets?: EquipmentSetDefinition[];
  sectRoles?: SectRoleDefinition[];
  sectLevels?: SectLevelDefinition[];
  sectTasks?: SectTaskDefinition[];
  sectResearch?: SectResearchDefinition[];
  teamRaids?: TeamRaidDefinition[];
  worldBosses?: WorldBossDefinition[];
  multiplayerEvents?: MultiplayerEventDefinition[];
}

export interface LoadedContentPack {
  id: string;
  schemaVersion: ContentSchemaVersion;
  version: string;
  name: string;
  description?: string;
  checksum?: string;
  author?: string;
  license?: string;
  enabled: boolean;
}

export interface ContentDiagnostic {
  severity: "warning";
  code: string;
  message: string;
  packId?: string;
  path?: string;
}

export interface ContentLoadMetrics {
  durationMs: number;
  packCount: number;
  definitionCount: number;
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
  /** @deprecated v1.5 及更早内容使用的含混危险值；v1.6 起使用 extractionFailureBps。 */
  danger?: number;
  /** 当前阶段撤离失败概率（基点），范围 0..10000。 */
  extractionFailureBps?: number;
  enemyId?: string;
  rewards: Array<{ itemId: string; quantity: number; chance: number }>;
  description: string;
}

export interface ExpeditionStageExtensionDefinition {
  stageId: string;
  extractionFailureBps: number;
}

export interface ExpeditionExtensionDefinition {
  expeditionId: string;
  stageExtensions: ExpeditionStageExtensionDefinition[];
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
  pity?: {
    missesBeforeGuarantee: number;
    guaranteedItemId: string;
  };
}

export interface ProfessionLevelDefinition {
  level: number;
  proficiencyRequired: number;
  successBonusBps: number;
  yieldBonusBps: number;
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
  levels?: ProfessionLevelDefinition[];
  description: string;
}

export interface CraftingProfessionExtensionDefinition {
  professionId: string;
  levels: ProfessionLevelDefinition[];
}

export interface RecipeQualityTierDefinition {
  id: string;
  name: string;
  minimumRollBps: number;
  outputMultiplierBps: number;
  affixRolls?: number;
}

export interface RecipeDefinition {
  id: string;
  name: string;
  professionId: string;
  durationMinutes: number;
  inputs: Array<{ itemId: string; quantity: number }>;
  outputs: Array<{ itemId: string; quantity: number }>;
  toolItemId?: string;
  /** @deprecated Schema v2 uses allowedRoomIds. */
  roomTags?: string[];
  allowedRoomIds?: string[];
  proficiencyRequired?: number;
  baseSuccessBps?: number;
  proficiencyGain?: number;
  qualityTiers?: RecipeQualityTierDefinition[];
  failureOutputs?: Array<{ itemId: string; quantity: number }>;
  alchemyPropertyIds?: string[];
  affixPoolId?: string;
  talisman?: {
    effect: RuleEffect;
    maxUses: number;
  };
  formationId?: string;
  description: string;
}

export interface ResourceNodeDefinition {
  id: string;
  name: string;
  itemId?: string;
  lootTableId?: string;
  quantityMin: number;
  quantityMax: number;
  durationMinutes: number;
  toolItemId?: string;
  proficiencyRequired?: number;
  successBps?: number;
  description: string;
}

export interface GatheringZoneDefinition {
  id: string;
  name: string;
  professionId: string;
  roomIds: string[];
  nodes: ResourceNodeDefinition[];
  description: string;
}

export interface AlchemyPropertyDefinition {
  id: string;
  name: string;
  itemId: string;
  nature: "WARM" | "COOL" | "BALANCED" | "TOXIC" | "CATALYST";
  potency: number;
  compatibleWith?: string[];
  conflictsWith?: string[];
  description: string;
}

export interface AffixDefinition {
  id: string;
  name: string;
  weight: number;
  bonuses: EquipmentBonuses;
}

export interface AffixPoolDefinition {
  id: string;
  name: string;
  rolls: number;
  affixes: AffixDefinition[];
  description: string;
}

export interface FormationDefinition {
  id: string;
  name: string;
  anchorItemIds: string[];
  durationMinutes: number;
  maxParticipants: number;
  teamEffects: RuleEffect[];
  description: string;
}

export interface DailyCommissionDefinition {
  id: string;
  name: string;
  professionId: string;
  orderId: string;
  description: string;
}

export interface ProductionOrderDefinition {
  id: string;
  name: string;
  professionId: string;
  period: "DAILY" | "REPEATABLE";
  inputs: Array<{ itemId: string; quantity: number }>;
  reward: { currency: ContentCurrency; amount: string };
  proficiencyReward: number;
  description: string;
}

export interface MaterialSourceDefinition {
  id: string;
  itemId: string;
  sourceType: "GATHERING" | "LOOT" | "SHOP" | "QUEST" | "CRAFTING";
  sourceId: string;
  description: string;
}

export interface ShopEconomyDefinition {
  id: string;
  name: string;
  itemIds: string[];
  supplyBps: number;
  demandBps: number;
  taxBps: number;
  sinkReason: string;
  description: string;
}

export interface EquipmentSetDefinition {
  id: string;
  name: string;
  itemIds: string[];
  bonuses: Array<{ pieces: number; bonuses: EquipmentBonuses }>;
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
  levelRequired?: number;
  buildMinutes?: number;
}

export type SectPermission =
  | "RECRUIT"
  | "APPOINT"
  | "ANNOUNCE"
  | "WAREHOUSE_WITHDRAW"
  | "BUILD"
  | "RESEARCH"
  | "TASK_MANAGE"
  | "DIPLOMACY"
  | "DISBAND";

export interface SectRoleDefinition {
  id: string;
  name: string;
  rank: number;
  permissions: SectPermission[];
  description: string;
}

export interface SectLevelDefinition {
  id: string;
  level: number;
  name: string;
  experienceRequired: string;
  memberLimit: number;
  facilitySlots: number;
  description: string;
}

export interface SectTaskDefinition {
  id: string;
  name: string;
  levelRequired: number;
  period: "DAILY" | "WEEKLY" | "REPEATABLE";
  objective: {
    type: "CONTRIBUTION" | "ITEM" | "RAID" | "WORLD_EVENT";
    targetId?: string;
    amount: number;
  };
  reward: {
    experience: string;
    contribution: string;
    resources?: Record<string, string>;
  };
  description: string;
}

export interface SectResearchDefinition {
  id: string;
  name: string;
  levelRequired: number;
  prerequisites: string[];
  durationMinutes: number;
  costs: Array<{ currency: ContentCurrency; amount: string }>;
  effects: RuleEffect[];
  description: string;
}

export type PartyCombatRole = "VANGUARD" | "STRIKER" | "SUPPORT" | "FLEX";

export interface TeamRaidStageDefinition {
  id: string;
  name: string;
  enemyId: string;
  targetContribution: number;
  maxRounds: number;
  mechanics: string[];
  rewards: Array<{ itemId: string; quantity: number; chanceBps: number }>;
  description: string;
}

export interface TeamRaidDefinition {
  id: string;
  name: string;
  entryRoomId: string;
  realmRequired: string;
  minPlayers: number;
  maxPlayers: number;
  durationMinutes: number;
  requiredRoles?: PartyCombatRole[];
  stages: TeamRaidStageDefinition[];
  description: string;
}

export interface WorldBossDefinition {
  id: string;
  name: string;
  enemyId: string;
  roomIds: string[];
  durationMinutes: number;
  targetContribution: string;
  minActions: number;
  actionCooldownSeconds: number;
  rewards: QuestRewardDefinition;
  description: string;
}

export interface MultiplayerEventDefinition {
  id: string;
  name: string;
  roomIds: string[];
  durationMinutes: number;
  targetContribution: string;
  minActions: number;
  actionCooldownSeconds: number;
  allowedActions: Array<"ATTACK" | "DEFEND" | "SUPPORT" | "INTERACT">;
  rewards: QuestRewardDefinition;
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
