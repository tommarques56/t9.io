/**
 * OpenRouter instance settings. Shared by the server driver and the client
 * settings form, so it holds only browser-safe schema code.
 *
 * @module provider-openrouter/settings
 */
import {
  CustomModelSetting,
  makeProviderSettingsSchema,
  secretSetting,
  SettingsSecretValue,
} from "@t9.io/contracts";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

export const OpenRouterSettings = makeProviderSettingsSchema(
  {
    enabled: Schema.Boolean.pipe(
      Schema.withDecodingDefault(Effect.succeed(true)),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
    apiKey: SettingsSecretValue.pipe(
      Schema.withDecodingDefault(Effect.succeed("")),
      secretSetting,
      Schema.annotateKey({
        title: "API key",
        description:
          "OpenRouter API key. Leave empty to use OPENROUTER_API_KEY from the environment.",
        providerSettingsForm: { placeholder: "sk-or-...", clearWhenEmpty: "omit" },
      }),
    ),
    customModels: Schema.Array(CustomModelSetting).pipe(
      Schema.withDecodingDefault(Effect.succeed([])),
      Schema.annotateKey({ providerSettingsForm: { hidden: true } }),
    ),
  },
  { order: ["apiKey"] },
);
export type OpenRouterSettings = typeof OpenRouterSettings.Type;
