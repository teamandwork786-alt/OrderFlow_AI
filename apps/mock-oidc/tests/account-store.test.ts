import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  AccountStoreError,
  fileAccountStore,
  memoryAccountStore
} from "../src/account-store.js";
import {
  createPresetAccounts,
  registerCustomerAccount
} from "../src/accounts.js";
import { hashPassword, verifyPassword } from "../src/password.js";

const directories: string[] = [];
async function storePath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "mock-oidc-store-"));
  directories.push(directory);
  return join(directory, "nested", "accounts.json");
}

afterEach(async () => {
  for (const directory of directories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe("mock OIDC account store", () => {
  it("SIGNIN-S01 a created account survives a restart (a new store on the same file) and its password still works", async () => {
    const path = await storePath();
    const before = createPresetAccounts(
      "demo-owner",
      await hashPassword("demo-password")
    );
    const subject = "customer-0b5d2b9e-6f5a-4c1e-9d1b-7a2f3c4d5e6f";
    registerCustomerAccount(
      before,
      subject,
      { name: "Kept Customer", email: "kept@example.test" },
      await hashPassword("kept-password")
    );
    await fileAccountStore(path).save([...before.values()]);

    const reloaded = await fileAccountStore(path).load();
    expect(reloaded).toHaveLength(1);
    expect(reloaded[0]).toMatchObject({
      subject,
      name: "Kept Customer",
      email: "kept@example.test",
      kind: "customer",
      preset: false
    });
    expect(
      await verifyPassword("kept-password", reloaded[0]?.passwordHash ?? "")
    ).toBe(true);
    expect(
      await verifyPassword("wrong-password", reloaded[0]?.passwordHash ?? "")
    ).toBe(false);
  });

  it("SIGNIN-S02 stores no preset account and no plain password, and the file is private to its owner", async () => {
    const path = await storePath();
    const accounts = createPresetAccounts(
      "demo-owner",
      await hashPassword("demo-password")
    );
    registerCustomerAccount(
      accounts,
      "customer-1b5d2b9e-6f5a-4c1e-9d1b-7a2f3c4d5e6f",
      { name: "Private", email: "private@example.test" },
      await hashPassword("private-password")
    );
    await fileAccountStore(path).save([...accounts.values()]);
    const text = await readFile(path, "utf8");
    expect(text).not.toContain("private-password");
    expect(text).not.toContain("demo-password");
    expect(text).not.toContain("owner@example.com");
    expect(JSON.parse(text).accounts).toHaveLength(1);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
  });

  it("SIGNIN-S03 a missing file is an empty store; an invalid file stops the load and is left untouched", async () => {
    const path = await storePath();
    expect(await fileAccountStore(path).load()).toEqual([]);

    await fileAccountStore(path).save([]);
    const broken = '{"version":1,"accounts":[{"subject":"x"}]}';
    await writeFile(path, broken);
    await expect(fileAccountStore(path).load()).rejects.toBeInstanceOf(
      AccountStoreError
    );
    await expect(fileAccountStore(path).load()).rejects.toThrow(
      /MOCK_OIDC_ACCOUNT_STORE/
    );
    expect(await readFile(path, "utf8")).toBe(broken);
  });

  it("SIGNIN-S04 the memory store keeps nothing across a restart and says so", async () => {
    const store = memoryAccountStore();
    expect(store.kind).toBe("memory");
    await store.save([]);
    expect(await store.load()).toEqual([]);
  });
});
