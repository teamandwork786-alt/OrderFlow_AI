import { mkdir, open, readFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";
import type { MockAccount } from "./accounts.js";
import { isPasswordHash } from "./password.js";

/**
 * Where the mock issuer keeps accounts created on its sign-in page. Preset
 * demo accounts are never stored: they come from the environment each start.
 * OrderFlow itself never stores a password (PRD 1.3); this is the identity
 * provider's own store.
 */
export interface AccountStore {
  /** "file" survives restarts and rebuilds; "memory" is lost on restart. */
  readonly kind: "file" | "memory";
  load(): Promise<MockAccount[]>;
  save(accounts: MockAccount[]): Promise<void>;
}

const StoredAccountSchema = z
  .object({
    subject: z.string().regex(/^customer-[0-9a-f-]{36}$/),
    name: z.string().min(1).max(200),
    email: z.email().max(320),
    password_hash: z.string().refine(isPasswordHash),
    kind: z.literal("customer"),
    created_at: z.iso.datetime()
  })
  .strict();

const StoreFileSchema = z
  .object({
    version: z.literal(1),
    accounts: z.array(StoredAccountSchema)
  })
  .strict();

export class AccountStoreError extends Error {
  override readonly name = "AccountStoreError";
}

export function memoryAccountStore(): AccountStore {
  return {
    kind: "memory",
    load: async () => [],
    save: async () => undefined
  };
}

export function fileAccountStore(path: string): AccountStore {
  // Writes are chained so two quick registrations never interleave.
  let queue: Promise<void> = Promise.resolve();
  return {
    kind: "file",
    async load() {
      let text: string;
      try {
        text = await readFile(path, "utf8");
      } catch (error) {
        if (isMissingFile(error)) return [];
        throw new AccountStoreError(
          "The mock OIDC account store could not be read; it was not changed."
        );
      }
      let parsed: z.infer<typeof StoreFileSchema>;
      try {
        parsed = StoreFileSchema.parse(JSON.parse(text));
      } catch {
        // Never start over an unreadable file: that would lose every account.
        throw new AccountStoreError(
          "The mock OIDC account store is not valid; it was not changed. Fix or move the file named by MOCK_OIDC_ACCOUNT_STORE."
        );
      }
      return parsed.accounts.map((account) => ({
        subject: account.subject,
        name: account.name,
        email: account.email,
        passwordHash: account.password_hash,
        kind: account.kind,
        preset: false,
        createdAt: account.created_at
      }));
    },
    save(accounts) {
      const next = queue.then(() => writeAtomically(path, accounts));
      queue = next.catch(() => undefined);
      return next;
    }
  };
}

async function writeAtomically(
  path: string,
  accounts: MockAccount[]
): Promise<void> {
  const body: z.infer<typeof StoreFileSchema> = {
    version: 1,
    accounts: accounts
      .filter((account) => !account.preset && account.kind === "customer")
      .map((account) => ({
        subject: account.subject,
        name: account.name,
        email: account.email,
        password_hash: account.passwordHash,
        kind: "customer" as const,
        created_at: account.createdAt ?? new Date().toISOString()
      }))
  };
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  const temporary = `${path}.${process.pid}.tmp`;
  const handle = await open(temporary, "w", 0o600);
  try {
    await handle.writeFile(`${JSON.stringify(body, null, 2)}\n`, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
  await rename(temporary, path);
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
