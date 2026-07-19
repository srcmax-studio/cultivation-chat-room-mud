import { createHash } from "node:crypto";
import type {
  QuestScheduleDefinition,
  SeasonDefinition,
} from "../../content/catalog/ContentTypes.js";

const DAY_MS = 86_400_000;

export interface QuestPeriodWindow {
  periodKey: string;
  period: QuestScheduleDefinition["period"];
  timezone: string;
  seasonId: string | null;
  startsAt: Date;
  endsAt: Date;
  active: boolean;
  seed: string;
}

interface LocalDate {
  year: number;
  month: number;
  day: number;
}

export class QuestPeriodPolicyError extends Error {}

function localParts(instant: Date, timezone: string): LocalDate & {
  hour: number;
  minute: number;
  second: number;
} {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
  } catch {
    throw new QuestPeriodPolicyError(`无效的任务周期时区：${timezone}`);
  }
  const values = new Map<string, string>(
    formatter.formatToParts(instant).map(part => [part.type, part.value] as const),
  );
  const number = (key: string): number => Number(values.get(key));
  const result = {
    year: number("year"),
    month: number("month"),
    day: number("day"),
    hour: number("hour"),
    minute: number("minute"),
    second: number("second"),
  };
  if (Object.values(result).some(value => !Number.isSafeInteger(value))) {
    throw new QuestPeriodPolicyError(`无法解析任务周期时区：${timezone}`);
  }
  return result;
}

function shiftLocalDate(date: LocalDate, days: number): LocalDate {
  const shifted = new Date(Date.UTC(date.year, date.month - 1, date.day) + days * DAY_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function zonedMidnight(date: LocalDate, timezone: string): Date {
  const target = Date.UTC(date.year, date.month - 1, date.day);
  let candidate = target;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const parts = localParts(new Date(candidate), timezone);
    const represented = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const difference = represented - target;
    if (difference === 0) return new Date(candidate);
    candidate -= difference;
  }
  throw new QuestPeriodPolicyError(
    `时区 ${timezone} 的 ${dateKey(date)} 本地零点无法唯一解析。`,
  );
}

function dateKey(date: LocalDate): string {
  return [date.year, date.month, date.day]
    .map((value, index) => index === 0 ? String(value).padStart(4, "0") : String(value).padStart(2, "0"))
    .join("-");
}

function seasonBounds(season: SeasonDefinition | undefined): {
  startsAt: Date;
  endsAt: Date;
} | undefined {
  if (!season) return undefined;
  const startsAt = new Date(season.startsAt ?? "");
  const endsAt = new Date(season.endsAt ?? "");
  if (
    !Number.isFinite(startsAt.getTime()) ||
    !Number.isFinite(endsAt.getTime()) ||
    startsAt.getTime() >= endsAt.getTime()
  ) {
    throw new QuestPeriodPolicyError(
      `赛季 ${season.id} 缺少有效的任务周期起止时间。`,
    );
  }
  return { startsAt, endsAt };
}

function fixedSeed(questId: string, periodKey: string): string {
  return createHash("sha256")
    .update(`quest-period:v1:${questId}:${periodKey}`)
    .digest("hex");
}

/**
 * 只依据显式内容定义和给定数据库时间计算周期，不读取系统本地时间。
 * endsAt 为排他边界；周周期以对应 IANA 时区的周一零点开始。
 */
export function resolveQuestPeriod(
  questId: string,
  schedule: QuestScheduleDefinition,
  now: Date,
  season?: SeasonDefinition,
): QuestPeriodWindow {
  if (!Number.isFinite(now.getTime())) {
    throw new QuestPeriodPolicyError("任务周期的数据库时间无效。");
  }
  if (schedule.seasonId && season?.id !== schedule.seasonId) {
    throw new QuestPeriodPolicyError(
      `任务 ${questId} 绑定的赛季 ${schedule.seasonId} 不存在。`,
    );
  }
  if (schedule.period === "SEASONAL" && !season) {
    throw new QuestPeriodPolicyError(`赛季任务 ${questId} 未绑定有效赛季。`);
  }

  const bounds = seasonBounds(season);
  let periodKey: string;
  let startsAt: Date;
  let endsAt: Date;
  if (schedule.period === "SEASONAL") {
    periodKey = `S:${season!.id}`;
    startsAt = bounds!.startsAt;
    endsAt = bounds!.endsAt;
  } else {
    const current = localParts(now, schedule.timezone);
    let startDate: LocalDate = {
      year: current.year,
      month: current.month,
      day: current.day,
    };
    if (schedule.period === "WEEKLY") {
      const sundayBasedDay = new Date(Date.UTC(
        startDate.year,
        startDate.month - 1,
        startDate.day,
      )).getUTCDay();
      const daysSinceMonday = (sundayBasedDay + 6) % 7;
      startDate = shiftLocalDate(startDate, -daysSinceMonday);
    }
    const durationDays = schedule.period === "DAILY" ? 1 : 7;
    startsAt = zonedMidnight(startDate, schedule.timezone);
    endsAt = zonedMidnight(
      shiftLocalDate(startDate, durationDays),
      schedule.timezone,
    );
    const seasonSuffix = season ? `:${season.id}` : "";
    periodKey = `${schedule.period === "DAILY" ? "D" : "W"}:${dateKey(startDate)}${seasonSuffix}`;
    if (bounds) {
      startsAt = new Date(Math.max(startsAt.getTime(), bounds.startsAt.getTime()));
      endsAt = new Date(Math.min(endsAt.getTime(), bounds.endsAt.getTime()));
    }
  }

  const active = startsAt.getTime() < endsAt.getTime() &&
    now.getTime() >= startsAt.getTime() &&
    now.getTime() < endsAt.getTime();
  return {
    periodKey,
    period: schedule.period,
    timezone: schedule.timezone,
    seasonId: season?.id ?? null,
    startsAt,
    endsAt,
    active,
    seed: fixedSeed(questId, periodKey),
  };
}
