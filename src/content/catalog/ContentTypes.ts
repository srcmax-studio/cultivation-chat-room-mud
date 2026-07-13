export type CultivationPath = 'SWORD' | 'BODY' | 'MAGIC'

export type ItemEffectData =
  | { type: 'ENERGY'; amount: number }
  | { type: 'KNOWLEDGE'; amount: string }
  | { type: 'RANK'; amount: number }

export interface ItemDefinitionData {
  id: string
  name: string
  unit: string
  price: string
  description: string
  effect: ItemEffectData
}

export interface RoomExitDefinition {
  direction: string
  target: string
}

export interface RoomActorDefinition {
  id: string
  name: string
  description: string
  dialogue?: string
}

export interface RoomDefinition {
  id: string
  areaId: string
  name: string
  description: string
  aura: number
  danger: number
  exits: RoomExitDefinition[]
  npcs: RoomActorDefinition[]
  objects: RoomActorDefinition[]
}

export interface RealmDefinition {
  id: string
  name: string
  order: number
  stages: string[]
  breakthrough: {
    cultivation: string
    mind: number
    body: number
  } | null
}

export interface TechniqueDefinition {
  id: string
  name: string
  path: CultivationPath
  realmRequired: string
  efficiency: number
  description: string
}

export type QuestEventType = 'VISIT' | 'TALK' | 'PRACTICE' | 'MEDITATE'

export interface QuestStepDefinition {
  id: string
  type: QuestEventType
  target?: string
  amount: number
  text: string
}

export interface QuestRewardDefinition {
  mundane?: string
  spiritStone?: string
  cultivation?: string
  items?: Array<{ itemId: string; quantity: number }>
}

export interface QuestDefinition {
  id: string
  title: string
  category: 'NORMAL' | 'LONG'
  description: string
  startRoom?: string
  steps: QuestStepDefinition[]
  rewards: QuestRewardDefinition
}

export interface AcademyCourseDefinition {
  id: string
  name: string
  energyCost: number
  knowledgeReward: string
  description: string
}

export interface GameContentData {
  schemaVersion: 1
  defaultRoomId: string
  items: ItemDefinitionData[]
  rooms: RoomDefinition[]
  realms: RealmDefinition[]
  techniques: TechniqueDefinition[]
  quests: QuestDefinition[]
  academyCourses: AcademyCourseDefinition[]
}
