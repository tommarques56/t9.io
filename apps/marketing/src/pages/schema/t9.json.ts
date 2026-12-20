import type { APIRoute } from "astro";

import { buildT9ProjectFileJsonSchema } from "@t9.io/shared/t9ProjectFile";

export const GET: APIRoute = () =>
  new Response(`${JSON.stringify(buildT9ProjectFileJsonSchema(), null, 2)}\n`, {
    headers: { "Content-Type": "application/json" },
  });
