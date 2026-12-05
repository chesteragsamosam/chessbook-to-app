/**
 * Password hashing with scrypt from node:crypto, which Node (Vercel) and workerd (Cloudflare) both
 * implement natively. Each hash stores its own parameters, so they can be raised later.
 */
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/** OWASP's scrypt setting for 16 MiB of memory: N=2^14, r=8, p=5. */
const PARAMS = { N: 2 ** 14, r: 8, p: 5 };
const KEY_BYTES = 32;
const MAX_MEMORY = 64 * 1024 * 1024;

export const PASSWORD_MIN = 8;
/** Long enough for any passphrase, short enough that hashing it can't be used to tie up the server. */
export const PASSWORD_MAX = 200;

function derive(password: string, salt: Buffer, N: number, r: number, p: number, bytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, bytes, { N, r, p, maxmem: MAX_MEMORY }, (err, key) => (err ? reject(err) : resolve(key))),
  );
}

/** `scrypt$N$r$p$salt$hash`, salt and hash in base64url. */
export async function hashPassword(password: string, params = PARAMS): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, params.N, params.r, params.p, KEY_BYTES);
  return ["scrypt", params.N, params.r, params.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, n, r, p, salt, hash] = stored.split("$");
  const [N, R, P] = [Number(n), Number(r), Number(p)];
  if (alg !== "scrypt" || !salt || !hash || ![N, R, P].every((x) => Number.isSafeInteger(x) && x > 0)) return false;
  const expected = Buffer.from(hash, "base64url");
  if (!expected.length) return false;
  const key = await derive(password, Buffer.from(salt, "base64url"), N, R, P, expected.length);
  return timingSafeEqual(key, expected);
}

let dummy: Promise<string> | undefined;

/** A hash to check against when an email has no account, so that answer takes as long as a real one. */
export function dummyHash(): Promise<string> {
  return (dummy ??= hashPassword("no account has this password"));
}
