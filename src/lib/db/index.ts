import { mkdirSync } from "node:fs";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

export const DATA_DIR = process.env.CHESSBOOK_DATA_DIR ?? "data";
mkdirSync(DATA_DIR, { recursive: true });

const client = createClient({ url: `file:${DATA_DIR}/chessbook.db` });

export const db = drizzle(client, { schema });
export { schema };
