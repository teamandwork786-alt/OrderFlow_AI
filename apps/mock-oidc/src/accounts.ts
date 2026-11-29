import { z } from "zod";

export type Portal = "customer" | "staff";

export interface MockAccount {
  subject: string;
  name: string;
  email: string;
  /** scrypt hash (see password.ts); a plain password is never kept. */
  passwordHash: string;
  kind: "customer" | "staff";
  /** Seeded demo account, as opposed to one created through the sign-in page. */
  preset: boolean;
  /** When a created account was registered (ISO 8601); presets have none. */
  createdAt?: string;
}

/** Missing or unknown values mean the customer portal. */
export function parsePortal(value: unknown): Portal {
  return value === "staff" ? "staff" : "customer";
}

/**
 * Accounts a portal may authenticate.
 * Customer portal: customer accounts only. Staff portal: staff accounts plus
 * the seeded customers, so the access-denial path can be checked.
 */
export function accountsForPortal(
  accounts: Iterable<MockAccount>,
  portal: Portal
): MockAccount[] {
  return [...accounts].filter((account) =>
    portal === "customer"
      ? account.kind === "customer"
      : account.kind === "staff" || account.preset
  );
}

export const CreateAccountSchema = z.object({
  name: z.string().trim().min(1).max(200),
  email: z
    .string()
    .trim()
    .pipe(z.email().max(320))
    .transform((email) => email.toLowerCase()),
  password: z.string().min(6).max(200)
});

export function hasAccountConflict(
  accounts: Iterable<MockAccount>,
  name: string,
  email: string
): boolean {
  const normalizedName = name.trim().toLowerCase();
  const normalizedEmail = email.trim().toLowerCase();
  return [...accounts].some(
    (account) =>
      account.name.trim().toLowerCase() === normalizedName ||
      account.email.trim().toLowerCase() === normalizedEmail
  );
}

/**
 * Adds a customer account created on the sign-in page. The password is hashed
 * by the caller first, so the conflict check and the insert run without an
 * await between them and two submissions cannot both take one email.
 */
export function registerCustomerAccount(
  accounts: Map<string, MockAccount>,
  subject: string,
  details: { name: string; email: string },
  passwordHash: string,
  createdAt: Date = new Date()
): MockAccount | undefined {
  if (hasAccountConflict(accounts.values(), details.name, details.email)) {
    return undefined;
  }
  const account: MockAccount = {
    subject,
    name: details.name,
    email: details.email,
    passwordHash,
    kind: "customer",
    preset: false,
    createdAt: createdAt.toISOString()
  };
  accounts.set(account.subject, account);
  return account;
}

export function accountForEmail(
  accounts: Iterable<MockAccount>,
  email: string | undefined,
  portal: Portal
): MockAccount | undefined {
  const normalizedEmail = email?.trim().toLowerCase();
  if (!normalizedEmail) return undefined;
  return accountsForPortal(accounts, portal).find(
    (account) => account.email.toLowerCase() === normalizedEmail
  );
}

export function providerAccountForLoginHint(
  accounts: Iterable<MockAccount>,
  portal: Portal,
  loginHint: unknown
): MockAccount | undefined {
  if (portal !== "customer") return undefined;
  const subject =
    loginHint === "google"
      ? "google-customer"
      : loginHint === "apple"
        ? "apple-customer"
        : undefined;
  return subject
    ? [...accounts].find((account) => account.subject === subject)
    : undefined;
}

/** Seeded demo accounts. They all use the hash of MOCK_OIDC_DEMO_PASSWORD. */
export function createPresetAccounts(
  ownerSubject: string,
  demoPasswordHash: string
): Map<string, MockAccount> {
  const presets: MockAccount[] = [
    {
      subject: ownerSubject,
      name: "OrderFlow Owner",
      email: "owner@example.com",
      passwordHash: demoPasswordHash,
      kind: "staff",
      preset: true
    },
    {
      subject: "demo-admin",
      name: "OrderFlow Admin",
      email: "admin@example.com",
      passwordHash: demoPasswordHash,
      kind: "staff",
      preset: true
    },
    {
      subject: "demo-staff-picker-packer",
      name: "Picker Packer",
      email: "picker@example.com",
      passwordHash: demoPasswordHash,
      kind: "staff",
      preset: true
    },
    {
      subject: "demo-staff-inspector",
      name: "Inspector",
      email: "inspector@example.com",
      passwordHash: demoPasswordHash,
      kind: "staff",
      preset: true
    },
    {
      subject: "demo-staff-full",
      name: "Full Staff",
      email: "staff@example.com",
      passwordHash: demoPasswordHash,
      kind: "staff",
      preset: true
    },
    {
      subject: "demo-customer-a",
      name: "Customer A",
      email: "customer-a@example.com",
      passwordHash: demoPasswordHash,
      kind: "customer",
      preset: true
    },
    {
      subject: "demo-customer-b",
      name: "Customer B",
      email: "customer-b@example.com",
      passwordHash: demoPasswordHash,
      kind: "customer",
      preset: true
    },
    {
      subject: "google-customer",
      name: "Google Customer",
      email: "google.customer@example.com",
      passwordHash: demoPasswordHash,
      kind: "customer",
      preset: true
    },
    {
      subject: "apple-customer",
      name: "Apple Customer",
      email: "apple.customer@example.com",
      passwordHash: demoPasswordHash,
      kind: "customer",
      preset: true
    }
  ];
  return new Map(presets.map((account) => [account.subject, account]));
}
