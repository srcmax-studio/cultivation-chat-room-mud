import { DataTypes, Model, type Sequelize } from "sequelize";

const uuid = () => ({
  type: DataTypes.STRING(36),
  primaryKey: true,
  defaultValue: DataTypes.UUIDV4,
});
const characterId = (primaryKey = false) => ({
  type: DataTypes.STRING(36),
  allowNull: false,
  ...(primaryKey ? { primaryKey: true } : {}),
  field: "character_id",
});
const options = (sequelize: Sequelize, tableName: string) => ({
  sequelize,
  tableName,
  underscored: true,
});

export class CharacterProgress extends Model {
  declare characterId: string;
  declare tutorialStep: number;
  declare hunger: number;
  declare spiritualPower: number;
  declare daoheartData: string;
  declare statusEffectsData: string;
  declare cooldownsData: string;
  declare professionsData: string;
  declare achievementsData: string;
  declare lastRecoveredAt: Date;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    CharacterProgress.init(
      {
        characterId: characterId(true),
        tutorialStep: { type: DataTypes.INTEGER, allowNull: false, field: "tutorial_step" },
        hunger: { type: DataTypes.INTEGER, allowNull: false },
        spiritualPower: { type: DataTypes.INTEGER, allowNull: false, field: "spiritual_power" },
        daoheartData: { type: DataTypes.TEXT, allowNull: false, field: "daoheart_data" },
        statusEffectsData: { type: DataTypes.TEXT, allowNull: false, field: "status_effects_data" },
        cooldownsData: { type: DataTypes.TEXT, allowNull: false, field: "cooldowns_data" },
        professionsData: { type: DataTypes.TEXT, allowNull: false, field: "professions_data" },
        achievementsData: { type: DataTypes.TEXT, allowNull: false, field: "achievements_data" },
        lastRecoveredAt: { type: DataTypes.DATE, allowNull: false, field: "last_recovered_at" },
      },
      options(sequelize, "character_progress"),
    );
  }
}

export class MailMessage extends Model {
  declare id: string;
  declare characterId: string;
  declare subject: string;
  declare body: string;
  declare rewardsData: string;
  declare status: "UNREAD" | "READ" | "CLAIMED";
  declare claimRequestId: string | null;
  declare expiresAt: Date | null;
  declare claimedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    MailMessage.init(
      {
        id: uuid(),
        characterId: characterId(),
        subject: { type: DataTypes.STRING(160), allowNull: false },
        body: { type: DataTypes.TEXT, allowNull: false },
        rewardsData: { type: DataTypes.TEXT, allowNull: false, field: "rewards_data" },
        status: { type: DataTypes.STRING(16), allowNull: false },
        claimRequestId: { type: DataTypes.STRING(64), allowNull: true, field: "claim_request_id" },
        expiresAt: { type: DataTypes.DATE, allowNull: true, field: "expires_at" },
        claimedAt: { type: DataTypes.DATE, allowNull: true, field: "claimed_at" },
      },
      options(sequelize, "mail_messages"),
    );
  }
}

export class ItemInstance extends Model {
  declare id: string;
  declare characterId: string;
  declare itemId: string;
  declare bound: boolean;
  declare expiresAt: Date | null;
  declare state: "ACTIVE" | "EQUIPPED" | "QUARANTINED" | "CONSUMED";
  declare propertiesData: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    ItemInstance.init(
      {
        id: uuid(),
        characterId: characterId(),
        itemId: { type: DataTypes.STRING(64), allowNull: false, field: "item_id" },
        bound: { type: DataTypes.BOOLEAN, allowNull: false },
        expiresAt: { type: DataTypes.DATE, allowNull: true, field: "expires_at" },
        state: { type: DataTypes.STRING(16), allowNull: false },
        propertiesData: { type: DataTypes.TEXT, allowNull: false, field: "properties_data" },
      },
      options(sequelize, "item_instances"),
    );
  }
}

