import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

export const DATA_DIR = process.env.CHESSBOOK_DATA_DIR ?? "data";

// Deployed (Vercel, Cloudflare): the hosts have no persistent disk, so the data lives in Turso.
// Locally, with no TURSO_DATABASE_URL, it stays in a file under DATA_DIR.
const remoteUrl = process.env.TURSO_DATABASE_URL;
if (!remoteUrl) mkdirSync(DATA_DIR, { recursive: true });

// libsql:// opens a WebSocket that the module-level client would share across requests; Workers
// forbid that ("promise created by a request that has since ended"). https:// is a plain fetch per query.
const client = createClient(
  remoteUrl
    ? { url: remoteUrl.replace(/^libsql:/, "https:"), authToken: process.env.TURSO_AUTH_TOKEN }
    : { url: `file:${DATA_DIR}/chessbook.db` },
);

export const db = drizzle(client, { schema });
export { schema };
