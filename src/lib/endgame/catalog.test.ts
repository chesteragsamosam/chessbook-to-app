import assert from "node:assert/strict";
import { test } from "node:test";
import { CATALOG, GROUPS, catalogEntry, nextEntry } from "./catalog";
import { checkSetup } from "./setup";
import { inTablebase } from "./tablebase";

test("every built-in endgame is a legal tablebase position", () => {
  const slugs = new Set<string>();
  for (const e of CATALOG) {
    assert.ok(!slugs.has(e.slug), `duplicate slug ${e.slug}`);
    slugs.add(e.slug);
    const check = checkSetup(e.fen);
    assert.ok(check.ok, `${e.slug}: ${check.ok ? "" : check.error}`);
    assert.equal(check.ok && check.fen, e.fen, `${e.slug} FEN should already be normalised`);
    assert.ok(inTablebase(e.fen), `${e.slug} has more than 7 pieces`);
    assert.ok(GROUPS.includes(e.group));
  }
});

test("catalog lookups", () => {
  assert.equal(catalogEntry("lucena")?.name, "Lucena position");
  assert.equal(catalogEntry("nope"), undefined);
  assert.equal(nextEntry("queen-mate")?.slug, "rook-mate");
  assert.equal(nextEntry(CATALOG[CATALOG.length - 1].slug), undefined);
});
