import type { Prisma } from "@prisma/client";
import type { EmailOutboxItem } from "@orderflow/shared";
import { config } from "../../config.js";
import { prisma } from "../../db/prisma.js";
import { createEmailAdapter } from "../../integrations/email/index.js";
import { logger } from "../../observability/logger.js";
import { createAuditEvent } from "../audit/index.js";

/**
 * The confirmation email (PRD FR-01, architecture 10.13). The body holds the
 * order number, the tracking link and the recipient name only: never an
 * address, phone, note or price.
 */
const adapter = createEmailAdapter(config.EMAIL_ADAPTER);

export interface ConfirmationInput {
  orderId: string;
  orderNumber: string;
  publicToken: string;
  recipientName: string;
  recipientEmail: string;
}

export interface StoredConfirmation {
  outboxId: string;
  orderId: string;
  orderNumber: string;
}

export function trackingLink(orderNumber: string, token: string): string {
  const base = (config.PUBLIC_BASE_URL ?? config.WEB_ORIGIN).replace(
    /\/+$/,
    ""
  );
  const query = new URLSearchParams({ order: orderNumber, token });
  return `${base}/track?${query.toString()}`;
}

function plainName(name: string): string {
  // Control characters would let a name break lines in a plain-text email.
  return Array.from(name, (character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127 ? " " : character;
  })
    .join("")
    .replace(/ +/g, " ")
    .trim();
}

export function renderConfirmationEmail(input: {
  orderNumber: string;
  publicToken: string;
  recipientName: string;
}): { subject: string; bodyText: string } {
  return {
    subject: `Your OrderFlow order ${input.orderNumber} is confirmed`,
    bodyText: [
      `Hello ${plainName(input.recipientName)},`,
      "",
      `Thank you for your order. Your order number is ${input.orderNumber}.`,
      "You can follow its status here:",
      trackingLink(input.orderNumber, input.publicToken),
      "",
      "This link shows status only. Keep it private: anyone who has it can see the status of this order.",
      "",
      "OrderFlow"
    ].join("\n")
  };
}

/**
 * The single insert site for email_outbox (AGENTS 5.16). It must be called
 * inside the order transaction so the email and the order commit together.
 */
export async function storeConfirmationEmail(
  transaction: Prisma.TransactionClient,
  input: ConfirmationInput
): Promise<StoredConfirmation> {
  const { subject, bodyText } = renderConfirmationEmail(input);
  const row = await transaction.emailOutbox.create({
    data: {
      orderId: input.orderId,
      toAddress: input.recipientEmail,
      subject,
      bodyText,
      status: "STORED"
    },
    select: { id: true }
  });
  return {
    outboxId: row.id,
    orderId: input.orderId,
    orderNumber: input.orderNumber
  };
}

/**
 * Runs after the order commits. A failure marks the row FAILED, is audited
 * without any address, and never reaches the caller (no retry in Phase 1).
 */
export async function deliverConfirmationEmail(
  stored: StoredConfirmation,
  correlationId: string
): Promise<void> {
  try {
    await adapter.deliver(stored.outboxId);
  } catch (error) {
    logger.error(
      {
        correlation_id: correlationId,
        error_name: error instanceof Error ? error.name : "UnknownError"
      },
      "confirmation email delivery failed"
    );
    try {
      await prisma.$transaction(async (transaction) => {
        await transaction.emailOutbox.update({
          where: { id: stored.outboxId },
          data: { status: "FAILED", errorCode: "DELIVERY_FAILED" }
        });
        await createAuditEvent(transaction, {
          eventType: "ORDER_CONFIRMATION_EMAIL_FAILED",
          actorType: "SYSTEM",
          details: {
            order_id: stored.orderId,
            order_number: stored.orderNumber,
            error_code: "DELIVERY_FAILED"
          },
          correlationId
        });
      });
    } catch (recordError) {
      logger.error(
        {
          correlation_id: correlationId,
          error_name:
            recordError instanceof Error ? recordError.name : "UnknownError"
        },
        "could not record confirmation email failure"
      );
    }
  }
}

export async function listEmailOutbox(
  page: number,
  pageSize: number
): Promise<{ items: EmailOutboxItem[]; total: number }> {
  const [rows, total] = await Promise.all([
    prisma.emailOutbox.findMany({
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        toAddress: true,
        subject: true,
        bodyText: true,
        status: true,
        errorCode: true,
        createdAt: true,
        order: { select: { orderNumber: true } }
      }
    }),
    prisma.emailOutbox.count()
  ]);
  return {
    items: rows.map((row) => ({
      id: row.id,
      order_number: row.order.orderNumber,
      to_address: row.toAddress,
      subject: row.subject,
      body_text: row.bodyText,
      status: row.status as EmailOutboxItem["status"],
      error_code: row.errorCode,
      created_at: row.createdAt.toISOString()
    })),
    total
  };
}

/** Health counter (FR-14): confirmation emails that failed in the last 24 hours. */
export async function countFailedEmails24h(): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ total: number }>>`
    SELECT count(*)::int AS total FROM email_outbox
     WHERE status = 'FAILED' AND created_at >= now() - interval '24 hours'`;
  return rows[0]?.total ?? 0;
}
