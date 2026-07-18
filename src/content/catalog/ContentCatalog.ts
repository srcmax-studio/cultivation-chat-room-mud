import type {
  AcademyCourseDefinition,
  GameContentData,
  ItemDefinitionData,
  LoadedContentPack,
  MartialArtDefinition,
  QuestDefinition,
  RealmDefinition,
  RoomDefinition,
  TechniqueDefinition,
  EnemyDefinition,
  ExpeditionDefinition,
  CompanyIndustryDefinition,
  LegacyAliasDefinition,
  BreakthroughEventDefinition,
  GlossaryDefinition,
  DialogueDefinition,
  LootTableDefinition,
  RecipeDefinition,
  CraftingProfessionDefinition,
  EncounterDefinition,
  DynamicEventDefinition,
  WorldEventDefinition,
  SectFacilityDefinition,
  DaoheartEventDefinition,
  TribulationDefinition,
  LocalizationResourceDefinition,
  CaveDwellingDefinition,
  SeasonDefinition,
  GatheringZoneDefinition,
  ResourceNodeDefinition,
  AlchemyPropertyDefinition,
  AffixPoolDefinition,
  FormationDefinition,
  DailyCommissionDefinition,
  ProductionOrderDefinition,
  MaterialSourceDefinition,
  ShopEconomyDefinition,
  EquipmentSetDefinition,
  ContentDiagnostic,
  ContentLoadMetrics,
  SectRoleDefinition,
  SectLevelDefinition,
  SectTaskDefinition,
  SectResearchDefinition,
  TeamRaidDefinition,
  WorldBossDefinition,
  MultiplayerEventDefinition,
} from "./ContentTypes.js";

export class ContentCatalog {
  defaultRoomId: string;
  items: readonly ItemDefinitionData[];
  rooms: readonly RoomDefinition[];
  realms: readonly RealmDefinition[];
  techniques: readonly TechniqueDefinition[];
  martialArts: readonly MartialArtDefinition[];
  enemies: readonly EnemyDefinition[];
  expeditions: readonly ExpeditionDefinition[];
  companyIndustries: readonly CompanyIndustryDefinition[];
  legacyAliases: readonly LegacyAliasDefinition[];
  breakthroughEvents: readonly BreakthroughEventDefinition[];
  glossary: readonly GlossaryDefinition[];
  quests: readonly QuestDefinition[];
  academyCourses: readonly AcademyCourseDefinition[];
  dialogues: readonly DialogueDefinition[];
  lootTables: readonly LootTableDefinition[];
  recipes: readonly RecipeDefinition[];
  craftingProfessions: readonly CraftingProfessionDefinition[];
  encounters: readonly EncounterDefinition[];
  dynamicEvents: readonly DynamicEventDefinition[];
  worldEvents: readonly WorldEventDefinition[];
  sectFacilities: readonly SectFacilityDefinition[];
  daoheartEvents: readonly DaoheartEventDefinition[];
  tribulations: readonly TribulationDefinition[];
  localizations: readonly LocalizationResourceDefinition[];
  caveDwellings: readonly CaveDwellingDefinition[];
  seasons: readonly SeasonDefinition[];
  gatheringZones: readonly GatheringZoneDefinition[];
  alchemyProperties: readonly AlchemyPropertyDefinition[];
  affixPools: readonly AffixPoolDefinition[];
  formations: readonly FormationDefinition[];
  dailyCommissions: readonly DailyCommissionDefinition[];
  productionOrders: readonly ProductionOrderDefinition[];
  materialSources: readonly MaterialSourceDefinition[];
  shopEconomies: readonly ShopEconomyDefinition[];
  equipmentSets: readonly EquipmentSetDefinition[];
  sectRoles: readonly SectRoleDefinition[];
  sectLevels: readonly SectLevelDefinition[];
  sectTasks: readonly SectTaskDefinition[];
  sectResearch: readonly SectResearchDefinition[];
  teamRaids: readonly TeamRaidDefinition[];
  worldBosses: readonly WorldBossDefinition[];
  multiplayerEvents: readonly MultiplayerEventDefinition[];
  diagnostics: readonly ContentDiagnostic[];
  loadMetrics: ContentLoadMetrics;

