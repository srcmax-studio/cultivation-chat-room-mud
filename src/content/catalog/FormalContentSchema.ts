import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  Ajv2020,
  type AnySchema,
  type ErrorObject,
  type ValidateFunction,
} from "ajv/dist/2020.js";
import { ContentValidationError } from "./ContentValidationError.js";

const compiledValidators = new Map<string, ValidateFunction>();

export interface FormalSchemaProblem {
  path: string;
  keyword: string;
  message: string;
}

export interface FormalSchemaReport {
  valid: boolean;
  schemaFile: string;
  problems: FormalSchemaProblem[];
}

function describe(error: ErrorObject): FormalSchemaProblem {
  const missing = error.keyword === "required"
    ? String((error.params as { missingProperty?: string }).missingProperty ?? "")
    : "";
  const path = `${error.instancePath || "/"}${missing ? `/${missing}` : ""}`;
  return {
    path,
    keyword: error.keyword,
    message: error.message ?? "不符合 Schema v2。",
  };
}

/** 使用正式 draft-2020-12 Schema 校验 Schema v2 内容包。 */
export class FormalContentSchema {
  private validator: ValidateFunction | undefined;
  readonly schemaFile: string;

  constructor(schemaFile = process.env.CONTENT_SCHEMA_V2 ?? "content/schema/content-pack-v2.schema.json") {
    this.schemaFile = resolve(schemaFile);
  }

  validate(raw: unknown): FormalSchemaReport {
    const validator = this.validator ??= this.compile();
    const valid = validator(raw);
    return {
      valid: Boolean(valid),
      schemaFile: this.schemaFile,
      problems: valid ? [] : (validator.errors ?? []).map(describe),
    };
  }

  assert(raw: unknown): void {
    const report = this.validate(raw);
    if (report.valid) return;
    throw new ContentValidationError(report.problems.map(problem =>
      `Schema v2 ${problem.path}：${problem.message}`,
    ));
  }

  private compile(): ValidateFunction {
    const cached = compiledValidators.get(this.schemaFile);
    if (cached) return cached;
    let schema: unknown;
    try {
      schema = JSON.parse(readFileSync(this.schemaFile, "utf8")) as unknown;
    } catch (error) {
      throw new ContentValidationError([
        `无法读取正式 Schema v2：${error instanceof Error ? error.message : String(error)}`,
      ]);
    }
    const validator = new Ajv2020({ allErrors: true, strict: false }).compile(schema as AnySchema);
    compiledValidators.set(this.schemaFile, validator);
    return validator;
  }
}
