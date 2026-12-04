import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { EXTRACT_MODEL, type PageResult } from "./page";
import { SYSTEM, textLayerMessage } from "./prompt";
import { PageExtractionSchema } from "./schema";

/** USD per million tokens, for the eval's cost column. Update if pricing changes. */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
};

let client: Anthropic | undefined;

export async function extractViaApi(imagePath: string, textLayer: string | null): Promise<PageResult> {
  client ??= new Anthropic();
  const content: Anthropic.Beta.BetaContentBlockParam[] = [
    { type: "image", source: { type: "base64", media_type: "image/png", data: readFileSync(imagePath).toString("base64") } },
    { type: "text", text: textLayerMessage(textLayer) },
  ];

  const response = await client.beta.messages.parse({
    model: EXTRACT_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(PageExtractionSchema) },
    system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error(`Model declined the page (${response.stop_details?.category ?? "no category"})`);
  }
  if (response.stop_reason === "max_tokens") throw new Error("Output hit max_tokens; page too dense");
  if (!response.parsed_output) throw new Error("Model output did not match the page schema");

  const u = response.usage;
  const price = PRICES[response.model] ?? PRICES[EXTRACT_MODEL];
  const costUsd = price
    ? ((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25) * price.input +
        (u.cache_read_input_tokens ?? 0) * price.cacheRead +
        u.output_tokens * price.output) /
      1e6
    : 0;

  return {
    extraction: response.parsed_output,
    model: response.model,
    inputTokens: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens,
    costUsd,
  };
}