export class CraftingJob extends Model {
  declare id: string;
  declare characterId: string;
  declare recipeId: string;
  declare professionId: string;
  declare requestId: string;
  declare seed: string;
  declare status: "ACTIVE" | "COMPLETED" | "FAILED";
  declare inputData: string;
  declare definitionData: string | null;
  declare resultData: string | null;
  declare startedAt: Date;
  declare completesAt: Date;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    CraftingJob.init(
      {
        id: uuid(),
        characterId: characterId(),
        recipeId: { type: DataTypes.STRING(64), allowNull: false, field: "recipe_id" },
        professionId: { type: DataTypes.STRING(64), allowNull: false, field: "profession_id" },
        requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
        seed: { type: DataTypes.STRING(64), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        inputData: { type: DataTypes.TEXT, allowNull: false, field: "input_data" },
        definitionData: { type: DataTypes.TEXT("long"), allowNull: true, field: "definition_data" },
        resultData: { type: DataTypes.TEXT, allowNull: true, field: "result_data" },
        startedAt: { type: DataTypes.DATE, allowNull: false, field: "started_at" },
        completesAt: { type: DataTypes.DATE, allowNull: false, field: "completes_at" },
        settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
      },
      options(sequelize, "crafting_jobs"),
    );
  }
}

export class WorldEventInstance extends Model {
  declare id: string;
  declare definitionId: string;
  declare scope: string;
  declare scopeId: string;
  declare seed: string;
  declare phase: string;
  declare status: "ACTIVE" | "COMPLETED" | "CANCELLED";
  declare stateData: string;
  declare startsAt: Date;
  declare endsAt: Date;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    WorldEventInstance.init(
      {
        id: uuid(),
        definitionId: { type: DataTypes.STRING(64), allowNull: false, field: "definition_id" },
        scope: { type: DataTypes.STRING(16), allowNull: false },
        scopeId: { type: DataTypes.STRING(64), allowNull: false, field: "scope_id" },
        seed: { type: DataTypes.STRING(64), allowNull: false },
        phase: { type: DataTypes.STRING(32), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        stateData: { type: DataTypes.TEXT("long"), allowNull: false, field: "state_data" },
        startsAt: { type: DataTypes.DATE, allowNull: false, field: "starts_at" },
        endsAt: { type: DataTypes.DATE, allowNull: false, field: "ends_at" },
        settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
      },
      options(sequelize, "world_event_instances"),
    );
  }
}

export class Organization extends Model {
  declare id: string;
  declare type: "SECT";
  declare name: string;
  declare ownerCharacterId: string;
  declare announcement: string;
  declare facilitiesData: string;
  declare status: "ACTIVE" | "SUSPENDED" | "DISBANDED";
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    Organization.init(
      {
        id: uuid(),
        type: { type: DataTypes.STRING(16), allowNull: false },
        name: { type: DataTypes.STRING(96), allowNull: false },
        ownerCharacterId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "owner_character_id",
        },
        announcement: { type: DataTypes.TEXT, allowNull: false },
        facilitiesData: { type: DataTypes.TEXT, allowNull: false, field: "facilities_data" },
        status: { type: DataTypes.STRING(16), allowNull: false },
      },
      options(sequelize, "organizations"),
    );
  }
}

export class OrganizationMember extends Model {
  declare id: string;
  declare organizationId: string;
  declare characterId: string;
  declare role: string;
  declare contribution: string;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    OrganizationMember.init(
      {
        id: uuid(),
        organizationId: { type: DataTypes.STRING(36), allowNull: false, field: "organization_id" },
        characterId: characterId(),
        role: { type: DataTypes.STRING(24), allowNull: false },
        contribution: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
      },
      options(sequelize, "organization_members"),
    );
  }
}

