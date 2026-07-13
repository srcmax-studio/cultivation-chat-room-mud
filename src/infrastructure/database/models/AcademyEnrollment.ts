import { DataTypes, Model, type Sequelize } from 'sequelize'

export class AcademyEnrollment extends Model {
  declare characterId: string
  declare completedCoursesData: string
  declare enrolledAt: Date

  static initialize(sequelize: Sequelize): void {
    AcademyEnrollment.init({
      characterId: { type: DataTypes.STRING(36), primaryKey: true, field: 'character_id' },
      completedCoursesData: { type: DataTypes.TEXT, allowNull: false, defaultValue: '[]', field: 'completed_courses_data' },
      enrolledAt: { type: DataTypes.DATE, allowNull: false, field: 'enrolled_at' },
    }, { sequelize, tableName: 'academy_enrollments', underscored: true, updatedAt: false })
  }
}
