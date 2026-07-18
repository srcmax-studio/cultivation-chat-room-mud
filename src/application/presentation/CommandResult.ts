export type CommandResultType = "success" | "error" | "info" | "scene";

export interface CommandResult {
  type: CommandResultType;
  title?: string;
  lines: string[];
  prompt?: string;
  disconnect?: boolean;
  view?: string;
  data?: unknown;
}

export function info(...lines: string[]): CommandResult {
  return { type: "info", lines };
}

export function success(...lines: string[]): CommandResult {
  return { type: "success", lines };
}

export function failure(...lines: string[]): CommandResult {
  return { type: "error", lines };
}