export class MentorRelation extends Model {
  declare id: string;
  declare mentorId: string;
  declare apprenticeId: string;
  declare status: "PENDING" | "ACTIVE" | "ENDED";
  declare requestId: string;
  declare acceptedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    MentorRelation.init(
      {
        id: uuid(),
        mentorId: { type: DataTypes.STRING(36), allowNull: false, field: "mentor_id" },
        apprenticeId: { type: DataTypes.STRING(36), allowNull: false, field: "apprentice_id" },
        status: { type: DataTypes.STRING(16), allowNull: false },
        requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
        acceptedAt: { type: DataTypes.DATE, allowNull: true, field: "accepted_at" },
      },
      options(sequelize, "mentor_relations"),
    );
  }
}

export class PlayerTradeOffer extends Model {
  declare id: string;
  declare proposerId: string;
  declare recipientId: string;
  declare offeredData: string;
  declare requestedData: string;
  declare status: "PENDING" | "SETTLED" | "DECLINED" | "EXPIRED";
  declare requestId: string;
  declare expiresAt: Date;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    PlayerTradeOffer.init(
      {
        id: uuid(),
        proposerId: { type: DataTypes.STRING(36), allowNull: false, field: "proposer_id" },
        recipientId: { type: DataTypes.STRING(36), allowNull: false, field: "recipient_id" },
        offeredData: { type: DataTypes.TEXT, allowNull: false, field: "offered_data" },
        requestedData: { type: DataTypes.TEXT, allowNull: false, field: "requested_data" },
        status: { type: DataTypes.STRING(16), allowNull: false },
        requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
        expiresAt: { type: DataTypes.DATE, allowNull: false, field: "expires_at" },
        settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
      },
      options(sequelize, "player_trade_offers"),
    );
  }
}

export class AuctionOrder extends Model {
  declare id: string;
  declare sellerId: string;
  declare buyerId: string | null;
  declare itemData: string;
  declare currency: string;
  declare price: string;
  declare status: string;
  declare requestId: string;
  declare expiresAt: Date;
  declare ledgerTransactionId: string | null;
  declare settledAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    AuctionOrder.init(
      {
        id: uuid(),
        sellerId: { type: DataTypes.STRING(36), allowNull: false, field: "seller_id" },
        buyerId: { type: DataTypes.STRING(36), allowNull: true, field: "buyer_id" },
        itemData: { type: DataTypes.TEXT, allowNull: false, field: "item_data" },
        currency: { type: DataTypes.STRING(32), allowNull: false },
        price: { type: DataTypes.DECIMAL(65, 0), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
        expiresAt: { type: DataTypes.DATE, allowNull: false, field: "expires_at" },
        ledgerTransactionId: { type: DataTypes.STRING(36), allowNull: true, field: "ledger_transaction_id" },
        settledAt: { type: DataTypes.DATE, allowNull: true, field: "settled_at" },
      },
      options(sequelize, "auction_orders"),
    );
  }
}

export class DiscordBindingCode extends Model {
  declare id: string;
  declare accountId: string;
  declare characterId: string;
  declare codeHash: string;
  declare expiresAt: Date;
  declare consumedAt: Date | null;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    DiscordBindingCode.init(
      {
        id: uuid(),
        accountId: { type: DataTypes.STRING(36), allowNull: false, field: "account_id" },
        characterId: characterId(),
        codeHash: { type: DataTypes.STRING(128), allowNull: false, field: "code_hash" },
        expiresAt: { type: DataTypes.DATE, allowNull: false, field: "expires_at" },
        consumedAt: { type: DataTypes.DATE, allowNull: true, field: "consumed_at" },
      },
      { ...options(sequelize, "discord_binding_codes"), updatedAt: false },
    );
  }
}

export class DiscordBinding extends Model {
  declare id: string;
  declare discordUserId: string;
  declare accountId: string;
  declare characterId: string;
  declare revokedAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    DiscordBinding.init(
      {
        id: uuid(),
        discordUserId: { type: DataTypes.STRING(32), allowNull: false, field: "discord_user_id" },
        accountId: { type: DataTypes.STRING(36), allowNull: false, field: "account_id" },
        characterId: characterId(),
        revokedAt: { type: DataTypes.DATE, allowNull: true, field: "revoked_at" },
      },
      options(sequelize, "discord_bindings"),
    );
  }
}

