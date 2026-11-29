import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Password hashes kept by the mock issuer only (OrderFlow never sees a
 * password). Format: `scrypt$<N>$<r>$<p>$<salt>$<hash>`, base64url parts.
 */
const COST = 16384;
const BLOCK_SIZE = 8;
const PARALLELISM = 1;
const KEY_LENGTH = 32;

function derive(
  password: string,
  salt: Buffer,
  cost: number,
  blockSize: number,
  parallelism: number
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      KEY_LENGTH,
      { N: cost, r: blockSize, p: parallelism, maxmem: 64 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key))
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST, BLOCK_SIZE, PARALLELISM);
  return [
    "scrypt",
    COST,
    BLOCK_SIZE,
    PARALLELISM,
    salt.toString("base64url"),
    key.toString("base64url")
  ].join("$");
}

const HASH_PATTERN =
  /^scrypt\$(\d{4,7})\$(\d{1,2})\$(\d{1,2})\$([A-Za-z0-9_-]{16,64})\$([A-Za-z0-9_-]{32,128})$/;

export function isPasswordHash(value: string): boolean {
  return HASH_PATTERN.test(value);
}

/** Constant-time check of a supplied password against a stored hash. */
export async function verifyPassword(
  supplied: string | undefined,
  stored: string
): Promise<boolean> {
  if (typeof supplied !== "string") return false;
  const match = HASH_PATTERN.exec(stored);
  if (!match) return false;
  const [, cost, blockSize, parallelism, salt, hash] = match;
  const expected = Buffer.from(hash ?? "", "base64url");
  const actual = await derive(
    supplied,
    Buffer.from(salt ?? "", "base64url"),
    Number(cost),
    Number(blockSize),
    Number(parallelism)
  );
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
