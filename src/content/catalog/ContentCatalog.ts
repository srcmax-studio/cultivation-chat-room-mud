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
} from "./ContentTypes.js";

export class ContentCatalog {
  readonly defaultRoomId: string;
  readonly items: readonly ItemDefinitionData[];
  readonly rooms: readonly RoomDefinition[];
  readonly realms: readonly RealmDefinition[];
  readonly techniques: readonly TechniqueDefinition[];
  readonly martialArts: readonly MartialArtDefinition[];
  readonly enemies: readonly EnemyDefinition[];
  readonly expeditions: readonly ExpeditionDefinition[];
  readonly companyIndustries: readonly CompanyIndustryDefinition[];
  readonly legacyAliases: readonly LegacyAliasDefinition[];
  readonly breakthroughEvents: readonly BreakthroughEventDefinition[];
  readonly glossary: readonly GlossaryDefinition[];
  readonly quests: readonly QuestDefinition[];
  readonly academyCourses: readonly AcademyCourseDefinition[];

  private readonly itemMap: Map<string, ItemDefinitionData>;
  private readonly roomMap: Map<string, RoomDefinition>;
  private readonly realmMap: Map<string, RealmDefinition>;
  private readonly techniqueMap: Map<string, TechniqueDefinition>;
  private readonly martialArtMap: Map<string, MartialArtDefinition>;
  private readonly enemyMap: Map<string, EnemyDefinition>;
  private readonly expeditionMap: Map<string, ExpeditionDefinition>;
  private readonly industryMap: Map<string, CompanyIndustryDefinition>;
  private readonly questMap: Map<string, QuestDefinition>;
  private readonly courseMap: Map<string, AcademyCourseDefinition>;
  private readonly glossaryMap: Map<string, GlossaryDefinition>;

  readonly loadedPacks: readonly LoadedContentPack[];

  constructor(
    data: GameContentData,
    loadedPacks: readonly LoadedContentPack[] = [],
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
    this.loadedPacks = loadedPacks;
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
