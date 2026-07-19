import type { ContentCatalog } from "../../content/catalog/ContentCatalog.js";
import { Character } from "../../infrastructure/database/models/Character.js";
import { CharacterCultivation } from "../../infrastructure/database/models/CharacterCultivation.js";
import { ExpeditionInstance } from "../../infrastructure/database/models/ExpeditionInstance.js";
import { QuestInstance } from "../../infrastructure/database/models/QuestInstance.js";
import { RankedProfile } from "../../infrastructure/database/models/RankedProfile.js";
import { ServerHistory } from "../../infrastructure/database/models/ServerHistory.js";
import { QueryTypes } from "sequelize";
import type { SeasonService } from "../season/SeasonService.js";
export class LeaderboardService {
  constructor(
    private readonly catalog: ContentCatalog,
    private readonly seasons?: SeasonService,
  ) {}
  private async names(ids: string[]): Promise<Map<string, string>> {
    const chars = await Character.findAll({ where: { id: ids } });
    return new Map(chars.map((c) => [c.id, `${c.name}(${c.publicId})`]));
  }
  async list(type: string, seasonQuery?: string): Promise<string[]> {
    if (type === "rank") {
      if (this.seasons) {
        const rows = await this.seasons.leaderboard(seasonQuery);
        const output = rows.map(row =>
          `${row.rank}. ${row.characterName}(${row.publicId}) — ${row.points}分 ${row.wins}胜${row.settled ? " [已结算]" : ""}`,
        );
        return output.length ? output : ["暂无论道排行记录。"];
      }
      const season = this.catalog.currentSeason();
      if (!season) return ["当前没有启用的论道赛季。"];
      const rows = await RankedProfile.findAll({
        where: { seasonId: season.id },
        order: [["points", "DESC"]],
        limit: 10,
      });
      const n = await this.names(rows.map((r) => r.characterId));
      const output = rows.map(
        (r, i) =>
          `${i + 1}. ${n.get(r.characterId)} — ${r.points}分 ${r.wins}胜`,
      );
      return output.length ? output : ["暂无论道排行记录。"];
    }
    if (type === "realm") {
      const rows = await CharacterCultivation.findAll();
      rows.sort((a, b) => {
        const realmDifference =
          (this.catalog.getRealm(b.realmId)?.order ?? 0) -
          (this.catalog.getRealm(a.realmId)?.order ?? 0);
        if (realmDifference !== 0) return realmDifference;
        const cultivationDifference =
          BigInt(b.cultivation) - BigInt(a.cultivation);
        return cultivationDifference > 0n
          ? 1
          : cultivationDifference < 0n
            ? -1
            : 0;
      });
      const top = rows.slice(0, 10),
        n = await this.names(top.map((r) => r.characterId));
      const output = top.map(
        (r, i) =>
          `${i + 1}. ${n.get(r.characterId)} — ${this.catalog.getRealm(r.realmId)?.name} 修为${r.cultivation}`,
      );
      return output.length ? output : ["暂无境界排行记录。"];
    }
    if (type === "quest") {
      const rows = await QuestInstance.sequelize!.query<{
        characterId: string;
        completedQuests: string | number;
      }>(
        `SELECT character_id AS characterId,
                COUNT(DISTINCT quest_id) AS completedQuests
           FROM quest_instances
          WHERE status = 'COMPLETED'
          GROUP BY character_id
          ORDER BY completedQuests DESC, character_id ASC
          LIMIT 10`,
        { type: QueryTypes.SELECT },
      );
      const n = await this.names(rows.map(row => row.characterId));
      const output = rows.map((row, index) =>
        `${index + 1}. ${n.get(row.characterId)} — ${Number(row.completedQuests)} 个不同任务`,
      );
      return output.length ? output : ["暂无任务排行记录。"];
    }
    const rows = await ExpeditionInstance.findAll({ where: { status: "EXTRACTED" } });
    const counts = new Map<string, number>();
    for (const r of rows)
      counts.set(r.characterId, (counts.get(r.characterId) ?? 0) + 1);
    const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10),
      n = await this.names(top.map((x) => x[0]));
    const output = top.map(
      (x, i) => `${i + 1}. ${n.get(x[0])} — ${x[1]} 次`,
    );
    return output.length
      ? output
      : [`暂无${type === "quest" ? "任务" : "秘境"}排行记录。`];
  }
  async history(): Promise<string[]> {
    const rows = await ServerHistory.findAll({
      order: [["createdAt", "DESC"]],
      limit: 20,
    });
    const output = rows.map(
      (r) => `${r.createdAt.toLocaleString()} [${r.eventType}] ${r.summary}`,
    );
    return output.length ? output : ["暂无服务器历史记录。"];
  }
}
