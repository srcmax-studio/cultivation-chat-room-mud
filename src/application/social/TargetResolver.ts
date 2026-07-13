import { Op } from "sequelize";
import { CommandError } from "../../command/CommandError.js";
import { Character } from "../../infrastructure/database/models/Character.js";
export class TargetResolver {
  async resolve(query: string, excludeId?: string): Promise<Character> {
    const byId = await Character.findOne({
      where: { publicId: query.toUpperCase() },
    });
    if (byId && byId.id !== excludeId) return byId;
    const exact = await Character.findAll({
      where: {
        name: query,
        ...(excludeId ? { id: { [Op.ne]: excludeId } } : {}),
      },
      limit: 6,
    });
    if (exact.length === 1) return exact[0]!;
    if (exact.length > 1)
      throw new CommandError(
        `昵称不唯一，请使用角色编号：${exact.map((item) => `${item.name}(${item.publicId})`).join("、")}`,
        "TARGET_AMBIGUOUS",
      );
    throw new CommandError(`未找到玩家「${query}」。`, "TARGET_NOT_FOUND");
  }
}
