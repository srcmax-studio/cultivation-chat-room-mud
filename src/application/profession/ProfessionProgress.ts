import type {
  CraftingProfessionDefinition,
  ProfessionLevelDefinition,
} from "../../content/catalog/ContentTypes.js";

export type ProfessionProgressData = Record<string, number>;

export function parseProfessionProgress(value: string): ProfessionProgressData {
  try {
    const raw = JSON.parse(value) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as Record<string, unknown>)
      .filter((entry): entry is [string, number] =>
        Number.isSafeInteger(entry[1]) && Number(entry[1]) >= 0,
      ));
  } catch {
    return {};
  }
}

export function professionLevel(
  definition: CraftingProfessionDefinition,
  proficiency: number,
): ProfessionLevelDefinition {
  const levels = [...(definition.levels ?? [])]
    .sort((left, right) => left.proficiencyRequired - right.proficiencyRequired);
  return levels.filter(level => level.proficiencyRequired <= proficiency).at(-1) ?? {
    level: 1,
    proficiencyRequired: 0,
    successBonusBps: 0,
    yieldBonusBps: 0,
  };
}
