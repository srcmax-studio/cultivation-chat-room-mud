import type { BackendCommandResponse } from "../backend/GameBackendClient.js";

export const DISCORD_MESSAGE_LIMIT = 2_000;
const SAFE_CHUNK_LIMIT = 1_900;

export function escapeMentions(value: string): string {
  return value.replaceAll("@", "＠").replaceAll("<#", "<＃");
}

export function renderCommandResponse(response: BackendCommandResponse): string {
  const parts: string[] = [];
  if (response.result?.title) parts.push(`**${response.result.title}**`);
  if (response.result?.lines.length) parts.push(response.result.lines.join("\n"));
  for (const message of response.messages) {
    if (message && !parts.includes(message)) parts.push(message);
  }
  if (!parts.length) parts.push("操作已完成。");
  return parts.join("\n\n");
}

export function splitDiscordMessage(value: string, limit = SAFE_CHUNK_LIMIT): string[] {
  const safe = escapeMentions(value).replaceAll("\u0000", "").trim() || "操作已完成。";
  if (limit < 1 || limit > DISCORD_MESSAGE_LIMIT) throw new Error("Discord 分片长度无效。");
  const chunks: string[] = [];
  let remaining = safe;
  while (remaining.length > limit) {
    const candidate = remaining.slice(0, limit + 1);
    let splitAt = Math.max(candidate.lastIndexOf("\n"), candidate.lastIndexOf(" "));
    if (splitAt < Math.floor(limit / 2)) splitAt = limit;
    chunks.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}
