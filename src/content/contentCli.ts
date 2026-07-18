import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve, sep } from "node:path";
import { ContentLoader } from "./catalog/ContentLoader.js";
import type { ContentPackData } from "./catalog/ContentTypes.js";
import { ContentTooling } from "./tooling/ContentTooling.js";

function usage(): never {
  throw new Error(
    "用法：npm run content -- <validate|list|inspect|pack|scaffold|graph|diff|preview|compat|upgrade|seed> [参数]",
  );
}

function directoryArgument(value: string | undefined): string {
  return resolve(value ?? process.env.CONTENT_DIR ?? "content");
}

function packDirectory(source: string, destination?: string): void {
  const directory = resolve(source);
  const manifestFile = join(directory, "manifest.json");
  if (!existsSync(manifestFile) || !statSync(manifestFile).isFile()) {
    throw new Error(`内容包目录缺少 manifest.json：${directory}`);
  }
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8")) as Record<
    string,
    unknown
  >;
  const contentFiles = Array.isArray(manifest.contentFiles)
    ? manifest.contentFiles.map(String)
    : readdirSync(directory)
        .filter(name => name.endsWith(".json") && name !== "manifest.json")
        .sort((left, right) => left.localeCompare(right, "en-US"));
  const output: Record<string, unknown> = { ...manifest };
  for (const file of contentFiles) {
    const target = resolve(directory, file);
    if (!target.startsWith(`${directory}${sep}`)) {
      throw new Error(`内容文件不得离开内容包目录：${file}`);
    }
    const data = JSON.parse(readFileSync(target, "utf8")) as Record<
      string,
      unknown
    >;
    for (const [key, value] of Object.entries(data)) {
      if (!Array.isArray(value)) continue;
      output[key] = [...((output[key] as unknown[] | undefined) ?? []), ...value];
    }
  }
  const target = resolve(
    destination ?? `${String(manifest.packId ?? basename(directory))}.json`,
  );
  writeFileSync(target, `${JSON.stringify(output, null, 2)}\n`, { mode: 0o600 });
  console.log(`内容包已生成：${target}`);
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(resolve(file), "utf8")) as unknown;
}

function writeJson(file: string, value: unknown): void {
  const target = resolve(file);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}

function scaffold(directoryValue: string, packIdValue?: string): void {
  const directory = resolve(directoryValue);
  const packId = packIdValue ?? basename(directory).replace(/[^a-z0-9_:-]+/giu, "_").toLowerCase();
  const pack = new ContentTooling().scaffold(packId);
  const { items, rooms, quests, ...manifest } = pack;
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  writeJson(join(directory, "manifest.json"), {
    ...manifest,
    contentFiles: ["content.json"],
  });
  writeJson(join(directory, "content.json"), { items, rooms, quests });
  console.log(`Schema v2 内容包脚手架已生成：${directory}`);
}

const [command = "validate", first, second, third] = process.argv.slice(2);
const loader = new ContentLoader();
const tooling = new ContentTooling();

if (command === "pack") {
  if (!first) usage();
  packDirectory(first, second);
} else if (command === "scaffold") {
  if (!first) usage();
  scaffold(first, second);
} else if (command === "diff") {
  if (!first || !second) usage();
  const directory = directoryArgument(third);
  console.log(JSON.stringify(tooling.diff(
    readJson(first),
    readJson(second),
    loader.readBase(directory),
    loader.readPacks(directory),
  ), null, 2));
} else if (command === "upgrade") {
  if (!first) usage();
  const directory = directoryArgument(third);
  const upgraded = tooling.upgrade(
    readJson(first),
    loader.readBase(directory),
    loader.readPacks(directory),
  );
  const target = second ?? first.replace(/\.json$/u, ".v2.json");
  writeJson(target, upgraded);
  console.log(`内容包已升级：${resolve(target)}`);
} else if (command === "seed") {
  if (!first) usage();
  const samples = second === undefined ? 8 : Number(second);
  if (!Number.isSafeInteger(samples) || samples < 1 || samples > 100) usage();
  console.log(JSON.stringify({ seed: first, samples: tooling.deterministicSeed(first, samples) }, null, 2));
} else {
  const directory = directoryArgument(
    command === "validate" || command === "list" || command === "graph" ? first : second,
  );
  const catalog = loader.load(directory);
  if (command === "validate") {
    console.log(JSON.stringify({
      valid: true,
      directory,
      metrics: catalog.loadMetrics,
      diagnostics: catalog.diagnostics,
    }, null, 2));
  } else if (command === "list") {
    console.log(
      catalog.loadedPacks.length
        ? catalog.loadedPacks.map(pack => `${pack.id}\t${pack.name}`).join("\n")
        : "未安装扩展内容包。",
    );
  } else if (command === "inspect") {
    if (!first) usage();
    const pack = existsSync(resolve(first))
      ? readJson(first)
      : loader.readPacks(directory).find(candidate => candidate.packId === first);
    if (!pack) throw new Error(`未找到内容包：${first}`);
    console.log(JSON.stringify(tooling.inspect(
      pack,
      loader.readBase(directory),
      loader.readPacks(directory),
    ), null, 2));
  } else if (command === "graph") {
    console.log(JSON.stringify(
      tooling.dependencyGraph(loader.readPacks(directory), second ?? "1.6.0"),
      null,
      2,
    ));
  } else if (command === "preview") {
    if (!first) usage();
    console.log(JSON.stringify(tooling.preview(
      loader.readBase(directory),
      loader.readPacks(directory),
      readJson(first),
      third ?? "1.6.0",
    ), null, 2));
  } else if (command === "compat") {
    if (!first) usage();
    console.log(JSON.stringify(tooling.compatibility(
      loader.readBase(directory),
      loader.readPacks(directory) as ContentPackData[],
      readJson(first),
      third ?? "1.6.0",
    ), null, 2));
  } else {
    usage();
  }
}
