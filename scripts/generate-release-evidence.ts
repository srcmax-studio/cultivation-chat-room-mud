import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

interface CoverageMetric {
  total: number;
  covered: number;
  skipped: number;
  pct: number;
}

interface CoverageSummary {
  total: {
    lines: CoverageMetric;
    statements: CoverageMetric;
    functions: CoverageMetric;
    branches: CoverageMetric;
  };
}

interface VerificationResult {
  status: "passed" | "failed" | "not_run";
  command: string;
  details?: unknown;
  reason?: string;
}

const root = resolve(import.meta.dirname, "..");
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  version: string;
};
const version = packageJson.version;

function sha256(path: string): string {
  return `sha256:${createHash("sha256").update(readFileSync(path)).digest("hex")}`;
}

function coverage(path: string): CoverageSummary | null {
  if (!existsSync(path)) return null;
  const summary = JSON.parse(readFileSync(path, "utf8")) as CoverageSummary;
  return { total: summary.total };
}

function jsonEnvironment<T>(name: string, fallback: T): T {
  const raw = process.env[name];
  if (!raw) return fallback;
  return JSON.parse(raw) as T;
}

const migrationsDirectory = join(root, "src/infrastructure/database/migrations");
const migrations = readdirSync(migrationsDirectory)
  .filter(name => /^\d{3}-.+\.ts$/u.test(name))
  .sort();
const contentFiles = [
  join(root, "content/game-content.json"),
  ...readdirSync(join(root, "content/packs"))
    .filter(name => name.endsWith(".json"))
    .sort()
    .map(name => join(root, "content/packs", name)),
];
const results = jsonEnvironment<Record<string, VerificationResult>>(
  "EVIDENCE_RESULTS_JSON",
  {},
);
const startedAt = process.env.EVIDENCE_STARTED_AT ?? new Date().toISOString();
const completedAt = new Date().toISOString();
const gitSha = process.env.EVIDENCE_GIT_SHA ?? execFileSync(
  "git",
  ["rev-parse", "HEAD"],
  { cwd: root, encoding: "utf8" },
).trim();
const output = resolve(
  process.env.EVIDENCE_OUTPUT ?? join(root, `reports/release-evidence-v${version}.json`),
);

const report = {
  schemaVersion: 1,
  product: "cultivation-chat-room-mud",
  version,
  gitSha,
  verification: {
    startedAt,
    completedAt,
    durationSeconds: Math.max(
      0,
      Math.round((Date.parse(completedAt) - Date.parse(startedAt)) / 1000),
    ),
    results,
  },
  database: {
    migrationCount: migrations.length,
    migrations: migrations.map(name => name.replace(/\.ts$/u, "")),
    compatibility: jsonEnvironment("EVIDENCE_MIGRATION_COMPATIBILITY", {
      emptyDatabase: "not_run",
      v1Database: "not_run",
      repeatRun: "not_run",
    }),
  },
  content: {
    files: Object.fromEntries(contentFiles.map(path => [basename(path), sha256(path)])),
  },
  coverage: {
    core: coverage(join(root, "coverage/core/coverage-summary.json")),
    global: coverage(join(root, "coverage/global/coverage-summary.json")),
  },
  dependencies: jsonEnvironment("EVIDENCE_DEPENDENCY_AUDIT", {
    status: "not_run",
    high: null,
    critical: null,
  }),
  image: {
    digest: process.env.EVIDENCE_IMAGE_DIGEST ?? null,
    status: process.env.EVIDENCE_IMAGE_DIGEST ? "built" : "not_run",
  },
  stability: {
    short: jsonEnvironment("EVIDENCE_SHORT_SOAK", { status: "not_run" }),
    long72Hour: jsonEnvironment("EVIDENCE_LONG_SOAK", {
      status: "not_run",
      command: "SOAK_DURATION_SECONDS=259200 npm run test:soak",
      reason: "A 72-hour deployment run has not been completed in this verification environment.",
    }),
  },
  load: jsonEnvironment("EVIDENCE_LOAD", { status: "not_run" }),
  recovery: jsonEnvironment("EVIDENCE_RECOVERY", { status: "not_run" }),
};

mkdirSync(resolve(output, ".."), { recursive: true });
writeFileSync(output, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(output);
