import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: `file:${process.env.CHESSBOOK_DATA_DIR ?? "data"}/chessbook.db` },
});
