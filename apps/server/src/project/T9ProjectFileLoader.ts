import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import { T9_PROJECT_FILE_NAME, type T9ProjectFile } from "@t9.io/contracts";
import { T9ProjectFileFromJson } from "@t9.io/shared/t9ProjectFile";

const decodeT9ProjectFileJson = Schema.decodeEffect(T9ProjectFileFromJson);

export class T9ProjectFileLoadError extends Schema.TaggedError<T9ProjectFileLoadError>()(
  "T9ProjectFileLoadError",
  {
    operation: Schema.Literals(["read", "decode"]),
    workspaceRoot: Schema.String,
    filePath: Schema.String,
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `Failed to ${this.operation} ${T9_PROJECT_FILE_NAME} at ${this.filePath}.`;
  }
}

export class T9ProjectFileLoader extends Context.Service<
  T9ProjectFileLoader,
  {
    /** Never fails; missing/unreadable/invalid files return none, with warnings for invalid files. */
    readonly load: (workspaceRoot: string) => Effect.Effect<Option.Option<T9ProjectFile>>;
  }
>()("t9/project/T9ProjectFileLoader") {}

const logT9ProjectFileLoadError = (error: T9ProjectFileLoadError) =>
  Effect.logWarning(error).pipe(
    Effect.annotateLogs({
      operation: error.operation,
      workspaceRoot: error.workspaceRoot,
      filePath: error.filePath,
      errorTag: error._tag,
    }),
  );

/** @public */
export const make = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const load: T9ProjectFileLoader["Service"]["load"] = Effect.fn("T9ProjectFileLoader.load")(
    function* (workspaceRoot) {
      const filePath = path.join(workspaceRoot, T9_PROJECT_FILE_NAME);
      const raw = yield* fileSystem.readFileString(filePath).pipe(
        Effect.asSome,
        Effect.catchTags({
          PlatformError: (error) =>
            error.reason._tag === "NotFound"
              ? Effect.succeed(Option.none<string>())
              : logT9ProjectFileLoadError(
                  new T9ProjectFileLoadError({
                    operation: "read",
                    workspaceRoot,
                    filePath,
                    cause: error,
                  }),
                ).pipe(Effect.as(Option.none<string>())),
        }),
      );
      if (Option.isNone(raw)) {
        return Option.none<T9ProjectFile>();
      }
      return yield* decodeT9ProjectFileJson(raw.value).pipe(
        Effect.asSome,
        Effect.catchTags({
          SchemaError: (error) =>
            logT9ProjectFileLoadError(
              new T9ProjectFileLoadError({
                operation: "decode",
                workspaceRoot,
                filePath,
                cause: error,
              }),
            ).pipe(Effect.as(Option.none<T9ProjectFile>())),
        }),
      );
    },
  );

  return T9ProjectFileLoader.of({ load });
});

export const layer = Layer.effect(T9ProjectFileLoader, make);
