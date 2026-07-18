import { createHash } from "node:crypto";

export function deterministicSeed(...parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("\u0000")).digest("hex");
}

export function deterministicUInt32(seed: string, sample: string | number): number {
  return createHash("sha256")
    .update(`${seed}:${sample}`)
    .digest()
    .readUInt32BE(0);
}

export function deterministicBps(seed: string, sample: string | number): number {
  return deterministicUInt32(seed, sample) % 10_000;
}

export function deterministicInteger(
  seed: string,
  sample: string | number,
  minimum: number,
  maximum: number,
): number {
  if (!Number.isSafeInteger(minimum) || !Number.isSafeInteger(maximum) || maximum < minimum) {
    throw new RangeError("确定性整数范围无效。");
  }
  return minimum + deterministicUInt32(seed, sample) % (maximum - minimum + 1);
}
