import { DataTypes, Model, type Sequelize } from "sequelize";

const uuid = () => ({
  type: DataTypes.STRING(36),
  primaryKey: true,
  defaultValue: DataTypes.UUIDV4,
});
const characterId = () => ({
  type: DataTypes.STRING(36),
  allowNull: false,
  field: "character_id",
});
const options = (sequelize: Sequelize, tableName: string) => ({
  sequelize,
  tableName,
  underscored: true,
});

export class GatheringJob extends Model {
  declare id: string;
  declare characterId: string;
  declare zoneId: string;
  declare nodeId: string;
  declare professionId: string;
  declare requestId: string;
  declare seed: string;
  declare status: "ACTIVE" | "COMPLETED" | "FAILED";
  declare definitionData: string;
  declare resultData: string | null;
  declare startedAt: Date;
  declare completesAt: Date;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    GatheringJob.init({
      id: uuid(),
      characterId: characterId(),
      zoneId: { type: DataTypes.STRING(64), allowNull: false, field: "zone_id" },
      nodeId: { type: DataTypes.STRING(64), allowNull: false, field: "node_id" },
      professionId: { type: DataTypes.STRING(64), allowNull: false, field: "profession_id" },
      requestId: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: "request_id" },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      status: { type: DataTypes.STRING(16), allowNull: false },
      definitionData: { type: DataTypes.TEXT("long"), allowNull: false, field: "definition_data" },
      resultData: { type: DataTypes.TEXT("long"), allowNull: true, field: "result_data" },
      startedAt: { type: DataTypes.DATE, allowNull: false, field: "started_at" },
      completesAt: { type: DataTypes.DATE, allowNull: false, field: "completes_at" },
      settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
    }, options(sequelize, "gathering_jobs"));
  }
}

export class LootRoll extends Model {
  declare id: string;
  declare characterId: string;
  declare lootTableId: string;
  declare contextType: string;
  declare contextId: string;
  declare requestId: string;
  declare seed: string;
  declare resultData: string;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    LootRoll.init({
      id: uuid(),
      characterId: characterId(),
      lootTableId: { type: DataTypes.STRING(64), allowNull: false, field: "loot_table_id" },
      contextType: { type: DataTypes.STRING(32), allowNull: false, field: "context_type" },
      contextId: { type: DataTypes.STRING(96), allowNull: false, field: "context_id" },
      requestId: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: "request_id" },
      seed: { type: DataTypes.STRING(64), allowNull: false },
      resultData: { type: DataTypes.TEXT("long"), allowNull: false, field: "result_data" },
    }, { ...options(sequelize, "loot_rolls"), updatedAt: false });
  }
}

export class LootPityCounter extends Model {
  declare id: string;
  declare characterId: string;
  declare lootTableId: string;
  declare misses: number;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    LootPityCounter.init({
      id: uuid(),
      characterId: characterId(),
      lootTableId: { type: DataTypes.STRING(64), allowNull: false, field: "loot_table_id" },
      misses: { type: DataTypes.INTEGER, allowNull: false },
    }, {
      ...options(sequelize, "loot_pity_counters"),
      indexes: [{ unique: true, fields: ["character_id", "loot_table_id"] }],
    });
  }
}

export class ProductionOrderClaim extends Model {
  declare id: string;
  declare characterId: string;
  declare orderId: string;
  declare periodKey: string;
  declare requestId: string;
  declare inputData: string;
  declare rewardData: string;
  declare resultData: string;
  declare ledgerTransactionId: string;
  declare claimedAt: Date;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    ProductionOrderClaim.init({
      id: uuid(),
      characterId: characterId(),
      orderId: { type: DataTypes.STRING(64), allowNull: false, field: "order_id" },
      periodKey: { type: DataTypes.STRING(64), allowNull: false, field: "period_key" },
      requestId: { type: DataTypes.STRING(64), allowNull: false, unique: true, field: "request_id" },
      inputData: { type: DataTypes.TEXT("long"), allowNull: false, field: "input_data" },
      rewardData: { type: DataTypes.TEXT("long"), allowNull: false, field: "reward_data" },
      resultData: { type: DataTypes.TEXT("long"), allowNull: false, field: "result_data" },
      ledgerTransactionId: {
        type: DataTypes.STRING(36),
        allowNull: false,
        field: "ledger_transaction_id",
      },
      claimedAt: { type: DataTypes.DATE, allowNull: false, field: "claimed_at" },
    }, { ...options(sequelize, "production_order_claims"), updatedAt: false });
  }
}

export const V12_MODELS = [
  GatheringJob,
  LootRoll,
  LootPityCounter,
  ProductionOrderClaim,
] as const;
