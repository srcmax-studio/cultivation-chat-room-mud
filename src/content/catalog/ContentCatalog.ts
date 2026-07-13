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
} from './ContentTypes.js'

export class ContentCatalog {
  readonly defaultRoomId: string
  readonly items: readonly ItemDefinitionData[]
  readonly rooms: readonly RoomDefinition[]
  readonly realms: readonly RealmDefinition[]
  readonly techniques: readonly TechniqueDefinition[]
  readonly martialArts: readonly MartialArtDefinition[]
  readonly quests: readonly QuestDefinition[]
  readonly academyCourses: readonly AcademyCourseDefinition[]

  private readonly itemMap: Map<string, ItemDefinitionData>
  private readonly roomMap: Map<string, RoomDefinition>
  private readonly realmMap: Map<string, RealmDefinition>
  private readonly techniqueMap: Map<string, TechniqueDefinition>
  private readonly martialArtMap: Map<string, MartialArtDefinition>
  private readonly questMap: Map<string, QuestDefinition>
  private readonly courseMap: Map<string, AcademyCourseDefinition>

  readonly loadedPacks: readonly LoadedContentPack[]

  constructor(data: GameContentData, loadedPacks: readonly LoadedContentPack[] = []) {
    this.defaultRoomId = data.defaultRoomId
    this.items = data.items
    this.rooms = data.rooms
    this.realms = [...data.realms].sort((left, right) => left.order - right.order)
    this.techniques = data.techniques
    this.martialArts = data.martialArts
    this.quests = data.quests
    this.academyCourses = data.academyCourses
    this.itemMap = this.indexWithNames(data.items)
    this.roomMap = this.index(data.rooms)
    this.realmMap = this.index(data.realms)
    this.techniqueMap = this.indexWithNames(data.techniques)
    this.martialArtMap = this.indexWithNames(data.martialArts)
    this.questMap = this.indexWithNames(data.quests, 'title')
    this.courseMap = this.indexWithNames(data.academyCourses)
    this.loadedPacks = loadedPacks
  }

  findItem(query: string): ItemDefinitionData | undefined {
    return this.itemMap.get(this.normalize(query))
  }

  getRoom(id: string): RoomDefinition | undefined {
    return this.roomMap.get(this.normalize(id))
  }

  getRealm(id: string): RealmDefinition | undefined {
    return this.realmMap.get(this.normalize(id))
  }

  nextRealm(currentId: string): RealmDefinition | undefined {
    const index = this.realms.findIndex(realm => realm.id === currentId)
    return index < 0 ? undefined : this.realms[index + 1]
  }

  findTechnique(query: string): TechniqueDefinition | undefined {
    return this.techniqueMap.get(this.normalize(query))
  }

  findMartialArt(query: string): MartialArtDefinition | undefined {
    return this.martialArtMap.get(this.normalize(query))
  }

  findQuest(query: string): QuestDefinition | undefined {
    return this.questMap.get(this.normalize(query))
  }

  findCourse(query: string): AcademyCourseDefinition | undefined {
    return this.courseMap.get(this.normalize(query))
  }

  private index<T extends { id: string }>(values: readonly T[]): Map<string, T> {
    return new Map(values.map(value => [this.normalize(value.id), value]))
  }

  private indexWithNames<T extends { id: string; name?: string; title?: string }>(
    values: readonly T[],
    nameKey: 'name' | 'title' = 'name',
  ): Map<string, T> {
    const output = this.index(values)
    for (const value of values) {
      const name = value[nameKey]
      if (name) {
        output.set(this.normalize(name), value)
      }
    }
    return output
  }

  private normalize(value: string): string {
    return value.trim().toLocaleLowerCase('en-US')
  }
}
