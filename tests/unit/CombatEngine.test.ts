import { describe, expect, it } from "vitest";
import {
  CombatEngine,
  type CombatFighter,
} from "../../src/domain/combat/CombatEngine.js";
const fighter = (id: string): CombatFighter => ({
  id,
  name: id,
  health: 120,
  attack: 20,
  spiritualPower: 15,
  defense: 8,
  speed: id === "a" ? 10 : 8,
  skillName: "测试招式",
  skillPower: 12,
  maxEnergy: 20,
  skillEnergyCost: 6,
});
describe("CombatEngine", () => {
  it("固定种子产生完全一致的自动回合结果", () => {
    const engine = new CombatEngine(),
      first = engine.resolve("fixed", fighter("a"), fighter("b"), [
        "AGGRESSIVE",
        "DEFENSIVE",
      ]),
      second = engine.resolve("fixed", fighter("a"), fighter("b"), [
        "AGGRESSIVE",
        "DEFENSIVE",
      ]);
    expect(first).toEqual(second);
    expect(first.logs.length).toBeGreaterThan(0);
    expect(first.remainingEnergy.a).toBeLessThan(20);
    expect(first.logs.join("\n")).toContain("灵力-6");
  });
});
