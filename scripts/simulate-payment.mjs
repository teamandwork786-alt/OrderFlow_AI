// Sends a signed demo payment event to a running API (mock adapter only).
//   npm run payment:simulate -- --fixture valid --order OF-000001
// Options: --amount 1500.00 (otherwise the order total is read from the
// database), --url http://localhost:3000
import pg from "pg";
import { buildRequests, FIXTURES } from "./payment-fixtures.mjs";

function parseArguments(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 2) {
    const key = argv[index];
    if (!key?.startsWith("--")) throw new Error(`Unexpected argument "${key}"`);
    options[key.slice(2)] = argv[index + 1];
  }
  return options;
}

async function orderTotal(orderNumber) {
  const connectionString = process.env.DATABASE_URL_OWNER;
  if (!connectionString) {
    throw new Error(
      "Pass --amount, or set DATABASE_URL_OWNER to read the order total."
    );
  }
  const pool = new pg.Pool({ connectionString });
  try {
    const result = await pool.query(
      "SELECT total_pkr::text AS total FROM orders WHERE order_number = $1",
      [orderNumber]
    );
    const row = result.rows[0];
    if (!row) throw new Error(`Order ${orderNumber} was not found.`);
    return row.total;
  } finally {
    await pool.end();
  }
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const fixture = options.fixture;
  const order = options.order;
  if (
    !fixture ||
    !order ||
    !FIXTURES.includes(fixture) ||
    !/^OF-[0-9]{6,}$/.test(order)
  ) {
    console.error(
      "Usage: npm run payment:simulate -- --fixture <valid|tampered|mismatch|wrong-currency|duplicate> --order <OF-000001> [--amount 1500.00] [--url http://localhost:3000]"
    );
    process.exit(2);
  }
  if (process.env.PAYMENT_ADAPTER !== "mock") {
    console.error("Refusing to run: PAYMENT_ADAPTER is not mock.");
    process.exit(2);
  }
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) {
    console.error("Refusing to run: PAYMENT_WEBHOOK_SECRET is not set.");
    process.exit(2);
  }
  const base =
    options.url ?? `http://localhost:${process.env.API_PORT ?? "3000"}`;
  const total = options.amount ?? (await orderTotal(order));
  let failed = false;
  for (const request of buildRequests(fixture, order, total, secret)) {
    const response = await fetch(`${base}/api/v1/webhooks/payments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Signature": request.signature
      },
      body: request.raw
    });
    const text = await response.text();
    console.log(`expected: ${request.expect}`);
    console.log(`actual:   ${response.status} ${text}`);
    if (response.status >= 500) failed = true;
  }
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