export type AdminRole = "OPERATOR" | "MODERATOR" | "ADMIN";
export class AdminUser extends Model {
  declare id: string;
  declare username: string;
  declare passwordHash: string;
  declare role: AdminRole;
  declare active: boolean;
  declare lastLoginAt: Date | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    AdminUser.init(
      {
        id: uuid(),
        username: { type: DataTypes.STRING(64), allowNull: false },
        passwordHash: { type: DataTypes.STRING(255), allowNull: false, field: "password_hash" },
        role: { type: DataTypes.STRING(24), allowNull: false },
        active: { type: DataTypes.BOOLEAN, allowNull: false },
        lastLoginAt: { type: DataTypes.DATE, allowNull: true, field: "last_login_at" },
      },
      options(sequelize, "admin_users"),
    );
  }
}

export class AdminSession extends Model {
  declare id: string;
  declare adminUserId: string;
  declare tokenHash: string;
  declare remoteIp: string;
  declare expiresAt: Date;
  declare lastUsedAt: Date;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    AdminSession.init(
      {
        id: uuid(),
        adminUserId: { type: DataTypes.STRING(36), allowNull: false, field: "admin_user_id" },
        tokenHash: { type: DataTypes.STRING(128), allowNull: false, field: "token_hash" },
        remoteIp: { type: DataTypes.STRING(64), allowNull: false, field: "remote_ip" },
        expiresAt: { type: DataTypes.DATE, allowNull: false, field: "expires_at" },
        lastUsedAt: { type: DataTypes.DATE, allowNull: false, field: "last_used_at" },
      },
      { ...options(sequelize, "admin_sessions"), updatedAt: false },
    );
  }
}

export class AdminAuditLog extends Model {
  declare id: string;
  declare adminUserId: string;
  declare action: string;
  declare targetType: string;
  declare targetId: string;
  declare reason: string;
  declare requestId: string;
  declare metadata: string | null;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    AdminAuditLog.init(
      {
        id: uuid(),
        adminUserId: { type: DataTypes.STRING(36), allowNull: false, field: "admin_user_id" },
        action: { type: DataTypes.STRING(64), allowNull: false },
        targetType: { type: DataTypes.STRING(32), allowNull: false, field: "target_type" },
        targetId: { type: DataTypes.STRING(64), allowNull: false, field: "target_id" },
        reason: { type: DataTypes.TEXT, allowNull: false },
        requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
        metadata: { type: DataTypes.TEXT, allowNull: true },
      },
      { ...options(sequelize, "admin_audit_logs"), updatedAt: false },
    );
  }
}

export class ContentPackInstallation extends Model {
  declare packId: string;
  declare currentVersion: string | null;
  declare enabled: boolean;
  declare activeChecksum: string | null;
  declare lastError: string | null;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    ContentPackInstallation.init(
      {
        packId: { type: DataTypes.STRING(96), primaryKey: true, field: "pack_id" },
        currentVersion: { type: DataTypes.STRING(32), allowNull: true, field: "current_version" },
        enabled: { type: DataTypes.BOOLEAN, allowNull: false },
        activeChecksum: { type: DataTypes.STRING(128), allowNull: true, field: "active_checksum" },
        lastError: { type: DataTypes.TEXT, allowNull: true, field: "last_error" },
      },
      options(sequelize, "content_pack_installations"),
    );
  }
}

export class ContentPackVersion extends Model {
  declare id: string;
  declare packId: string;
  declare packVersion: string;
  declare checksum: string;
  declare payloadData: string;
  declare installedByAdminId: string | null;
  declare installedAt: Date;

  static initialize(sequelize: Sequelize): void {
    ContentPackVersion.init(
      {
        id: uuid(),
        packId: { type: DataTypes.STRING(96), allowNull: false, field: "pack_id" },
        packVersion: { type: DataTypes.STRING(32), allowNull: false, field: "pack_version" },
        checksum: { type: DataTypes.STRING(128), allowNull: false },
        payloadData: { type: DataTypes.TEXT("long"), allowNull: false, field: "payload_data" },
        installedByAdminId: { type: DataTypes.STRING(36), allowNull: true, field: "installed_by_admin_id" },
        installedAt: { type: DataTypes.DATE, allowNull: false, field: "installed_at" },
      },
      { ...options(sequelize, "content_pack_versions"), timestamps: false },
    );
  }
}

