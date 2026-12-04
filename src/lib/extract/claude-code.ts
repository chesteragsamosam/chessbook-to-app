import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { z } from "zod";
import { EXTRACT_MODEL, type PageResult } from "./page";
import { SYSTEM, textLayerMessage } from "./prompt";
import { PageExtractionSchema } from "./schema";

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? "claude";
const TIMEOUT_MS = Number(process.env.EXTRACT_TIMEOUT_MS ?? 10 * 60_000);
// The CLI's validator doesn't know zod's default draft 2020-12 meta-schema: emit draft-07, drop $schema.
const schemaJson = z.toJSONSchema(PageExtractionSchema, { target: "draft-7" });
delete schemaJson.$schema;
const JSON_SCHEMA = JSON.stringify(schemaJson);

/** Shape of `claude -p --output-format json` (only the fields we use). */
type CliResult = {
  type: "result";
  subtype: string;
  is_error: boolean;
  result?: string;
  structured_output?: unknown;
  total_cost_usd?: number;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  modelUsage?: Record<string, unknown>;
};

/**
 * Extract one page with headless Claude Code, billed to the user's Claude subscription.
 * Claude reads the page image with its Read tool (the only tool it gets) and must answer
 * in the page schema, which the CLI validates via --json-schema.
 */
export async function extractViaClaudeCode(imagePath: string, textLayer: string | null): Promise<PageResult> {
  const prompt =
    `Read the page image at ${resolve(imagePath)} with the Read tool, then transcribe that page.\n\n` +
    textLayerMessage(textLayer);

  const args = [
    "-p",
    "--output-format", "json",
    "--model", EXTRACT_MODEL,
    "--system-prompt", SYSTEM,
    "--json-schema", JSON_SCHEMA,
    "--tools", "Read",
    "--allowedTools", "Read",
    "--no-session-persistence",
    "--disable-slash-commands",
    "--strict-mcp-config",
    // Skip user-level settings (plugins, hooks) so each page is a clean, cheap session.
    "--setting-sources", "project",
  ];

  // Without this, a key in the environment (e.g. from .env.local) makes the CLI bill
  // the API account instead of the subscription.
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;

  const stdout = await run(CLAUDE_BIN, args, prompt, env);

  let out: CliResult;
  try {
    out = JSON.parse(stdout) as CliResult;
  } catch {
    throw new Error(`claude returned non-JSON output: ${stdout.slice(0, 300)}`);
  }
  if (out.is_error || out.subtype !== "success") {
    throw new Error(`claude failed (${out.subtype}): ${String(out.result ?? "").slice(0, 300)}`);
  }

  const raw = out.structured_output ?? (out.result ? JSON.parse(out.result) : undefined);
  const parsed = PageExtractionSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`Output did not match the page schema: ${parsed.error.message.slice(0, 300)}`);

  const u = out.usage ?? {};
  return {
    extraction: parsed.data,
    model: Object.keys(out.modelUsage ?? {})[0] ?? EXTRACT_MODEL,
    inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    outputTokens: u.output_tokens ?? 0,
    costUsd: out.total_cost_usd ?? 0,
  };
}

function run(cmd: string, args: string[], stdin: string, env: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, { env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`claude timed out after ${TIMEOUT_MS / 1000}s`));
    }, TIMEOUT_MS);

    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Could not start "${cmd}": ${e.message}. Is Claude Code installed and on PATH?`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      // With --output-format json, failures still print a JSON result; let the caller read it.
      if (code !== 0 && !stdout.trim()) reject(new Error(`claude exited with ${code}: ${stderr.slice(0, 500)}`));
      else resolvePromise(stdout);
    });
    child.stdin.end(stdin);
  });
}
