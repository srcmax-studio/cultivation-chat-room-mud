import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ContentRolloutRuntime,
  rolloutAssignment,
  stableRolloutBucket,
} from "../../src/application/operations/ContentRolloutRuntime.js";
import {
  adminActionRisk,
  inflationRateBps,
} from "../../src/application/operations/RiskControlService.js";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import { createContentCatalogRouter } from "../../src/content/runtime/ContentCatalogRouter.js";
import { ContentRollout } from "../../src/infrastructure/database/models/V14Models.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("v1.4 operations rules", () => {
  it("uses stable salted buckets and explicit test-account overrides", () => {
    const first = stableRolloutBucket("release-salt", "account-1");
    expect(first).toBeGreaterThanOrEqual(0);
    expect(first).toBeLessThan(10_000);
    expect(stableRolloutBucket("release-salt", "account-1")).toBe(first);
    expect(stableRolloutBucket("other-salt", "account-1")).not.toBe(first);

    expect(rolloutAssignment({
      hashSalt: "release-salt",
      percentageBps: 0,
      testAccounts: ["account-1"],
    }, "account-1")).toMatchObject({ assigned: true, reason: "TEST_ACCOUNT" });
    expect(rolloutAssignment({
      hashSalt: "release-salt",
      percentageBps: 10_000,
      testAccounts: [],
    }, "account-2")).toMatchObject({ assigned: true, reason: "HASH_BUCKET" });
    expect(rolloutAssignment({
      hashSalt: "release-salt",
      percentageBps: 0,
      testAccounts: [],
    }, "account-2")).toMatchObject({ assigned: false, reason: "NOT_INCLUDED" });
  });

  it("routes catalog reads only inside an assigned command context", () => {
    const base = new ContentLoader().load("content");
    const candidate = new ContentLoader().load("content");
    const baseFind = vi.spyOn(base, "findItem");
    const candidateFind = vi.spyOn(candidate, "findItem");
    let selected = false;
    const routed = createContentCatalogRouter(base, () => selected ? candidate : undefined);

    routed.findItem("spirit_stone");
    selected = true;
    routed.findItem("spirit_stone");
    expect(baseFind).toHaveBeenCalledOnce();
    expect(candidateFind).toHaveBeenCalledOnce();
  });

  it("computes bounded inflation and grades high-risk administration", () => {
    expect(inflationRateBps(1_100n, 100n)).toBe(1_000);
    expect(inflationRateBps(900n, -100n)).toBe(-1_000);
    expect(inflationRateBps(100n, 100n)).toBe(10_000);
    expect(adminActionRisk("CONTENT_ROLLOUT_PROMOTE_LIVE")).toBe("CRITICAL");
    expect(adminActionRisk("CONTENT_UPLOAD")).toBe("HIGH");
    expect(adminActionRisk("REPORT_RESOLVE")).toBe("MEDIUM");
    expect(adminActionRisk("ACCOUNT_SEARCH")).toBe("LOW");
  });

  it("bounds zero, negative and extreme inflation inputs", () => {
    expect(inflationRateBps(0n, 0n)).toBe(0);
    expect(inflationRateBps(-2n, -1n)).toBe(-10_000);
    expect(inflationRateBps(1_000_001n, 1_000_000n)).toBe(1_000_000);
    expect(inflationRateBps(-999_999n, -1_000_000n)).toBe(-1_000_000);
  });

  it("isolates canary and live catalogs, observations and malformed audiences", async () => {
    const candidate = new ContentLoader().load("content");
    const query = vi.fn().mockResolvedValue([]);
    const buildRolloutCandidate = vi.fn().mockResolvedValue(candidate);
    const warn = vi.fn();
    const rows = [
      {
        id: "canary-newest",
        stage: "CANARY",
        percentageBps: 0,
        hashSalt: "canary-salt",
        testAccountsData: JSON.stringify(["assigned-account", 7]),
        serverIdsData: JSON.stringify(["server-a"]),
        packId: "v12_four_arts",
        checksum: "sha256:" + "a".repeat(64),
      },
      {
        id: "canary-older",
        stage: "CANARY",
        percentageBps: 10_000,
        hashSalt: "older-salt",
        testAccountsData: "{}",
        serverIdsData: JSON.stringify(["server-a"]),
        packId: "v12_four_arts",
        checksum: "sha256:" + "b".repeat(64),
      },
      {
        id: "live",
        stage: "LIVE",
        percentageBps: 10_000,
        hashSalt: "live-salt",
        testAccountsData: "not-json",
        serverIdsData: JSON.stringify(["server-a"]),
        packId: "v12_four_arts",
        checksum: "sha256:" + "c".repeat(64),
      },
      {
        id: "other-server",
        stage: "LIVE",
        percentageBps: 10_000,
        hashSalt: "other-salt",
        testAccountsData: "[]",
        serverIdsData: "{}",
        packId: "v12_four_arts",
        checksum: "sha256:" + "d".repeat(64),
      },
    ];
    vi.spyOn(ContentRollout, "findAll").mockResolvedValue(rows as never);
    const runtime = new ContentRolloutRuntime(
      { sequelize: { query } } as never,
      { buildRolloutCandidate } as never,
      "server-a",
      { warn } as never,
    );

    expect(runtime.hasContext()).toBe(false);
    await runtime.observe("ERROR");
    expect(query).not.toHaveBeenCalled();
    await runtime.refresh();
    expect(warn).toHaveBeenCalledOnce();
    expect(buildRolloutCandidate).toHaveBeenCalledOnce();

    await runtime.run("assigned-account", async () => {
      expect(runtime.hasContext()).toBe(true);
      expect(runtime.currentCatalog()).toBe(candidate);
      await runtime.observe("ERROR");
    });
    await runtime.run("live-account", async () => {
      expect(runtime.currentCatalog()).toBeUndefined();
      await runtime.observe("SUCCESS");
    });
    expect(runtime.currentCatalog()).toBeUndefined();
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[0]![1]).toMatchObject({ replacements: { errors: 1 } });
    expect(query.mock.calls[1]![1]).toMatchObject({ replacements: { errors: 0 } });
  });

  it("reports assignments for missing and malformed rollout records", async () => {
    const runtime = new ContentRolloutRuntime({} as never, {} as never, "server-a", {} as never);
    vi.spyOn(ContentRollout, "findByPk")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        hashSalt: "salt",
        percentageBps: 10_000,
        testAccountsData: "not-json",
      } as never);

    await expect(runtime.assignmentFor("missing", "account")).resolves.toEqual({
      assigned: false,
      bucket: 0,
      reason: "NOT_INCLUDED",
    });
    await expect(runtime.assignmentFor("present", "account")).resolves.toMatchObject({
      assigned: true,
      reason: "HASH_BUCKET",
    });
  });
});
