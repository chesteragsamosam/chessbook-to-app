import type { PageExtraction } from "./schema";

/**
 * Model used for page extraction. Defaults to Claude Opus 5.5; set EXTRACT_MODEL
 * (e.g. claude-sonnet-5-5) to trade accuracy for cost once the eval shows it holds up.
 */
export const EXTRACT_MODEL = process.env.EXTRACT_MODEL ?? "claude-opus-5-5";

/**
 * How pages reach the model:
 * - "claude-code" (default): headless `claude -p`, billed to your Claude subscription
 * - "api": the Anthropic API with ANTHROPIC_API_KEY, billed per token
 */
export const EXTRACT_BACKEND = (process.env.EXTRACT_BACKEND ?? "claude-code") as "claude-code" | "api";

export type PageResult = {
  extraction: PageExtraction;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** API: actual cost. Claude Code: the CLI's notional cost (subscription usage, not billed). */
  costUsd: number;
};

export async function extractPage(imagePath: string, textLayer: string | null): Promise<PageResult> {
  if (EXTRACT_BACKEND === "api") {
    const { extractViaApi } = await import("./api");
    return extractViaApi(imagePath, textLayer);
  }
  if (EXTRACT_BACKEND === "claude-code") {
    const { extractViaClaudeCode } = await import("./claude-code");
    return extractViaClaudeCode(imagePath, textLayer);
  }
  throw new Error(`Unknown EXTRACT_BACKEND "${EXTRACT_BACKEND}" (use "claude-code" or "api")`);
}
