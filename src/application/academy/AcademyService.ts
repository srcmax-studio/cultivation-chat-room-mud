import type { Transaction } from 'sequelize'
import type { ContentCatalog } from '../../content/catalog/ContentCatalog.js'
import { CommandError } from '../../command/CommandError.js'
import { AcademyEnrollment } from '../../infrastructure/database/models/AcademyEnrollment.js'
import { Character } from '../../infrastructure/database/models/Character.js'

export class AcademyService {
  constructor(private readonly catalog: ContentCatalog) {}

  courses(): string[] {
    return this.catalog.academyCourses.map(course =>
      `${course.id.padEnd(20)} ${course.name} / 体力 ${course.energyCost} / 学识 +${course.knowledgeReward} — ${course.description}`,
    )
  }

  async enroll(characterId: string, transaction: Transaction): Promise<string> {
    const [, created] = await AcademyEnrollment.findOrCreate({
      where: { characterId }, defaults: { characterId, completedCoursesData: '[]', enrolledAt: new Date() }, transaction,
    })
    return created ? '已注册九州修真函授书院学籍。' : '你已经拥有书院学籍。'
  }

  async status(characterId: string): Promise<string> {
    const enrollment = await AcademyEnrollment.findByPk(characterId)
    if (! enrollment) return '尚未入学。使用 academy enroll 注册学籍。'
    const completed = JSON.parse(enrollment.completedCoursesData) as string[]
    return `书院进度：已完成 ${completed.length}/${this.catalog.academyCourses.length} 门课程：${completed.join('、') || '无'}。`
  }

  async study(characterId: string, query: string, transaction: Transaction): Promise<string> {
    const course = this.catalog.findCourse(query)
    if (! course) throw new CommandError(`未找到课程「${query}」。`, 'COURSE_NOT_FOUND')
    const enrollment = await AcademyEnrollment.findByPk(characterId, { transaction, lock: transaction.LOCK.UPDATE })
    if (! enrollment) throw new CommandError('请先注册书院学籍。', 'ACADEMY_NOT_ENROLLED')
    const completed = JSON.parse(enrollment.completedCoursesData) as string[]
    if (completed.includes(course.id)) throw new CommandError('该课程已经完成。', 'COURSE_COMPLETED')
    const character = await Character.findByPk(characterId, { transaction, lock: transaction.LOCK.UPDATE })
    if (! character) throw new CommandError('角色不存在。', 'CHARACTER_NOT_FOUND')
    if (character.energy < course.energyCost) throw new CommandError(`体力不足，需要 ${course.energyCost} 点。`, 'ENERGY_LOW')
    character.energy -= course.energyCost
    character.knowledge = (BigInt(character.knowledge) + BigInt(course.knowledgeReward)).toString()
    completed.push(course.id)
    enrollment.completedCoursesData = JSON.stringify(completed)
    await Promise.all([character.save({ transaction }), enrollment.save({ transaction })])
    return `完成课程「${course.name}」，获得 ${course.knowledgeReward} 点学识。`
  }
}
