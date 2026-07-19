import { DataTypes, Model, type Sequelize } from "sequelize";
import type { QuestSchedulePeriod } from "../../../content/catalog/ContentTypes.js";

export type QuestPeriodStatus = "OPEN" | "CLOSED";

export class QuestPeriod extends Model {
  declare id: string;
  declare questId: string;
  declare periodKey: string;
  declare period: QuestSchedulePeriod;
  declare timezone: string;
  declare seasonId: string | null;
  declare seed: string;
  declare startsAt: Date;
  declare endsAt: Date;
  declare definitionData: string;
  declare status: QuestPeriodStatus;
  declare closedAt: Date | null;
  declare closedByOperationId: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    QuestPeriod.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      questId: { type: DataTypes.STRING(64), allowNull: false, field: "quest_id" },
      periodKey: { type: DataTypes.STRING(128), allowNull: false, field: "period_key" },
      period: { type: DataTypes.STRING(16), allowNull: false },
      timezone: { type: DataTypes.STRING(64), allowNull: false },
      seasonId: { type: DataTypes.STRING(64), allowNull: true, field: "season_id" },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      startsAt: { type: DataTypes.DATE, allowNull: false, field: "starts_at" },
      endsAt: { type: DataTypes.DATE, allowNull: false, field: "ends_at" },
      definitionData: { type: DataTypes.TEXT("long"), allowNull: false, field: "definition_data" },
      status: { type: DataTypes.STRING(16), allowNull: false },
      closedAt: { type: DataTypes.DATE, allowNull: true, field: "closed_at" },
      closedByOperationId: { type: DataTypes.STRING(36), allowNull: true, field: "closed_by_operation_id" },
    }, {
      sequelize,
      tableName: "quest_periods",
      underscored: true,
      indexes: [
        { name: "uq_quest_periods_quest_period", unique: true, fields: ["quest_id", "period_key"] },
        { name: "idx_quest_periods_status_end", fields: ["status", "ends_at"] },
        { name: "idx_quest_periods_season_status", fields: ["season_id", "status"] },
      ],
    });
  }
}