  private itemMap: Map<string, ItemDefinitionData>;
  private roomMap: Map<string, RoomDefinition>;
  private realmMap: Map<string, RealmDefinition>;
  private techniqueMap: Map<string, TechniqueDefinition>;
  private martialArtMap: Map<string, MartialArtDefinition>;
  private enemyMap: Map<string, EnemyDefinition>;
  private expeditionMap: Map<string, ExpeditionDefinition>;
  private industryMap: Map<string, CompanyIndustryDefinition>;
  private questMap: Map<string, QuestDefinition>;
  private courseMap: Map<string, AcademyCourseDefinition>;
  private glossaryMap: Map<string, GlossaryDefinition>;
  private recipeMap: Map<string, RecipeDefinition>;
  private eventMap: Map<string, DynamicEventDefinition | WorldEventDefinition>;
  private caveDwellingMap: Map<string, CaveDwellingDefinition>;
  private professionMap: Map<string, CraftingProfessionDefinition>;
  private gatheringZoneMap: Map<string, GatheringZoneDefinition>;
  private resourceNodeMap: Map<string, ResourceNodeDefinition>;
  private lootTableMap: Map<string, LootTableDefinition>;
  private affixPoolMap: Map<string, AffixPoolDefinition>;
  private formationMap: Map<string, FormationDefinition>;
  private productionOrderMap: Map<string, ProductionOrderDefinition>;
  private sectRoleMap: Map<string, SectRoleDefinition>;
  private sectTaskMap: Map<string, SectTaskDefinition>;
  private sectResearchMap: Map<string, SectResearchDefinition>;
  private teamRaidMap: Map<string, TeamRaidDefinition>;
  private worldBossMap: Map<string, WorldBossDefinition>;
  private multiplayerEventMap: Map<string, MultiplayerEventDefinition>;
  private seasonMap: Map<string, SeasonDefinition>;

  loadedPacks: readonly LoadedContentPack[];