export class DiscordBindingAudit extends Model {
  declare id: string;
  declare discordUserId: string;
  declare accountId: string;
  declare characterId: string;
  declare action: "BIND" | "UNBIND";
  declare requestId: string;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    DiscordBindingAudit.init(
      {
        id: uuid(),
        discordUserId: { type: DataTypes.STRING(32), allowNull: false, field: "discord_user_id" },
        accountId: { type: DataTypes.STRING(36), allowNull: false, field: "account_id" },
        characterId: characterId(),
        action: { type: DataTypes.STRING(16), allowNull: false },
        requestId: { type: DataTypes.STRING(64), allowNull: false, field: "request_id" },
      },
      { ...options(sequelize, "discord_binding_audits"), updatedAt: false },
    );
  }
}

export class InternalApiRequest extends Model {
  declare requestId: string;
  declare operation: string;
  declare status: "SUCCESS" | "ERROR";
  declare responseData: string;
  declare expiresAt: Date;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    InternalApiRequest.init(
      {
        requestId: { type: DataTypes.STRING(64), primaryKey: true, field: "request_id" },
        operation: { type: DataTypes.STRING(64), allowNull: false },
        status: { type: DataTypes.STRING(16), allowNull: false },
        responseData: { type: DataTypes.TEXT("long"), allowNull: false, field: "response_data" },
        expiresAt: { type: DataTypes.DATE, allowNull: false, field: "expires_at" },
        createdAt: { type: DataTypes.DATE, allowNull: false, field: "created_at" },
      },
      { ...options(sequelize, "internal_api_requests"), timestamps: false },
    );
  }
}

export class CharacterCave extends Model {
  declare characterId: string;
  declare definitionId: string;
  declare level: number;
  declare createdAt: Date;
  declare updatedAt: Date;

  static initialize(sequelize: Sequelize): void {
    CharacterCave.init(
      {
        characterId: characterId(true),
        definitionId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: "definition_id",
        },
        level: { type: DataTypes.INTEGER, allowNull: false },
      },
      options(sequelize, "character_caves"),
    );
  }
}

export class CaveOperation extends Model {
  declare id: string;
  declare characterId: string;
  declare requestId: string;
  declare action: "CREATE" | "UPGRADE";
  declare fromLevel: number;
  declare toLevel: number;
  declare ledgerTransactionId: string;
  declare createdAt: Date;

  static initialize(sequelize: Sequelize): void {
    CaveOperation.init(
      {
        id: uuid(),
        characterId: characterId(),
        requestId: {
          type: DataTypes.STRING(64),
          allowNull: false,
          unique: true,
          field: "request_id",
        },
        action: { type: DataTypes.STRING(16), allowNull: false },
        fromLevel: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: "from_level",
        },
        toLevel: {
          type: DataTypes.INTEGER,
          allowNull: false,
          field: "to_level",
        },
        ledgerTransactionId: {
          type: DataTypes.STRING(36),
          allowNull: false,
          field: "ledger_transaction_id",
        },
      },
      { ...options(sequelize, "cave_operations"), updatedAt: false },
    );
  }
}

export const V1_MODELS = [
  CharacterProgress,
  MailMessage,
  ItemInstance,
  CraftingJob,
  WorldEventInstance,
  Organization,
  OrganizationMember,
  MentorRelation,
  PlayerTradeOffer,
  AuctionOrder,
  DiscordBindingCode,
  DiscordBinding,
  AdminUser,
  AdminSession,
  AdminAuditLog,
  ContentPackInstallation,
  ContentPackVersion,
  DiscordBindingAudit,
  InternalApiRequest,
  CharacterCave,
  CaveOperation,
] as const;
