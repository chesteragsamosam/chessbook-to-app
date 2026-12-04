import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

export const DATA_DIR = process.env.CHESSBOOK_DATA_DIR ?? "data";

// Deployed (Vercel, Cloudflare): the hosts have no persistent disk, so the data lives in Turso.
// Locally, with no TURSO_DATABASE_URL, it stays in a file under DATA_DIR.
const remoteUrl = process.env.TURSO_DATABASE_URL;
if (!remoteUrl) mkdirSync(DATA_DIR, { recursive: true });

const client = createClient(
  remoteUrl
    ? { url: remoteUrl, authToken: process.env.TURSO_AUTH_TOKEN }
    : { url: `file:${DATA_DIR}/chessbook.db` },
);

export const db = drizzle(client, { schema });
export { schema };
