import { createHash } from "node:crypto";
export type CombatTactic = "AGGRESSIVE" | "BALANCED" | "DEFENSIVE";
export interface CombatFighter {
  id: string;
  name: string;
  health: number;
  attack: number;
  spiritualPower: number;
  defense: number;
  speed: number;
  skillName: string;
  skillPower: number;
  maxEnergy: number;
  skillEnergyCost: number;
}
export interface CombatResolution {
  winnerId: string | null;
  rounds: number;
  logs: string[];
  remaining: Record<string, number>;
  remainingEnergy: Record<string, number>;
}
function random(seed: string, index: number): number {
  return (
    createHash("sha256").update(`${seed}:${index}`).digest().readUInt32BE(0) /
    0x1_0000_0000
  );
}
function modifiers(tactic: CombatTactic): { attack: number; defense: number } {
  if (tactic === "AGGRESSIVE") return { attack: 1.2, defense: 0.85 };
  if (tactic === "DEFENSIVE") return { attack: 0.85, defense: 1.25 };
  return { attack: 1, defense: 1 };
}
export class CombatEngine {
  resolve(
    seed: string,
    left: CombatFighter,
    right: CombatFighter,
    tactics: [CombatTactic, CombatTactic],
    maxRounds = 30,
  ): CombatResolution {
    const hp: Record<string, number> = {
      [left.id]: left.health,
      [right.id]: right.health,
    };
    const logs: string[] = [];
    const energy: Record<string, number> = {
      [left.id]: left.maxEnergy,
      [right.id]: right.maxEnergy,
    };
    let roll = 0;
    for (let round = 1; round <= maxRounds; round += 1) {
      const order = [left, right].sort(
        (a, b) => b.speed - a.speed || a.id.localeCompare(b.id),
      );
      for (const actor of order) {
        const target = actor.id === left.id ? right : left;
        if (hp[actor.id]! <= 0 || hp[target.id]! <= 0) continue;
        const tactic = tactics[actor.id === left.id ? 0 : 1];
        const targetTactic = tactics[target.id === left.id ? 0 : 1];
        const critical = random(seed, roll++) < 0.12;
        const variance = 0.9 + random(seed, roll++) * 0.2;
        const usesSkill = energy[actor.id]! >= actor.skillEnergyCost;
        if (usesSkill) energy[actor.id] -= actor.skillEnergyCost;
        const raw =
          (actor.attack +
            actor.spiritualPower * 0.5 +
            (usesSkill ? actor.skillPower : 0)) *
          modifiers(tactic).attack;
        const damage = Math.max(
          1,
          Math.floor(
            (raw - target.defense * modifiers(targetTactic).defense * 0.55) *
              variance *
              (critical ? 1.5 : 1),
          ),
        );
        hp[target.id] = Math.max(0, hp[target.id]! - damage);
        logs.push(
          `第${round}回合：${actor.name}${usesSkill ? `施展${actor.skillName}（灵力-${actor.skillEnergyCost}）` : "改用基础攻势"}，对${target.name}造成${damage}伤害${critical ? "（会心）" : ""}。`,
        );
      }
      if (hp[left.id] === 0 || hp[right.id] === 0)
        return {
          winnerId: hp[left.id]! > 0 ? left.id : right.id,
          rounds: round,
          logs,
          remaining: hp,
          remainingEnergy: energy,
        };
    }
    return {
      winnerId:
        hp[left.id] === hp[right.id]
          ? null
          : hp[left.id]! > hp[right.id]!
            ? left.id
            : right.id,
      rounds: maxRounds,
      logs,
      remaining: hp,
      remainingEnergy: energy,
    };
  }
}
