import * as Exit from "effect/Exit";
import * as Schema from "effect/Schema";

import { T9ProjectFile, T9_PROJECT_FILE_SCHEMA_URL } from "@t9.io/contracts";

import { fromLenientJson } from "./schemaJson.ts";

export const T9ProjectFileFromJson = fromLenientJson(T9ProjectFile);

const decodeT9ProjectFile = Schema.decodeExit(T9ProjectFileFromJson);

export function parseT9ProjectFile(contents: string): T9ProjectFile | null {
  const decoded = decodeT9ProjectFile(contents);
  return Exit.isSuccess(decoded) ? decoded.value : null;
}

export function buildT9ProjectFileJsonSchema(): Record<string, unknown> {
  const document = Schema.toJsonSchemaDocument(T9ProjectFile, { onExcessProperty: "error" });
  const jsonSchema: Record<string, unknown> = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: T9_PROJECT_FILE_SCHEMA_URL,
    ...document.schema,
  };
  if (document.definitions && Object.keys(document.definitions).length > 0) {
    jsonSchema.$defs = document.definitions;
  }
  return jsonSchema;
}
