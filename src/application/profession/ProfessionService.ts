import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { CommandError } from "../../command/CommandError.js";
import { CharacterProgress } from "../../infrastructure/database/models/V1Models.js";
import { parseProfessionProgress, professionLevel } from "./ProfessionProgress.js";

export class ProfessionService {
  constructor(private readonly catalog: ContentCatalog) {}

  async status(characterId: string): Promise<string[]> {
    const progress = await CharacterProgress.findByPk(characterId);
    if (!progress) throw new CommandError("角色进度不存在。", "PROGRESS_NOT_FOUND");
    const values = parseProfessionProgress(progress.professionsData);
    return this.catalog.craftingProfessions.map(definition => {
      const proficiency = values[definition.id] ?? 0;
      const level = professionLevel(definition, proficiency);
      const next = [...(definition.levels ?? [])]
        .sort((left, right) => left.proficiencyRequired - right.proficiencyRequired)
        .find(candidate => candidate.proficiencyRequired > proficiency);
      return `${definition.id} / ${definition.name} / ${level.level} 级 / 熟练度 ${proficiency}` +
        (next ? ` / 下一级 ${next.proficiencyRequired}` : " / 已达当前上限");
    });
  }
}
