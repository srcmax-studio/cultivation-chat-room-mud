import { createHash } from "node:crypto";
import semver from "semver";
import { ContentValidationError } from "./ContentValidationError.js";
import type { ContentPackData } from "./ContentTypes.js";

function normalized(value: string): string {
  return value.trim().toLocaleLowerCase("en-US");
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== "checksum")
      .sort(([left], [right]) => left.localeCompare(right, "en-US"));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function contentPackChecksum(pack: ContentPackData): string {
  return createHash("sha256").update(canonical(pack)).digest("hex");
}

export class ContentPackResolver {
  resolve(packs: readonly ContentPackData[], gameVersion: string): ContentPackData[] {
    const problems: string[] = [];
    const byId = new Map<string, ContentPackData>();
    for (const original of packs) {
      const pack = {
        ...original,
        packVersion: original.packVersion ?? "1.0.0",
        gameVersion: original.gameVersion ?? "*",
      };
      const id = normalized(pack.packId);
      if (!id || byId.has(id)) {
        problems.push(`内容包 ID 重复：${pack.packId}`);
        continue;
      }
      if (!semver.valid(pack.packVersion)) {
        problems.push(`内容包 ${pack.packId} 的 packVersion 无效：${pack.packVersion}`);
      }
      if (!semver.validRange(pack.gameVersion)) {
        problems.push(`内容包 ${pack.packId} 的 gameVersion 无效：${pack.gameVersion}`);
      } else if (!semver.satisfies(gameVersion, pack.gameVersion)) {
        problems.push(
          `内容包 ${pack.packId}@${pack.packVersion} 与游戏 ${gameVersion} 不兼容（要求 ${pack.gameVersion}）。`,
        );
      }
      const checksum = contentPackChecksum(pack);
      const expected = pack.checksum?.replace(/^sha256:/u, "");
      if (expected && expected.toLocaleLowerCase("en-US") !== checksum) {
        problems.push(`内容包 ${pack.packId} 的 SHA-256 校验值不匹配。`);
      }
      byId.set(id, { ...pack, checksum: `sha256:${checksum}` });
    }

    const dependencies = new Map<string, Set<string>>();
    for (const [id, pack] of byId) {
      const required = new Set<string>();
      for (const dependency of pack.dependencies ?? []) {
        const dependencyId = normalized(dependency.packId);
        const target = byId.get(dependencyId);
        if (!target) {
          problems.push(`内容包 ${pack.packId} 缺少依赖：${dependency.packId}@${dependency.version}`);
          continue;
        }
        if (!semver.validRange(dependency.version) || !semver.satisfies(target.packVersion!, dependency.version)) {
          problems.push(
            `内容包 ${pack.packId} 的依赖版本不满足：${dependency.packId} 需要 ${dependency.version}，实际 ${target.packVersion}。`,
          );
        }
        required.add(dependencyId);
      }
      for (const dependency of pack.optionalDependencies ?? []) {
        const dependencyId = normalized(dependency.packId);
        const target = byId.get(dependencyId);
        if (!target) continue;
        if (!semver.validRange(dependency.version) || !semver.satisfies(target.packVersion!, dependency.version)) {
          problems.push(
            `内容包 ${pack.packId} 的可选依赖版本不满足：${dependency.packId} 需要 ${dependency.version}。`,
          );
        }
        required.add(dependencyId);
      }
      for (const after of pack.loadAfter ?? []) {
        const afterId = normalized(after);
        if (byId.has(afterId)) required.add(afterId);
      }
      for (const conflict of pack.conflicts ?? []) {
        const target = byId.get(normalized(conflict.packId));
        if (
          target &&
          (!conflict.version ||
            (semver.validRange(conflict.version) && semver.satisfies(target.packVersion!, conflict.version)))
        ) {
          problems.push(`内容包冲突：${pack.packId} 与 ${target.packId}@${target.packVersion}`);
        }
      }
      dependencies.set(id, required);
    }
    if (problems.length) throw new ContentValidationError(problems);

    const ordered: ContentPackData[] = [];
    const remaining = new Map(
      [...dependencies].map(([id, values]) => [id, new Set(values)]),
    );
    while (remaining.size) {
      const ready = [...remaining]
        .filter(([, values]) => values.size === 0)
        .map(([id]) => id)
        .sort((left, right) => left.localeCompare(right, "en-US"));
      if (!ready.length) {
        throw new ContentValidationError([
          `内容包依赖存在循环：${[...remaining.keys()].sort().join(" -> ")}`,
        ]);
      }
      for (const id of ready) {
        ordered.push(byId.get(id)!);
        remaining.delete(id);
        for (const values of remaining.values()) values.delete(id);
      }
    }
    return ordered;
  }
}
