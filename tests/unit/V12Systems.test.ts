import { afterEach, describe, expect, it, vi } from "vitest";
import { ShopEconomyService } from "../../src/application/economy/ShopEconomyService.js";
import { EquipmentService } from "../../src/application/inventory/EquipmentService.js";
import { InventoryService } from "../../src/application/inventory/InventoryService.js";
import { professionLevel } from "../../src/application/profession/ProfessionProgress.js";
import { ProfessionService } from "../../src/application/profession/ProfessionService.js";
import { ContentLoader } from "../../src/content/catalog/ContentLoader.js";
import {
  deterministicBps,
  deterministicInteger,
  deterministicSeed,
} from "../../src/domain/random/DeterministicRandom.js";
import { CharacterEquipment } from "../../src/infrastructure/database/models/CharacterEquipment.js";
import {
  CharacterProgress,
  ItemInstance,
} from "../../src/infrastructure/database/models/V1Models.js";

afterEach(() => vi.restoreAllMocks());

describe("v1.2 profession and economy rules", () => {
  it("derives stable seeds and bounded deterministic samples", () => {
    const seed = deterministicSeed("character", "node", "request");
    expect(seed).toMatch(/^[a-f0-9]{64}$/u);
    expect(deterministicSeed("character", "node", "request")).toBe(seed);
    expect(deterministicSeed("character", "node", "other")).not.toBe(seed);
    expect(deterministicBps(seed, "success")).toBeGreaterThanOrEqual(0);
    expect(deterministicBps(seed, "success")).toBeLessThan(10_000);
    expect(deterministicInteger(seed, "quantity", 2, 4)).toBeGreaterThanOrEqual(2);
    expect(deterministicInteger(seed, "quantity", 2, 4)).toBeLessThanOrEqual(4);
    expect(() => deterministicInteger(seed, "bad", 4, 2)).toThrow(/范围无效/u);
  });

  it("uses content-defined supply, demand and tax for one stable quote", () => {
    const catalog = new ContentLoader().load("content");
    const item = catalog.findItem("herb_sickle")!;
    expect(new ShopEconomyService(catalog).quote(item)).toEqual({
      unitPrice: 1645n,
      economyId: "qingluo_tool_market",
      supplyBps: 11_500,
      demandBps: 10_200,
      taxBps: 300,
    });
    expect(new ShopEconomyService(catalog).quote(catalog.findItem("bread")!))
      .toMatchObject({ economyId: null, unitPrice: BigInt(catalog.findItem("bread")!.price) });
  });

  it("applies every reached equipment-set threshold to effective bonuses", async () => {
    const catalog = new ContentLoader().load("content");
    const inventory = new InventoryService(catalog);
    vi.spyOn(CharacterEquipment, "findAll").mockResolvedValue([
      { itemId: "tempered_cloud_blade" },
      { itemId: "quarry_guard_armor" },
      { itemId: "four_gate_anchor" },
      { itemId: "artisan_stride_boots" },
    ] as CharacterEquipment[]);
    vi.spyOn(ItemInstance, "findAll").mockResolvedValue([]);
    await expect(new EquipmentService(catalog, inventory).bonuses("character"))
      .resolves.toEqual({
        attack: 34,
        defense: 34,
        maxHealth: 120,
        spiritualPower: 22,
        speed: 17,
        cultivationEfficiencyBps: 0,
      });
  });

  it("resolves content-defined profession levels by proficiency", () => {
    const profession = new ContentLoader().load("content").findProfession("alchemy")!;
    expect(professionLevel(profession, 0).level).toBe(1);
    expect(professionLevel(profession, 299).level).toBe(2);
    expect(professionLevel(profession, 700)).toMatchObject({
      level: 4,
      successBonusBps: 1000,
      yieldBonusBps: 1500,
    });
  });

  it("renders next-level and capped profession status and rejects missing progress", async () => {
    const catalog = new ContentLoader().load("content");
    vi.spyOn(CharacterProgress, "findByPk").mockResolvedValue({
      professionsData: JSON.stringify({ alchemy: 120, artifact_crafting: 900 }),
    } as CharacterProgress);
    const lines = await new ProfessionService(catalog).status("character");
    expect(lines.find(line => line.startsWith("alchemy"))).toContain("下一级 300");
    expect(lines.find(line => line.startsWith("artifact_crafting"))).toContain("已达当前上限");
    vi.mocked(CharacterProgress.findByPk).mockResolvedValue(null);
    await expect(new ProfessionService(catalog).status("missing"))
      .rejects.toThrow(/角色进度不存在/u);
  });
});
