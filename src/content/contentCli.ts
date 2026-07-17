import {
  existsSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { ContentLoader } from "./catalog/ContentLoader.js";

function usage(): never {
  throw new Error(
    "用法：npm run content -- <validate|list|inspect|pack> [目录|内容包ID] [输出文件]",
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
    const data = JSON.parse(readFileSync(join(directory, file), "utf8")) as Record<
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

const [command = "validate", first, second] = process.argv.slice(2);

if (command === "pack") {
  if (!first) usage();
  packDirectory(first, second);
} else {
  const directory = directoryArgument(
    command === "validate" || command === "list" ? first : undefined,
  );
  const catalog = new ContentLoader().load(directory);
  if (command === "validate") {
    console.log(`内容校验通过：${directory}`);
  } else if (command === "list") {
    console.log(
      catalog.loadedPacks.length
        ? catalog.loadedPacks.map(pack => `${pack.id}\t${pack.name}`).join("\n")
        : "未安装扩展内容包。",
    );
  } else if (command === "inspect") {
    if (!first) usage();
    const pack = catalog.loadedPacks.find(candidate => candidate.id === first);
    if (!pack) throw new Error(`未找到内容包：${first}`);
    console.log(JSON.stringify(pack, null, 2));
  } else {
    usage();
  }
}
