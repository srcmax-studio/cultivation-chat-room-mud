import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { Op, QueryTypes } from "sequelize";
import type { CommandRolloutContext } from "../ports/CommandRolloutContext.js";
import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import type { ContentManager } from "../../content/runtime/ContentManager.js";
import type { Database } from "../../infrastructure/database/Database.js";
import {
  ContentRollout,
  type ContentRolloutStage,
} from "../../infrastructure/database/models/V14Models.js";
import type { AppLogger } from "../../infrastructure/logging/AppLogger.js";

interface RolloutContextState {
  accountId: string;
  rolloutId?: string;
  catalog?: ContentCatalog;
}

interface ActiveRollout {
  id: string;
  stage: ContentRolloutStage;
  percentageBps: number;
  hashSalt: string;
  testAccounts: readonly string[];
  catalog?: ContentCatalog;
}

export interface RolloutAssignment {
  assigned: boolean;
  bucket: number;
  reason: "TEST_ACCOUNT" | "HASH_BUCKET" | "NOT_INCLUDED";
}

export function stableRolloutBucket(hashSalt: string, accountId: string): number {
  return createHash("sha256").update(`${hashSalt}:${accountId}`).digest().readUInt32BE(0) % 10_000;
}

export function rolloutAssignment(
  rollout: { hashSalt: string; percentageBps: number; testAccounts: readonly string[] },
  accountId: string,
): RolloutAssignment {
  const bucket = stableRolloutBucket(rollout.hashSalt, accountId);
  if (rollout.testAccounts.includes(accountId)) {
    return { assigned: true, bucket, reason: "TEST_ACCOUNT" };
  }
  if (bucket < rollout.percentageBps) {
    return { assigned: true, bucket, reason: "HASH_BUCKET" };
  }
  return { assigned: false, bucket, reason: "NOT_INCLUDED" };
}

function strings(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    return Array.isArray(parsed) ? parsed.filter(item => typeof item === "string") : [];
  } catch {
    return [];
  }
}

export class ContentRolloutRuntime implements CommandRolloutContext {
  private readonly storage = new AsyncLocalStorage<RolloutContextState>();
  private active: ActiveRollout[] = [];

  constructor(
    private readonly database: Database,
    private readonly content: ContentManager,
    private readonly serverId: string,
    private readonly logger: AppLogger,
  ) {}

  hasContext(): boolean {
    return this.storage.getStore() !== undefined;
  }

  async refresh(): Promise<void> {
    const rows = await ContentRollout.findAll({
      where: {
        stage: { [Op.in]: ["CANARY", "LIVE"] },
        approvalStatus: "APPROVED",
      },
      order: [["updatedAt", "DESC"]],
    });
    const eligible = rows.filter(row => strings(row.serverIdsData).includes(this.serverId));
    const canaries = eligible.filter(row => row.stage === "CANARY");
    if (canaries.length > 1) {
      this.logger.warn("检测到多个活动灰度，运行时仅采用最新记录。", {
        serverId: this.serverId,
        rollouts: canaries.length,
      });
    }
    const selectedCanary = canaries[0];
    const output: ActiveRollout[] = [];
    if (selectedCanary) {
      output.push({
        id: selectedCanary.id,
        stage: selectedCanary.stage,
        percentageBps: selectedCanary.percentageBps,
        hashSalt: selectedCanary.hashSalt,
        testAccounts: strings(selectedCanary.testAccountsData),
        catalog: await this.content.buildRolloutCandidate(
          selectedCanary.packId,
          selectedCanary.checksum,
        ),
      });
    }
    const live = eligible.find(row => row.stage === "LIVE");
    if (live) {
      output.push({
        id: live.id,
        stage: live.stage,
        percentageBps: 10_000,
        hashSalt: live.hashSalt,
        testAccounts: strings(live.testAccountsData),
      });
    }
    this.active = output;
  }

  run<T>(accountId: string, work: () => Promise<T>): Promise<T> {
    const canary = this.active.find(rollout => rollout.stage === "CANARY");
    const assignment = canary ? rolloutAssignment(canary, accountId) : null;
    const selected = assignment?.assigned
      ? canary
      : this.active.find(rollout => rollout.stage === "LIVE");
    return this.storage.run({
      accountId,
      rolloutId: selected?.id,
      catalog: assignment?.assigned ? canary?.catalog : undefined,
    }, work);
  }

  currentCatalog(): ContentCatalog | undefined {
    return this.storage.getStore()?.catalog;
  }

  async observe(status: string): Promise<void> {
    const rolloutId = this.storage.getStore()?.rolloutId;
    if (!rolloutId) return;
    const now = new Date();
    const bucketStart = new Date(now);
    bucketStart.setUTCSeconds(0, 0);
    await this.database.sequelize.query(
      `INSERT INTO content_rollout_observations
        (id, rollout_id, bucket_start, requests, errors, created_at, updated_at)
       VALUES (:id, :rolloutId, :bucketStart, 1, :errors, :now, :now)
       ON DUPLICATE KEY UPDATE
        requests = requests + 1,
        errors = errors + VALUES(errors),
        updated_at = VALUES(updated_at)`,
      {
        replacements: {
          id: randomUUID(),
          rolloutId,
          bucketStart,
          errors: status === "ERROR" ? 1 : 0,
          now,
        },
        type: QueryTypes.INSERT,
      },
    );
  }

  async assignmentFor(rolloutId: string, accountId: string): Promise<RolloutAssignment> {
    const rollout = await ContentRollout.findByPk(rolloutId);
    if (!rollout) return { assigned: false, bucket: 0, reason: "NOT_INCLUDED" };
    return rolloutAssignment({
      hashSalt: rollout.hashSalt,
      percentageBps: rollout.percentageBps,
      testAccounts: strings(rollout.testAccountsData),
    }, accountId);
  }
}
