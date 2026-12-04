// Copies the Stockfish build into public/engine so hosts serve it as static files. Serverless
// bundles don't reliably keep node_modules files, and static assets win over the /engine/[file] route.
import { cpSync, mkdirSync } from "node:fs";

const files = ["stockfish-19-lite-single.js", "stockfish-19-lite-single.wasm"];
mkdirSync("public/engine", { recursive: true });
for (const f of files) cpSync(`node_modules/stockfish/bin/${f}`, `public/engine/${f}`);
console.log("Copied Stockfish into public/engine");
