import { createHash } from "node:crypto";
import { ContentLoader } from "../catalog/ContentLoader.js";
import { normalizeLegacyRoomEntryConditions } from "../catalog/LegacyContentNormalizer.js";
import {
  contentPackChecksum,
  ContentPackResolver,
} from "../catalog/ContentPackResolver.js";
import type {
  ContentDiagnostic,
  ContentPackData,
  GameContentData,
} from "../catalog/ContentTypes.js";

export const CONTENT_DEFINITION_SECTIONS = [
  "items",
  "itemExtensions",
  "rooms",
  "roomExtensions",
  "realms",
  "realmExtensions",
  "techniques",
  "martialArts",
  "enemies",
  "expeditions",
  "expeditionExtensions",
  "companyIndustries",
  "legacyAliases",
  "breakthroughEvents",
  "glossary",
  "quests",
  "questExtensions",
  "academyCourses",
  "dialogues",
  "lootTables",
  "recipes",
  "craftingProfessions",
  "craftingProfessionExtensions",
  "encounters",
  "dynamicEvents",
  "worldEvents",
  "sectFacilities",
  "daoheartEvents",
  "tribulations",
  "localizations",
  "caveDwellings",
  "seasons",
  "gatheringZones",
  "alchemyProperties",
  "affixPools",
  "formations",
  "dailyCommissions",
  "productionOrders",
  "materialSources",
  "shopEconomies",
  "equipmentSets",
  "sectRoles",
  "sectLevels",
  "sectTasks",
  "sectResearch",
  "teamRaids",
  "worldBosses",
  "multiplayerEvents",
] as const;

type DefinitionSection = (typeof CONTENT_DEFINITION_SECTIONS)[number];

export interface PackInspection {
  packId: string;
  schemaVersion: number;
  packVersion: string;
  gameVersion: string;
  checksum: string;
  definitions: Partial<Record<DefinitionSection, number>>;
  diagnostics: ContentDiagnostic[];
}

export interface PackDiff {
  section: DefinitionSection;
  added: string[];
  removed: string[];
  changed: string[];
}

function entries(pack: ContentPackData, section: DefinitionSection): unknown[] {
  const value = pack[section];
  return Array.isArray(value) ? value : [];
}

function definitionId(value: unknown, index: number): string {
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of [
      "id",
      "itemId",
      "roomId",
      "realmId",
      "questId",
      "expeditionId",
      "professionId",
    ]) {
      if (typeof record[key] === "string") return record[key];
    }
  }
  return `#${index}`;
}

function indexedEntries(
  pack: ContentPackData,
  section: DefinitionSection,
): Map<string, unknown> {
  const grouped = new Map<string, unknown[]>();
  for (const [index, value] of entries(pack, section).entries()) {
    const id = definitionId(value, index);
    const values = grouped.get(id) ?? [];
    values.push(value);
    grouped.set(id, values);
  }
  return new Map([...grouped].map(([id, values]) => [
    id,
    values.length === 1 ? values[0] : values,
  ]));
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right, "en-US"))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

export class ContentTooling {
  private readonly loader = new ContentLoader();

  scaffold(packId: string): ContentPackData {
    return {
      $schema: "../schema/content-pack-v2.schema.json",
      schemaVersion: 2,
      packId,
      packVersion: "0.1.0",
      gameVersion: ">=1.6.0 <2.0.0",
      name: "新内容包",
      description: "请描述内容包提供的玩法和兼容边界。",
      dependencies: [],
      items: [],
      rooms: [],
      quests: [],
    };
  }

  inspect(
    raw: unknown,
    base?: GameContentData,
    installed: readonly ContentPackData[] = [],
  ): PackInspection {
    const pack = this.loader.validatePack(raw);
    const normalization = normalizeLegacyRoomEntryConditions(
      base,
      [...installed.filter(candidate => candidate.packId !== pack.packId), pack],
    );
    const normalizedPack = normalization.packs.find(
      candidate => candidate.packId === pack.packId,
    )!;
    const definitions = Object.fromEntries(
      CONTENT_DEFINITION_SECTIONS
        .map(section => [section, entries(normalizedPack, section).length] as const)
        .filter(([, count]) => count > 0),
    );
    return {
      packId: pack.packId,
      schemaVersion: pack.schemaVersion,
      packVersion: pack.packVersion ?? "1.0.0",
      gameVersion: pack.gameVersion ?? "*",
      checksum: `sha256:${contentPackChecksum(pack)}`,
      definitions,
      diagnostics: [
        ...this.loader.packDiagnostics(pack),
        ...normalization.conversions
          .filter(conversion => conversion.packId === pack.packId)
          .map(conversion => ({
            severity: "warning" as const,
            code: "LEGACY_ROOM_ENTRY_CONDITION",
            packId: conversion.packId,
            path: `room:${conversion.roomId}:entryConditions`,
            message: `旧房间准入值 ${conversion.originalValue} 将归一化为 ${conversion.normalizedValue}。`,
          })),
      ],
    };
  }

