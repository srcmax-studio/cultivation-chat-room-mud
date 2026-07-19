import { DataTypes, Model, type Sequelize } from "sequelize";

export class GroupTaskClaim extends Model {
  declare id: string;
  declare runId: string;
  declare groupId: string;
  declare questId: string;
  declare characterId: string;
  declare questInstanceId: string;
  declare ledgerTransactionId: string | null;
  declare requestId: string;
  declare claimedAt: Date;

  static initialize(sequelize: Sequelize): void {
    GroupTaskClaim.init({
      id: { type: DataTypes.STRING(36), primaryKey: true, defaultValue: DataTypes.UUIDV4 },
      runId: { type: DataTypes.STRING(64), allowNull: false, field: "run_id" },
      groupId: { type: DataTypes.STRING(36), allowNull: false, field: "group_id" },
      questId: { type: DataTypes.STRING(64), allowNull: false, field: "quest_id" },
      characterId: { type: DataTypes.STRING(36), allowNull: false, field: "character_id" },
      questInstanceId: { type: DataTypes.STRING(36), allowNull: false, field: "quest_instance_id" },
      ledgerTransactionId: { type: DataTypes.STRING(36), allowNull: true, field: "ledger_transaction_id" },
      requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
      claimedAt: { type: DataTypes.DATE, allowNull: false, field: "claimed_at" },
    }, {
      sequelize,
      tableName: "group_task_claims",
      timestamps: false,
      indexes: [
        { name: "uq_group_task_claims_run_character", unique: true, fields: ["run_id", "character_id"] },
        { name: "uq_group_task_claims_quest_instance", unique: true, fields: ["quest_instance_id"] },
        { name: "uq_group_task_claims_request", unique: true, fields: ["request_id"] },
        { name: "idx_group_task_claims_group_quest", fields: ["group_id", "quest_id"] },
      ],
    });
  }
}
