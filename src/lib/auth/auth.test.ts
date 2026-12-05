import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwner, normalizeEmail, parseOwner, safeNext, type Identity } from "./identity";
import { OAuthError, authorizeUrl, codeChallenge, googleClaims, googleIdentity, oauthConfig } from "./oauth";
import { hashPassword, verifyPassword } from "./password";

test("passwords verify, wrong ones and damaged hashes don't", async () => {
  const hash = await hashPassword("correct horse battery staple");
  assert.match(hash, /^scrypt\$16384\$8\$5\$[\w-]+\$[\w-]+$/);
  assert.equal(await verifyPassword("correct horse battery staple", hash), true);
  assert.equal(await verifyPassword("correct horse battery stapl", hash), false);
  assert.equal(await verifyPassword("correct horse battery staple", hash.replace(/\$[\w-]+$/, "$AAAA")), false);
  assert.equal(await verifyPassword("x", "bcrypt$whatever"), false);
  assert.equal(await verifyPassword("x", ""), false);
});

test("each hash keeps its own parameters, and salts differ", async () => {
  const light = await hashPassword("pw", { N: 1024, r: 8, p: 1 });
  assert.ok(light.startsWith("scrypt$1024$8$1$"));
  assert.equal(await verifyPassword("pw", light), true);
  assert.notEqual(await hashPassword("pw", { N: 1024, r: 8, p: 1 }), light);
});

test("passwords are compared after Unicode normalisation", async () => {
  const hash = await hashPassword("café", { N: 1024, r: 8, p: 1 });
  assert.equal(await verifyPassword("café", hash), true);
});

test("safeNext keeps paths on this site and nothing else", () => {
  assert.equal(safeNext("/rep/3?at=x#m"), "/rep/3?at=x#m");
  assert.equal(safeNext("/endgames/train?e=lucena"), "/endgames/train?e=lucena");
  for (const bad of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "evil", "", null, undefined, "javascript:alert(1)"]) {
    assert.equal(safeNext(bad), "/", String(bad));
  }
  assert.equal(safeNext("//evil.com", "/settings"), "/settings");
});

test("emails are normalised", () => {
  assert.equal(normalizeEmail("  Me@Example.COM "), "me@example.com");
});

const lichess = (subject: string): Identity => ({ provider: "lichess", subject, label: subject, name: subject });

test("the owner is a Lichess username or a verified Google email", () => {
  assert.deepEqual(parseOwner("lichess:DrNykterstein"), { provider: "lichess", id: "drnykterstein" });
  assert.deepEqual(parseOwner(" google:Me@Example.com "), { provider: "google", id: "me@example.com" });
  assert.equal(parseOwner("me@example.com"), null);
  assert.equal(parseOwner("password:me@example.com"), null);
  assert.equal(parseOwner(undefined), null);

  const owner = parseOwner("lichess:DrNykterstein");
  assert.equal(isOwner(owner, lichess("drnykterstein")), true);
  assert.equal(isOwner(owner, lichess("someoneelse")), false);
  assert.equal(isOwner(null, lichess("drnykterstein")), false);

  const g = parseOwner("google:me@example.com");
  const google = (verifiedEmail?: string): Identity => ({ provider: "google", subject: "123", label: "me@example.com", name: "Me", verifiedEmail });
  assert.equal(isOwner(g, google("me@example.com")), true);
  assert.equal(isOwner(g, google(undefined)), false, "an unverified email is not enough");
  assert.equal(isOwner(g, lichess("me@example.com")), false);
});

test("PKCE challenge matches RFC 7636's example", () => {
  assert.equal(codeChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("Google is only set up with both a client id and a secret; Lichess always is", () => {
  assert.equal(oauthConfig("google", {}), null);
  assert.equal(oauthConfig("google", { GOOGLE_CLIENT_ID: "id" }), null);
  assert.deepEqual(oauthConfig("google", { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "s" }), { clientId: "id", clientSecret: "s" });
  assert.deepEqual(oauthConfig("lichess", {}), { clientId: "caissa" });
});

test("authorize URLs carry state and the S256 challenge", () => {
  const flow = { redirectUri: "http://localhost:3000/auth/lichess/callback", state: "st", verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk" };
  const l = new URL(authorizeUrl("lichess", { clientId: "caissa" }, flow));
  assert.equal(l.origin + l.pathname, "https://lichess.org/oauth");
  assert.equal(l.searchParams.get("state"), "st");
  assert.equal(l.searchParams.get("code_challenge"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.equal(l.searchParams.get("code_challenge_method"), "S256");
  assert.equal(l.searchParams.get("redirect_uri"), flow.redirectUri);
  assert.equal(l.searchParams.get("scope"), null);
  const g = new URL(authorizeUrl("google", { clientId: "gid", clientSecret: "s" }, flow));
  assert.equal(g.hostname, "accounts.google.com");
  assert.equal(g.searchParams.get("scope"), "openid email profile");
  assert.equal(g.searchParams.get("client_secret"), null, "the secret never goes to the browser");
});

const jwt = (claims: object) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
const NOW = 1_800_000_000_000;
const good = { iss: "https://accounts.google.com", aud: "gid", sub: "42", exp: NOW / 1000 + 600, email: "Me@Example.com", email_verified: true, name: "Me" };

test("Google ID tokens are checked for audience, issuer and expiry", () => {
  assert.equal(googleClaims(jwt(good), "gid", NOW).sub, "42");
  assert.throws(() => googleClaims(jwt({ ...good, aud: "other" }), "gid", NOW), OAuthError);
  assert.throws(() => googleClaims(jwt({ ...good, iss: "https://evil.com" }), "gid", NOW), OAuthError);
  assert.throws(() => googleClaims(jwt({ ...good, exp: NOW / 1000 - 1 }), "gid", NOW), OAuthError);
  assert.throws(() => googleClaims(jwt({ ...good, sub: "" }), "gid", NOW), OAuthError);
  assert.throws(() => googleClaims("not-a-token", "gid", NOW), OAuthError);
});

test("a Google identity only carries a verified email", () => {
  assert.deepEqual(googleIdentity(googleClaims(jwt(good), "gid", NOW)), {
    provider: "google", subject: "42", label: "me@example.com", name: "Me", verifiedEmail: "me@example.com",
  });
  assert.equal(googleIdentity(googleClaims(jwt({ ...good, email_verified: false }), "gid", NOW)).verifiedEmail, undefined);
  assert.equal(googleIdentity({ sub: "1", email: "ann@x.org" }).name, "ann");
});