  dependencyGraph(packs: readonly ContentPackData[], gameVersion: string) {
    const ordered = new ContentPackResolver().resolve(packs, gameVersion);
    return {
      gameVersion,
      nodes: ordered.map((pack, order) => ({
        packId: pack.packId,
        version: pack.packVersion ?? "1.0.0",
        order,
      })),
      edges: ordered.flatMap(pack => [
        ...(pack.dependencies ?? []).map(dependency => ({
          from: pack.packId,
          to: dependency.packId,
          type: "required" as const,
          version: dependency.version,
        })),
        ...(pack.optionalDependencies ?? []).map(dependency => ({
          from: pack.packId,
          to: dependency.packId,
          type: "optional" as const,
          version: dependency.version,
        })),
      ]),
    };
  }

  diff(
    leftRaw: unknown,
    rightRaw: unknown,
    base?: GameContentData,
    installed: readonly ContentPackData[] = [],
  ): PackDiff[] {
    const leftSource = this.loader.validatePack(leftRaw);
    const rightSource = this.loader.validatePack(rightRaw);
    const context = installed.filter(candidate =>
      candidate.packId !== leftSource.packId &&
      candidate.packId !== rightSource.packId,
    );
    const left = normalizeLegacyRoomEntryConditions(
      base,
      [...context, leftSource],
    ).packs.find(candidate => candidate.packId === leftSource.packId)!;
    const right = normalizeLegacyRoomEntryConditions(
      base,
      [...context, rightSource],
    ).packs.find(candidate => candidate.packId === rightSource.packId)!;
    return CONTENT_DEFINITION_SECTIONS.flatMap(section => {
      const leftEntries = indexedEntries(left, section);
      const rightEntries = indexedEntries(right, section);
      const added = [...rightEntries.keys()].filter(id => !leftEntries.has(id)).sort();
      const removed = [...leftEntries.keys()].filter(id => !rightEntries.has(id)).sort();
      const changed = [...rightEntries.keys()]
        .filter(id => leftEntries.has(id) && canonical(leftEntries.get(id)) !== canonical(rightEntries.get(id)))
        .sort();
      return added.length || removed.length || changed.length
        ? [{ section, added, removed, changed }]
        : [];
    });
  }

  preview(
    base: GameContentData,
    installed: readonly ContentPackData[],
    candidateRaw: unknown,
    gameVersion: string,
  ) {
    const candidate = this.loader.validatePack(candidateRaw);
    const replacementBase = installed.filter(pack => pack.packId !== candidate.packId);
    const before = this.loader.loadData(base, installed, { gameVersion });
    const after = this.loader.loadData(base, [...replacementBase, candidate], { gameVersion });
    const sections = [
      "items",
      "rooms",
      "techniques",
      "martialArts",
      "quests",
      "enemies",
      "expeditions",
      "recipes",
      "gatheringZones",
      "productionOrders",
    ] as const;
    return {
      pack: this.inspect(candidate, base, installed),
      impact: Object.fromEntries(sections.map(section => [section, {
        before: before[section].length,
        after: after[section].length,
        delta: after[section].length - before[section].length,
      }])),
      loadMetrics: after.loadMetrics,
    };
  }

  compatibility(
    base: GameContentData,
    installed: readonly ContentPackData[],
    candidateRaw: unknown,
    gameVersion: string,
  ) {
    try {
      const preview = this.preview(base, installed, candidateRaw, gameVersion);
      return {
        compatible: true,
        gameVersion,
        diagnostics: preview.pack.diagnostics,
        impact: preview.impact,
      };
    } catch (error) {
      return {
        compatible: false,
        gameVersion,
        diagnostics: [],
        problems: error instanceof Error ? [error.message] : [String(error)],
      };
    }
  }

  upgrade(
    raw: unknown,
    base?: GameContentData,
    installed: readonly ContentPackData[] = [],
  ): ContentPackData {
    const pack = this.loader.validatePack(raw);
    if (pack.schemaVersion === 2) return structuredClone(pack);
    const normalized = normalizeLegacyRoomEntryConditions(
      base,
      [...installed.filter(candidate => candidate.packId !== pack.packId), pack],
    ).packs.find(candidate => candidate.packId === pack.packId)!;
    const upgraded = structuredClone(normalized);
    upgraded.$schema = "../schema/content-pack-v2.schema.json";
    upgraded.schemaVersion = 2;
    upgraded.packVersion ??= "1.0.0";
    upgraded.gameVersion ??= ">=1.0.0 <2.0.0";
    delete upgraded.checksum;
    return this.loader.validatePack(upgraded);
  }

  deterministicSeed(seed: string, samples = 8): number[] {
    return Array.from({ length: samples }, (_, index) => {
      const digest = createHash("sha256").update(`${seed}:${index}`).digest();
      return digest.readUInt32BE(0);
    });
  }
}
