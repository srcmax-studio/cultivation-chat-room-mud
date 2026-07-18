import { DataTypes, type QueryInterface } from "sequelize";
import type { Migration } from "./Migration.js";

const options = { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" };
const uuid = () => ({
  type: DataTypes.STRING(36),
  primaryKey: true,
  allowNull: false,
});
const timestamps = () => ({
  created_at: { type: DataTypes.DATE, allowNull: false },
  updated_at: { type: DataTypes.DATE, allowNull: false },
});

async function up(q: QueryInterface): Promise<void> {
  await q.changeColumn("ranked_profiles", "season_id", {
    type: DataTypes.STRING(64),
    allowNull: false,
  });
  await q.sequelize.query(
    "ALTER TABLE `ranked_profiles` DROP PRIMARY KEY, ADD PRIMARY KEY (`character_id`, `season_id`)",
  );
  await q.addColumn("ranked_profiles", "division_id", {
    type: DataTypes.STRING(64),
    allowNull: true,
  });
  await q.addColumn("ranked_profiles", "placement_matches", {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  });
  await q.addColumn("ranked_profiles", "last_match_at", {
    type: DataTypes.DATE,
    allowNull: true,
  });
  await q.addColumn("ranked_profiles", "last_decay_at", {
    type: DataTypes.DATE,
    allowNull: true,
  });
  await q.addColumn("ranked_profiles", "inherited_from_season_id", {
    type: DataTypes.STRING(64),
    allowNull: true,
  });
  await q.addColumn("ranked_profiles", "settled_at", {
    type: DataTypes.DATE,
    allowNull: true,
  });
  await q.addIndex("ranked_profiles", ["season_id", "points", "wins"], {
    name: "idx_ranked_profiles_season_standing",
  });

  await q.createTable("season_switches", {
    id: uuid(),
    action: { type: DataTypes.STRING(16), allowNull: false },
    from_season_id: { type: DataTypes.STRING(64), allowNull: true },
    to_season_id: { type: DataTypes.STRING(64), allowNull: false },
    status: { type: DataTypes.STRING(16), allowNull: false },
    operator_admin_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "admin_users", key: "id" },
      onDelete: "RESTRICT",
    },
    reason: { type: DataTypes.TEXT, allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    snapshot_data: { type: DataTypes.TEXT("long"), allowNull: false },
    settled_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    compensated_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    completed_at: { type: DataTypes.DATE, allowNull: true },
    ...timestamps(),
  }, options);
  await q.addIndex("season_switches", ["from_season_id", "to_season_id", "status"]);

  await q.createTable("season_runtime_states", {
    id: { type: DataTypes.STRING(16), primaryKey: true, allowNull: false },
    current_season_id: { type: DataTypes.STRING(64), allowNull: false },
    previous_season_id: { type: DataTypes.STRING(64), allowNull: true },
    revision: { type: DataTypes.INTEGER, allowNull: false },
    switched_at: { type: DataTypes.DATE, allowNull: false },
    last_switch_id: {
      type: DataTypes.STRING(36),
      allowNull: true,
      references: { model: "season_switches", key: "id" },
      onDelete: "SET NULL",
    },
    ...timestamps(),
  }, options);

  await q.createTable("season_settlements", {
    id: uuid(),
    season_id: { type: DataTypes.STRING(64), allowNull: false },
    character_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "characters", key: "id" },
      onDelete: "CASCADE",
    },
    switch_id: {
      type: DataTypes.STRING(36),
      allowNull: true,
      references: { model: "season_switches", key: "id" },
      onDelete: "SET NULL",
    },
    final_points: { type: DataTypes.INTEGER, allowNull: false },
    final_wins: { type: DataTypes.INTEGER, allowNull: false },
    final_losses: { type: DataTypes.INTEGER, allowNull: false },
    placement_matches: { type: DataTypes.INTEGER, allowNull: false },
    division_id: { type: DataTypes.STRING(64), allowNull: true },
    final_rank: { type: DataTypes.INTEGER, allowNull: false },
    reward_tier_id: { type: DataTypes.STRING(64), allowNull: true },
    reward_data: { type: DataTypes.TEXT("long"), allowNull: false },
    ledger_transaction_ids_data: { type: DataTypes.TEXT("long"), allowNull: false },
    settled_at: { type: DataTypes.DATE, allowNull: false },
    ...timestamps(),
  }, options);
  await q.addIndex("season_settlements", ["season_id", "character_id"], {
    unique: true,
    name: "uq_season_settlements_character",
  });
  await q.addIndex("season_settlements", ["season_id", "final_rank"]);

  await q.createTable("season_compensations", {
    id: uuid(),
    switch_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "season_switches", key: "id" },
      onDelete: "CASCADE",
    },
    season_id: { type: DataTypes.STRING(64), allowNull: false },
    character_id: {
      type: DataTypes.STRING(36),
      allowNull: false,
      references: { model: "characters", key: "id" },
      onDelete: "CASCADE",
    },
    reward_data: { type: DataTypes.TEXT("long"), allowNull: false },
    ledger_transaction_ids_data: { type: DataTypes.TEXT("long"), allowNull: false },
    request_id: { type: DataTypes.STRING(64), allowNull: false, unique: true },
    granted_at: { type: DataTypes.DATE, allowNull: false },
    ...timestamps(),
  }, options);
  await q.addIndex("season_compensations", ["switch_id", "character_id"], {
    unique: true,
    name: "uq_season_compensations_character",
  });
}

async function down(q: QueryInterface): Promise<void> {
  for (const table of [
    "season_compensations",
    "season_settlements",
    "season_runtime_states",
    "season_switches",
  ]) await q.dropTable(table);
  await q.removeIndex("ranked_profiles", "idx_ranked_profiles_season_standing");
  for (const column of [
    "settled_at",
    "inherited_from_season_id",
    "last_decay_at",
    "last_match_at",
    "placement_matches",
    "division_id",
  ]) await q.removeColumn("ranked_profiles", column);
  await q.sequelize.query(
    "ALTER TABLE `ranked_profiles` DROP PRIMARY KEY, ADD PRIMARY KEY (`character_id`)",
  );
  await q.changeColumn("ranked_profiles", "season_id", {
    type: DataTypes.STRING(32),
    allowNull: false,
  });
}

export const createV15SeasonsMigration: Migration = {
  name: "014-create-v15-seasons",
  up,
  down,
};