  constructor(
    data: GameContentData,
    loadedPacks: readonly LoadedContentPack[] = [],
    diagnostics: readonly ContentDiagnostic[] = [],
    loadMetrics: ContentLoadMetrics = { durationMs: 0, packCount: 0, definitionCount: 0 },
  ) {
    this.defaultRoomId = data.defaultRoomId;
    this.items = data.items;
    this.rooms = data.rooms;
    this.realms = [...data.realms].sort(
      (left, right) => left.order - right.order,
    );
    this.techniques = data.techniques;
    this.martialArts = data.martialArts;
    this.enemies = data.enemies;
    this.expeditions = data.expeditions;
    this.companyIndustries = data.companyIndustries;
    this.legacyAliases = data.legacyAliases;
    this.breakthroughEvents = data.breakthroughEvents;
    this.glossary = data.glossary;
    this.quests = data.quests;
    this.academyCourses = data.academyCourses;
    this.dialogues = data.dialogues ?? [];
    this.lootTables = data.lootTables ?? [];
    this.recipes = data.recipes ?? [];
    this.craftingProfessions = data.craftingProfessions ?? [];
    this.encounters = data.encounters ?? [];
    this.dynamicEvents = data.dynamicEvents ?? [];
    this.worldEvents = data.worldEvents ?? [];
    this.sectFacilities = data.sectFacilities ?? [];
    this.daoheartEvents = data.daoheartEvents ?? [];
    this.tribulations = data.tribulations ?? [];
    this.localizations = data.localizations ?? [];
    this.caveDwellings = data.caveDwellings ?? [];
    this.seasons = data.seasons ?? [];
    this.gatheringZones = data.gatheringZones ?? [];
    this.alchemyProperties = data.alchemyProperties ?? [];
    this.affixPools = data.affixPools ?? [];
    this.formations = data.formations ?? [];
    this.dailyCommissions = data.dailyCommissions ?? [];
    this.productionOrders = data.productionOrders ?? [];
    this.materialSources = data.materialSources ?? [];
    this.shopEconomies = data.shopEconomies ?? [];
    this.equipmentSets = data.equipmentSets ?? [];
    this.sectRoles = data.sectRoles ?? [];
    this.sectLevels = [...(data.sectLevels ?? [])].sort((left, right) => left.level - right.level);
    this.sectTasks = data.sectTasks ?? [];
    this.sectResearch = data.sectResearch ?? [];
    this.teamRaids = data.teamRaids ?? [];
    this.worldBosses = data.worldBosses ?? [];
    this.multiplayerEvents = data.multiplayerEvents ?? [];
    this.itemMap = this.indexWithNames(data.items);
    this.roomMap = this.index(data.rooms);
    this.realmMap = this.index(data.realms);
    this.techniqueMap = this.indexWithNames(data.techniques);
    this.martialArtMap = this.indexWithNames(data.martialArts);
    this.enemyMap = this.indexWithNames(data.enemies);
    this.expeditionMap = this.indexWithNames(data.expeditions);
    this.industryMap = this.indexWithNames(data.companyIndustries);
    this.questMap = this.indexWithNames(data.quests, "title");
    this.courseMap = this.indexWithNames(data.academyCourses);
    this.glossaryMap = this.indexWithNames(data.glossary, "term");
    this.recipeMap = this.indexWithNames(this.recipes);
    this.eventMap = this.indexWithNames([...this.dynamicEvents, ...this.worldEvents]);
    this.caveDwellingMap = this.indexWithNames(this.caveDwellings);
    this.professionMap = this.indexWithNames(this.craftingProfessions);
    this.gatheringZoneMap = this.indexWithNames(this.gatheringZones);
    this.resourceNodeMap = this.indexWithNames(
      this.gatheringZones.flatMap(zone => zone.nodes),
    );
    this.lootTableMap = this.index(this.lootTables);
    this.affixPoolMap = this.indexWithNames(this.affixPools);
    this.formationMap = this.indexWithNames(this.formations);
    this.productionOrderMap = this.indexWithNames(this.productionOrders);
    this.sectRoleMap = this.indexWithNames(this.sectRoles);
    this.sectTaskMap = this.indexWithNames(this.sectTasks);
    this.sectResearchMap = this.indexWithNames(this.sectResearch);
    this.teamRaidMap = this.indexWithNames(this.teamRaids);
    this.worldBossMap = this.indexWithNames(this.worldBosses);
    this.multiplayerEventMap = this.indexWithNames(this.multiplayerEvents);
    this.seasonMap = this.indexWithNames(this.seasons);
    this.loadedPacks = loadedPacks;
    this.diagnostics = diagnostics;
    this.loadMetrics = loadMetrics;
  }

  findItem(query: string): ItemDefinitionData | undefined {
    return this.itemMap.get(this.normalize(query));
  }

  getRoom(id: string): RoomDefinition | undefined {
    return this.roomMap.get(this.normalize(id));
  }

  getRealm(id: string): RealmDefinition | undefined {
    return this.realmMap.get(this.normalize(id));
  }

  nextRealm(currentId: string): RealmDefinition | undefined {
    const index = this.realms.findIndex((realm) => realm.id === currentId);
    return index < 0 ? undefined : this.realms[index + 1];
  }

  findTechnique(query: string): TechniqueDefinition | undefined {
    return this.techniqueMap.get(this.normalize(query));
  }

  findMartialArt(query: string): MartialArtDefinition | undefined {
    return this.martialArtMap.get(this.normalize(query));
  }

  findEnemy(query: string): EnemyDefinition | undefined {
    return this.enemyMap.get(this.normalize(query));
  }
  findExpedition(query: string): ExpeditionDefinition | undefined {
    return this.expeditionMap.get(this.normalize(query));
  }
  findIndustry(query: string): CompanyIndustryDefinition | undefined {
    return this.industryMap.get(this.normalize(query));
  }
  findLegacyAlias(
    type: LegacyAliasDefinition["type"],
    legacyId: string,
  ): LegacyAliasDefinition | undefined {
    const normalized = this.normalize(legacyId);
    return this.legacyAliases.find(
      (alias) =>
        alias.type === type && this.normalize(alias.legacyId) === normalized,
    );
  }

