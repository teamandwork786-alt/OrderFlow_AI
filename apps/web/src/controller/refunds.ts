import { useRef } from "react";
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient
} from "@tanstack/react-query";
import {
  ACCOUNT_NUMBER_PATTERN,
  type RefundApplication
} from "@orderflow/shared";
import {
  fetchRefunds,
  recordPaidOutside,
  reviewRefund,
  submitRefund,
  type RefundView
} from "../model/refunds-api.js";

/** The text a person types for money: digits and at most two decimals. */
const TYPED_MONEY = /^[0-9]{1,10}(\.[0-9]{1,2})?$/;

export function moneyProblem(text: string, optional: boolean): string | null {
  const value = text.trim();
  if (!value) return optional ? null : "Enter an amount.";
  if (!TYPED_MONEY.test(value)) {
    return "Use digits with at most two decimals, for example 1500 or 1500.50.";
  }
  return null;
}

export function referenceProblem(text: string): string | null {
  const value = text.trim();
  if (!value) return "Enter a reference.";
  if (value.length > 100) return "Use 100 characters or fewer.";
  if (ACCOUNT_NUMBER_PATTERN.test(value)) {
    return "Do not enter a card or account number.";
  }
  return null;
}

/** Codes that mean the application moved on: reload it and use a new request id. */
const STALE_CODES = new Set([
  "REFUND_INVALID_TRANSITION",
  "REFUND_NOT_APPROVED",
  "REFUND_PAID_OUTSIDE_EXISTS",
  "IDEMPOTENCY_CONFLICT"
]);

async function refresh(client: QueryClient, orderId?: string): Promise<void> {
  await Promise.all([
    client.invalidateQueries({ queryKey: ["refunds"] }),
    orderId
      ? client.invalidateQueries({ queryKey: ["timeline", orderId] })
      : client.invalidateQueries({ queryKey: ["timeline"] })
  ]);
}

export function useRefunds(view: RefundView, page: number) {
  return useQuery({
    queryKey: ["refunds", "list", view, page],
    queryFn: () => fetchRefunds({ view, page }),
    placeholderData: keepPreviousData,
    retry: false
  });
}

export function useOrderRefunds(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["refunds", "order", orderId],
    queryFn: () => fetchRefunds({ view: "all", page: 1, orderId }),
    enabled,
    retry: false
  });
}

/** One request id per attempt, replaced after success or when the server says things moved on. */
function useAttemptId() {
  const id = useRef(crypto.randomUUID());
  return {
    current: () => id.current,
    renew: () => {
      id.current = crypto.randomUUID();
    }
  };
}

export function useSubmitRefund(orderId: string) {
  const client = useQueryClient();
  const attempt = useAttemptId();
  return useMutation({
    mutationFn: (input: {
      reason: string;
      note: string;
      lines: Array<{ order_item_id: string; quantity: number }>;
    }) => submitRefund({ requestId: attempt.current(), orderId, ...input }),
    onSuccess: async () => {
      attempt.renew();
      await refresh(client, orderId);
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (
        code &&
        (STALE_CODES.has(code) || code === "REFUND_APPLICATION_EXISTS")
      ) {
        attempt.renew();
        await refresh(client, orderId);
      }
    }
  });
}

export function useReviewRefund(application: RefundApplication) {
  const client = useQueryClient();
  const attempt = useAttemptId();
  return useMutation({
    mutationFn: (input: {
      decision: "UNDER_REVIEW" | "APPROVED_MANUALLY" | "DECLINED" | "CLOSED";
      note?: string;
      approvedAmount?: string;
      deliveryCharge?: string;
    }) =>
      reviewRefund({
        requestId: attempt.current(),
        id: application.id,
        ...input
      }),
    onSuccess: async () => {
      attempt.renew();
      await refresh(client, application.order.id);
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (code && STALE_CODES.has(code)) {
        attempt.renew();
        await refresh(client, application.order.id);
      }
    }
  });
}

export function usePaidOutside(application: RefundApplication) {
  const client = useQueryClient();
  const attempt = useAttemptId();
  return useMutation({
    mutationFn: (input: { amount: string; reference: string }) =>
      recordPaidOutside({
        requestId: attempt.current(),
        id: application.id,
        ...input
      }),
    onSuccess: async () => {
      attempt.renew();
      await refresh(client, application.order.id);
    },
    onError: async (error) => {
      const code = (error as { code?: string }).code;
      if (code && STALE_CODES.has(code)) {
        attempt.renew();
        await refresh(client, application.order.id);
      }
    }
  });
}
