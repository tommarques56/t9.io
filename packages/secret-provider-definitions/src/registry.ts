import { makeSecretProviderDefinitionRegistry } from "@t9.io/secret-provider-core/shared/definition";
import * as OnePassword from "@t9.io/secret-provider-onepassword/shared/definition";

export const builtInSecretProviderDefinitions = makeSecretProviderDefinitionRegistry([
  OnePassword.definition,
]);