  findQuest(query: string): QuestDefinition | undefined {
    return this.questMap.get(this.normalize(query));
  }

  findCourse(query: string): AcademyCourseDefinition | undefined {
    return this.courseMap.get(this.normalize(query));
  }

  findRecipe(query: string): RecipeDefinition | undefined {
    return this.recipeMap.get(this.normalize(query));
  }

  findProfession(query: string): CraftingProfessionDefinition | undefined {
    return this.professionMap.get(this.normalize(query));
  }

  findGatheringZone(query: string): GatheringZoneDefinition | undefined {
    return this.gatheringZoneMap.get(this.normalize(query));
  }

  findResourceNode(query: string): ResourceNodeDefinition | undefined {
    return this.resourceNodeMap.get(this.normalize(query));
  }

  findLootTable(query: string): LootTableDefinition | undefined {
    return this.lootTableMap.get(this.normalize(query));
  }

  findAffixPool(query: string): AffixPoolDefinition | undefined {
    return this.affixPoolMap.get(this.normalize(query));
  }

  findFormation(query: string): FormationDefinition | undefined {
    return this.formationMap.get(this.normalize(query));
  }

  findProductionOrder(query: string): ProductionOrderDefinition | undefined {
    return this.productionOrderMap.get(this.normalize(query));
  }

  findSectRole(query: string): SectRoleDefinition | undefined {
    return this.sectRoleMap.get(this.normalize(query));
  }

  sectLevel(level: number): SectLevelDefinition | undefined {
    return this.sectLevels.find(definition => definition.level === level);
  }

  findSectTask(query: string): SectTaskDefinition | undefined {
    return this.sectTaskMap.get(this.normalize(query));
  }

  findSectResearch(query: string): SectResearchDefinition | undefined {
    return this.sectResearchMap.get(this.normalize(query));
  }

  findTeamRaid(query: string): TeamRaidDefinition | undefined {
    return this.teamRaidMap.get(this.normalize(query));
  }

  findWorldBoss(query: string): WorldBossDefinition | undefined {
    return this.worldBossMap.get(this.normalize(query));
  }

  findMultiplayerEvent(query: string): MultiplayerEventDefinition | undefined {
    return this.multiplayerEventMap.get(this.normalize(query));
  }

  shopEconomyForItem(itemId: string): ShopEconomyDefinition | undefined {
    return this.shopEconomies.find(economy => economy.itemIds.includes(itemId));
  }

  findEvent(query: string): DynamicEventDefinition | WorldEventDefinition | undefined {
    return this.eventMap.get(this.normalize(query));
  }

  findCaveDwelling(query: string): CaveDwellingDefinition | undefined {
    return this.caveDwellingMap.get(this.normalize(query));
  }

  currentSeason(): SeasonDefinition | undefined {
    return this.seasons.find(season => season.current);
  }

  findSeason(query: string): SeasonDefinition | undefined {
    return this.seasonMap.get(this.normalize(query));
  }

  replaceWith(next: ContentCatalog): void {
    Object.assign(this, next);
  }

  findGlossary(query: string): GlossaryDefinition | undefined {
    return this.glossaryMap.get(this.normalize(query));
  }

  findBreakthroughEvent(
    fromRealmId: string,
    toRealmId: string,
  ): BreakthroughEventDefinition | undefined {
    return this.breakthroughEvents.find(
      (event) =>
        event.fromRealmId === fromRealmId && event.toRealmId === toRealmId,
    );
  }

  private index<T extends { id: string }>(
    values: readonly T[],
  ): Map<string, T> {
    return new Map(values.map((value) => [this.normalize(value.id), value]));
  }

  private indexWithNames<
    T extends { id: string; name?: string; title?: string; term?: string },
  >(
    values: readonly T[],
    nameKey: "name" | "title" | "term" = "name",
  ): Map<string, T> {
    const output = this.index(values);
    for (const value of values) {
      const name = value[nameKey];
      if (name) {
        output.set(this.normalize(name), value);
      }
    }
    return output;
  }

  private normalize(value: string): string {
    return value.trim().toLocaleLowerCase("en-US");
  }
}
