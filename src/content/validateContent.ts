import { resolve } from 'node:path'
import { ContentLoader } from './catalog/ContentLoader.js'

const directory = resolve(process.argv[2] ?? process.env.CONTENT_DIR ?? 'content')
const catalog = new ContentLoader().load(directory)

console.log([
  `内容校验通过：${directory}`,
  `地点 ${catalog.rooms.length} / 物品 ${catalog.items.length} / 功法 ${catalog.techniques.length}`,
  `武技 ${catalog.martialArts.length} / 任务 ${catalog.quests.length} / 课程 ${catalog.academyCourses.length}`,
  `境界 ${catalog.realms.length} / 装备 ${catalog.items.filter(item => item.category === 'EQUIPMENT').length} / 词条 ${catalog.glossary.length} / 突破事件 ${catalog.breakthroughEvents.length}`,
  `秘境 ${catalog.expeditions.length} / 团队秘境 ${catalog.teamRaids.length} / 世界首领 ${catalog.worldBosses.length} / 生活职业 ${catalog.craftingProfessions.length}`,
  `洞府 ${catalog.caveDwellings.length} / 赛季 ${catalog.seasons.length} / 当前赛季 ${catalog.currentSeason()?.id ?? '无'}`,
  `扩展包：${catalog.loadedPacks.map(pack => pack.id).join('、') || '无'}`,
].join('\n'))
